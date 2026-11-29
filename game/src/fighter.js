// One fighter: its state, its moves, and what a hit does to it. No drawing and no
// match rules here — the world owns the two fighters, the rounds and the hits; this
// file owns a single fighter's body, its state machine and its move timing.
//
// A move runs in frames at 60fps: startup (the wind-up, no hitbox yet), active (the
// hitbox is out), recovery (the fighter is open again). A move lands once: its
// hitDone flag stops the same swing hitting twice. Blocking only counts while the
// fighter is on the ground, holding block, and facing the attacker.
//
// New in v2: a sweep (low, breaks a standing guard), an uppercut (high, anti-air,
// launches the victim), and a dash — double-tap a move direction to burst forward
// or back. A move that finishes without landing sets `whiff`, so the world can
// answer a miss with its own dust and the fighter can be punished for it.

import { ARENA, FIELD, FIGHTER, MOVES } from './config.js';

const TOTAL = (def) => def.startup + def.active + def.recovery;

export function createFighter(def, x, facing) {
  const fighter = {
    def,
    x, y: FIELD.groundY, vx: 0, vy: 0,
    facing,
    onGround: true,
    health: FIGHTER.maxHealth,
    roundsWon: 0,
    state: 'idle',
    move: null,
    hitstun: 0,
    blockstun: 0,
    specialCooldown: 0,
    walkPhase: 0,
    // Dash state: a burst of speed with its own clock; the renderer draws ghosts.
    dashT: 0,
    dashDir: 0,
    lastTapDir: 0,
    lastTapT: -99,
    time: 0,
    // Set for one step when a move ends without landing, so the world can show a whiff.
    whiff: null,
  };

  function reset(x, facing) {
    fighter.x = x;
    fighter.y = FIELD.groundY;
    fighter.vx = 0;
    fighter.vy = 0;
    fighter.facing = facing;
    fighter.onGround = true;
    fighter.health = FIGHTER.maxHealth;
    fighter.state = 'idle';
    fighter.move = null;
    fighter.hitstun = 0;
    fighter.blockstun = 0;
    fighter.specialCooldown = 0;
    fighter.walkPhase = 0;
    fighter.dashT = 0;
    fighter.dashDir = 0;
    fighter.lastTapDir = 0;
    fighter.lastTapT = -99;
    fighter.whiff = null;
  }

  /** The body box a hit has to overlap, in field coordinates. */
  function bodyBox() {
    // A sweeping fighter is low: the box shrinks, so high attacks can sail over.
    const low = fighter.move && fighter.move.def.id === 'sweep';
    const height = low ? FIGHTER.height * 0.62 : FIGHTER.height;
    return {
      x: fighter.x - FIGHTER.halfWidth,
      y: fighter.y - height,
      width: FIGHTER.halfWidth * 2,
      height,
    };
  }

  /** The current attack's hitbox, or null when no attack is in its active frames.
   *  A special's damage comes from its projectile, never from this box. */
  function attackBox() {
    const move = fighter.move;
    if (!move) return null;
    const def = move.def;
    if (def.id === 'special') return null;
    if (move.t < def.startup || move.t >= def.startup + def.active) return null;
    const front = fighter.x + fighter.facing * FIGHTER.halfWidth;
    return {
      x: fighter.facing === 1 ? front : front - def.range,
      y: fighter.y + def.yOff,
      width: def.range,
      height: def.height,
    };
  }

  function startMove(def) {
    fighter.move = { def, t: 0, hitDone: false, projSpawned: false };
    fighter.state = 'attack';
    fighter.vx = 0;
    fighter.dashT = 0;
  }

  /** Start a dash: a short burst, forward fast and back a little slower. */
  function startDash(dir) {
    fighter.dashT = FIGHTER.dashTime;
    fighter.dashDir = dir;
    fighter.state = 'dash';
    fighter.vx = dir * (dir === fighter.facing ? FIGHTER.dashSpeed : FIGHTER.backdashSpeed);
  }

  /**
   * Apply a hit from `attacker`. Returns 'blocked', 'hit', 'guardbreak' or 'ko'.
   * A block only holds on the ground while facing the attacker; a sweep cracks a
   * standing guard open instead of bouncing off it.
   */
  function takeHit(moveDef, attackerX) {
    const blocking =
      fighter.onGround &&
      fighter.state === 'block' &&
      Math.sign(attackerX - fighter.x) === fighter.facing;
    if (blocking) {
      if (moveDef.guardBreak) {
        fighter.health = Math.max(0, fighter.health - moveDef.chip);
        fighter.blockstun = moveDef.blockstun + 10;
        fighter.state = 'block';
        fighter.vx = Math.sign(fighter.x - attackerX) * moveDef.knockback * 0.5;
        return fighter.health === 0 ? 'ko' : 'guardbreak';
      }
      fighter.health = Math.max(0, fighter.health - moveDef.chip);
      fighter.blockstun = moveDef.blockstun;
      fighter.state = 'block';
      fighter.vx = Math.sign(fighter.x - attackerX) * moveDef.knockback * 0.25;
      return fighter.health === 0 ? 'ko' : 'blocked';
    }
    fighter.health = Math.max(0, fighter.health - moveDef.damage);
    fighter.move = null;
    fighter.dashT = 0;
    fighter.hitstun = moveDef.hitstun;
    fighter.state = 'hit';
    fighter.vx = Math.sign(fighter.x - attackerX) * moveDef.knockback;
    // An uppercut throws the victim into the air; anything else keeps them grounded.
    if (moveDef.launch) {
      fighter.vy = -moveDef.launch;
      fighter.onGround = false;
    } else {
      fighter.vy = 0;
    }
    if (fighter.health === 0) {
      fighter.state = 'ko';
      return 'ko';
    }
    return 'hit';
  }

  /**
   * One fixed step of this fighter alone: movement, jumping, dashing, blocking, and
   * the move clock. `input` is this fighter's keys for the frame. Hit resolution
   * lives in the world, which reads attackBox() and calls takeHit().
   */
  function update(input, dt) {
    fighter.time += dt;
    if (fighter.specialCooldown > 0) fighter.specialCooldown = Math.max(0, fighter.specialCooldown - dt);
    if (fighter.state === 'ko' || fighter.state === 'win') return;

    // Hitstun and blockstun eat the whole step: the fighter cannot act.
    if (fighter.hitstun > 0) {
      fighter.hitstun -= 1;
      fighter.state = 'hit';
      if (fighter.hitstun === 0) fighter.state = 'idle';
    } else if (fighter.blockstun > 0) {
      fighter.blockstun -= 1;
      fighter.state = 'block';
      if (fighter.blockstun === 0) fighter.state = 'idle';
    } else if (fighter.dashT > 0) {
      // Dashing: the burst carries the fighter; it can be cut short by a hit.
      fighter.dashT -= dt;
      fighter.vx = fighter.dashDir * (fighter.dashDir === fighter.facing ? FIGHTER.dashSpeed : FIGHTER.backdashSpeed);
      if (fighter.dashT <= 0) {
        fighter.dashT = 0;
        fighter.state = 'idle';
        fighter.vx = 0;
      }
    } else if (fighter.move) {
      // A move runs its clock; a small step forward on a punch or kick helps it land.
      fighter.move.t += 1;
      if (fighter.move.def.id === 'sweep') {
        fighter.vx = fighter.facing * 130;
      } else if (fighter.move.def.id !== 'special' && fighter.move.t <= 6) {
        fighter.vx = fighter.facing * 90;
      } else {
        fighter.vx = 0;
      }
      if (fighter.move.t >= TOTAL(fighter.move.def)) {
        // A swing that never connected is a whiff: the world answers with dust.
        if (!fighter.move.hitDone && fighter.move.def.id !== 'special') {
          fighter.whiff = { def: fighter.move.def, x: fighter.x + fighter.facing * (FIGHTER.halfWidth + fighter.move.def.range * 0.6), y: fighter.y + fighter.move.def.yOff + fighter.move.def.height / 2 };
        }
        fighter.move = null;
        fighter.state = 'idle';
        fighter.vx = 0;
      }
    } else if (fighter.onGround) {
      // A fresh press of a move direction inside the tap window is a dash, and a
      // dash takes the whole step: no walk, jump or attack starts on the same frame.
      let dashed = false;
      if (input.tapDir !== 0) {
        if (input.tapDir === fighter.lastTapDir && fighter.time - fighter.lastTapT <= FIGHTER.dashTapWindow) {
          startDash(input.tapDir);
          dashed = true;
        } else {
          fighter.lastTapDir = input.tapDir;
          fighter.lastTapT = fighter.time;
        }
      }
      if (dashed) {
        // The burst is set; the step ends here apart from gravity and position.
      } else if (input.block) {
        fighter.state = 'block';
        fighter.vx = 0;
      } else if (input.move !== 0) {
        fighter.state = 'walk';
        fighter.vx = input.move * FIGHTER.walkSpeed;
        fighter.walkPhase += dt * 10;
      } else {
        fighter.state = 'idle';
        fighter.vx = 0;
        // A slow idle sway, so a standing fighter is never a statue.
        fighter.walkPhase += dt * 1.6;
      }
      if (!dashed) {
        if (input.jump) {
          fighter.vy = FIGHTER.jumpVelocity;
          fighter.onGround = false;
          fighter.state = 'jump';
        }
        if (input.punch) startMove(MOVES.punch);
        else if (input.kick) startMove(MOVES.kick);
        else if (input.sweep) startMove(MOVES.sweep);
        else if (input.uppercut) startMove(MOVES.uppercut);
        else if (input.special && fighter.specialCooldown === 0) {
          startMove(MOVES.special);
          fighter.specialCooldown = MOVES.special.cooldown;
        }
      }
    } else {
      // Airborne: drift with the held direction, and strikes still come out.
      // An uppercut in the air is a rising anti-air of its own.
      fighter.state = fighter.move ? 'attack' : 'jump';
      fighter.vx = input.move * FIGHTER.walkSpeed * 0.7;
      if (input.punch) startMove(MOVES.punch);
      else if (input.kick) startMove(MOVES.kick);
      else if (input.uppercut) startMove(MOVES.uppercut);
    }

    // Gravity and the floor, then the arena walls.
    if (!fighter.onGround) {
      fighter.vy += FIGHTER.gravity * dt;
      fighter.y += fighter.vy * dt;
      if (fighter.y >= FIELD.groundY) {
        fighter.y = FIELD.groundY;
        fighter.vy = 0;
        fighter.onGround = true;
        if (fighter.state === 'jump') fighter.state = 'idle';
      }
    }
    fighter.x += fighter.vx * dt;
    fighter.x = Math.min(ARENA.right, Math.max(ARENA.left, fighter.x));
    // Friction on the ground when knocked back, so a hit slides and stops.
    if (fighter.onGround && (fighter.state === 'hit' || fighter.state === 'block')) {
      fighter.vx *= 0.86;
      if (Math.abs(fighter.vx) < 8) fighter.vx = 0;
    }
  }

  return { fighter, reset, bodyBox, attackBox, startMove, takeHit, update };
}
