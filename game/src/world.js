// The match: two fighters, the rounds, the timer, the projectiles, the hit sparks
// and the hitstop that makes hits feel like they connect. No drawing here — the
// renderer paints this state — and no input here beyond the two players' keys, which
// the caller passes in each step.
//
// Phases: title (fighters idle behind the title panel) → intro ("ROUND n", "FIGHT!")
// → fight → roundEnd ("K.O.!" / "TIME UP", then the round winner) → matchEnd, and
// back to intro on restart. First to ROUNDS_TO_WIN round wins takes the match.
// A hit freezes the world for the move's hitstop frames: the fighters, the timer and
// the projectiles all stop, and only the sparks keep moving.
//
// New in v2: a combo counter per fighter (consecutive hits inside a short window),
// floating damage numbers on every hit, whiff dust when a swing misses, a guard
// break when a sweep cracks a standing block, and ambient embers and snow drifting
// across the rooftop so the stage never sits still.

import { ARENA, COMBO_WINDOW, FIELD, FIGHTER, FIGHTERS, MOVES, ROUND_TIME, ROUNDS_TO_WIN, SPAWN } from './config.js';
import { createFighter } from './fighter.js';

export const EVENT_HIT = 1;
export const EVENT_BLOCK = 2;
export const EVENT_ROUND = 4;
export const EVENT_MATCH = 8;
export const EVENT_KO = 16;
export const EVENT_GUARDBREAK = 32;

const INTRO_FIGHT_AT = 1.2;
const ROUND_END_SECONDS = 2.6;

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function createWorld(random) {
  const p1 = createFighter(FIGHTERS.ember, SPAWN.p1x, 1);
  const p2 = createFighter(FIGHTERS.frost, SPAWN.p2x, -1);
  const state = {
    p1: p1.fighter,
    p2: p2.fighter,
    projectiles: [],
    particles: [],
    floaters: [],
    ghosts: [],
    ambient: [],
    impact: null,
    phase: 'title',
    phaseT: 0,
    round: 1,
    timer: ROUND_TIME,
    hitstop: 0,
    shake: 0,
    banner: null,
    roundWinner: null,
    matchWinner: null,
    titleT: 0,
    time: 0,
    // Combo counters: { count, timer } per attacker, plus each fighter's best.
    comboP1: { count: 0, timer: 0, best: 0 },
    comboP2: { count: 0, timer: 0, best: 0 },
  };

  function spawnParticles(x, y, color, count, speed, life, size) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 60,
        life: life * (0.6 + random() * 0.6),
        maxLife: life,
        color,
        size: size * (0.7 + random() * 0.6),
      });
    }
  }

  /** A floating damage number (or label) that rises and fades above the hit. */
  function addFloater(x, y, text, color, big) {
    state.floaters.push({ x, y, text, color, life: 0.95, maxLife: 0.95, big: !!big });
  }

  function hitSpark(x, y, big) {
    spawnParticles(x, y, '#ffd23d', big ? 20 : 12, big ? 620 : 420, 0.38, big ? 8 : 6);
    spawnParticles(x, y, '#ff7a1a', big ? 12 : 6, big ? 460 : 320, 0.32, big ? 6 : 5);
    spawnParticles(x, y, '#fff6d8', 5, 220, 0.25, 7);
    // A bright core flash at the contact point. It does not fade while hitstop
    // holds the world still, so a screenshot taken mid-hit catches it at full
    // brightness.
    state.impact = { x, y, life: 0.18, maxLife: 0.18, big };
  }

  function blockSpark(x, y) {
    spawnParticles(x, y, '#9be8ff', 9, 280, 0.28, 4);
    spawnParticles(x, y, '#f5efe6', 5, 190, 0.22, 3);
    // A pale shield ring reads as a guard even in a still frame.
    state.impact = { x, y, life: 0.14, maxLife: 0.14, big: false, block: true };
  }

  function guardBreakSpark(x, y) {
    spawnParticles(x, y, '#ff4d3d', 16, 520, 0.4, 7);
    spawnParticles(x, y, '#ffd23d', 10, 380, 0.34, 5);
    state.impact = { x, y, life: 0.2, maxLife: 0.2, big: true };
    addFloater(x, y - 52, 'GUARD BREAK!', '#ff6b5e', true);
  }

  /** A swing that hit nothing: grey dust where the limb ended, and a faint ring. */
  function whiffDust(x, y) {
    spawnParticles(x, y, '#8d8496', 7, 140, 0.4, 5);
    spawnParticles(x, y, '#5d5566', 5, 90, 0.5, 7);
  }

  function spawnProjectile(owner) {
    const fighter = owner === 'p1' ? state.p1 : state.p2;
    const def = fighter.def;
    // One live projectile per fighter: firing again while one flies does nothing.
    if (state.projectiles.some((pr) => pr.owner === owner)) return;
    const move = MOVES.special;
    state.projectiles.push({
      owner,
      x: fighter.x + fighter.facing * (FIGHTER.halfWidth + move.projRadius),
      y: fighter.y - 118,
      vx: fighter.facing * move.projSpeed,
      radius: move.projRadius,
      color: def.specialColor,
      core: def.specialCore,
      damage: move.damage,
      hitstun: move.hitstun,
      blockstun: move.blockstun,
      chip: move.chip,
      knockback: move.knockback,
      hitstop: move.hitstop,
      alive: true,
    });
  }

  function resetFighters() {
    p1.reset(SPAWN.p1x, 1);
    p2.reset(SPAWN.p2x, -1);
    state.projectiles.length = 0;
    state.particles.length = 0;
    state.floaters.length = 0;
    state.ghosts.length = 0;
    state.hitstop = 0;
    state.shake = 0;
    state.timer = ROUND_TIME;
    state.roundWinner = null;
    state.banner = null;
    state.comboP1.count = 0; state.comboP1.timer = 0;
    state.comboP2.count = 0; state.comboP2.timer = 0;
  }

  function resetMatch() {
    state.p1.roundsWon = 0;
    state.p2.roundsWon = 0;
    state.comboP1.best = 0;
    state.comboP2.best = 0;
    state.round = 1;
    state.matchWinner = null;
    resetFighters();
    state.phase = 'intro';
    state.phaseT = 0;
    state.banner = { main: 'ROUND 1', sub: '' };
  }

  function startRound() {
    resetFighters();
    state.phase = 'intro';
    state.phaseT = 0;
    state.banner = { main: `ROUND ${state.round}`, sub: '' };
  }

  function endRound(winner, how) {
    state.roundWinner = winner;
    state.phase = 'roundEnd';
    state.phaseT = 0;
    const loser = winner === state.p1 ? state.p2 : state.p1;
    if (winner) {
      winner.roundsWon += 1;
      winner.state = 'win';
      winner.move = null;
      if (how === 'ko') loser.state = 'ko';
      else { loser.state = 'idle'; loser.move = null; }
    } else {
      // A draw: both stand down and the same round is replayed.
      state.p1.state = 'idle'; state.p1.move = null;
      state.p2.state = 'idle'; state.p2.move = null;
    }
    state.banner = {
      main: how === 'ko' ? 'K.O.!' : how === 'time' ? 'TIME UP' : 'DRAW',
      sub: winner ? `${winner.def.name} TAKES ROUND ${state.round}` : 'NO WINNER — ROUND REPLAYED',
    };
  }

  /** Register a clean hit for the attacker's combo: it grows while hits keep landing. */
  function registerHit(attackerKey, defenderKey) {
    const combo = attackerKey === 'p1' ? state.comboP1 : state.comboP2;
    const victimCombo = defenderKey === 'p1' ? state.comboP1 : state.comboP2;
    combo.count = combo.timer > 0 ? combo.count + 1 : 1;
    combo.timer = COMBO_WINDOW;
    if (combo.count > combo.best) combo.best = combo.count;
    // Being hit drops your own combo.
    victimCombo.count = 0;
    victimCombo.timer = 0;
  }

  /** Resolve one fighter's active attack against the other. Returns an event flag. */
  function resolveAttack(attacker, defender, attackerApi, defenderApi, attackerKey, defenderKey) {
    const move = attacker.move;
    if (!move || move.hitDone) return 0;
    const box = attackerApi.attackBox();
    if (!box) return 0;
    if (!overlaps(box, defenderApi.bodyBox())) return 0;
    move.hitDone = true;
    const def = move.def;
    const contactX = defender.x - defender.facing * FIGHTER.halfWidth * 0.4;
    const contactY = def.id === 'sweep' ? defender.y - 46 : defender.y - 120;
    const result = defenderApi.takeHit(def, attacker.x);
    if (result === 'blocked') {
      blockSpark(contactX, contactY);
      addFloater(contactX, contactY - 34, 'BLOCK', '#9be8ff', false);
      state.hitstop = 2;
      return EVENT_BLOCK;
    }
    if (result === 'guardbreak') {
      guardBreakSpark(contactX, contactY);
      state.hitstop = 6;
      state.shake = Math.max(state.shake, 0.7);
      return EVENT_BLOCK | EVENT_GUARDBREAK;
    }
    registerHit(attackerKey, defenderKey);
    addFloater(contactX, contactY - 30, `-${def.damage}`, def.id === 'uppercut' ? '#ffcf3d' : '#fff6d8', def.id === 'uppercut' || def.id === 'kick');
    hitSpark(contactX, contactY, def.id !== 'punch');
    state.hitstop = def.hitstop;
    // Heavy hits shake harder: an uppercut rattles the whole rooftop.
    if (def.id === 'uppercut') state.shake = 1;
    else if (def.id === 'kick') state.shake = Math.max(state.shake, 0.7);
    else if (def.id === 'sweep') state.shake = Math.max(state.shake, 0.6);
    else state.shake = Math.max(state.shake, 0.4);
    if (result === 'ko') {
      state.shake = 1;
      hitSpark(contactX, contactY - 30, true);
      return EVENT_HIT | EVENT_KO;
    }
    return EVENT_HIT;
  }

  function resolveProjectile(pr, defender, defenderApi, ownerKey, defenderKey) {
    const box = { x: pr.x - pr.radius, y: pr.y - pr.radius, width: pr.radius * 2, height: pr.radius * 2 };
    if (!overlaps(box, defenderApi.bodyBox())) return 0;
    pr.alive = false;
    const moveDef = MOVES.special;
    const result = defenderApi.takeHit(moveDef, pr.x - Math.sign(pr.vx) * 10);
    const contactX = pr.x;
    const contactY = pr.y;
    if (result === 'blocked') {
      blockSpark(contactX, contactY);
      addFloater(contactX, contactY - 30, 'BLOCK', '#9be8ff', false);
      state.hitstop = 2;
      return EVENT_BLOCK;
    }
    registerHit(ownerKey, defenderKey);
    addFloater(contactX, contactY - 30, `-${moveDef.damage}`, '#fff6d8', false);
    hitSpark(contactX, contactY, false);
    state.hitstop = moveDef.hitstop;
    state.shake = Math.max(state.shake, 0.6);
    if (result === 'ko') {
      state.shake = 1;
      return EVENT_HIT | EVENT_KO;
    }
    return EVENT_HIT;
  }

  function stepProjectiles(dt) {
    for (const pr of state.projectiles) {
      if (!pr.alive) continue;
      pr.x += pr.vx * dt;
      // A faint trail so the projectile reads as a moving blast, not a still dot.
      state.particles.push({
        x: pr.x - Math.sign(pr.vx) * pr.radius, y: pr.y + (random() - 0.5) * 10,
        vx: -pr.vx * 0.08, vy: (random() - 0.5) * 30,
        life: 0.22, maxLife: 0.22, color: pr.color, size: 4,
      });
      if (pr.x < ARENA.left - 40 || pr.x > ARENA.right + 40) pr.alive = false;
    }
    // Two blasts meeting in the air cancel each other out in a bright burst.
    const live = state.projectiles.filter((pr) => pr.alive);
    for (let i = 0; i < live.length; i += 1) {
      for (let j = i + 1; j < live.length; j += 1) {
        if (Math.abs(live[i].x - live[j].x) < live[i].radius + live[j].radius &&
            Math.abs(live[i].y - live[j].y) < live[i].radius + live[j].radius) {
          live[i].alive = false;
          live[j].alive = false;
          const cx = (live[i].x + live[j].x) / 2;
          const cy = live[i].y;
          spawnParticles(cx, cy, '#ffd23d', 14, 420, 0.4, 6);
          spawnParticles(cx, cy, '#9be8ff', 12, 380, 0.36, 5);
          spawnParticles(cx, cy, '#fff6d8', 6, 240, 0.3, 6);
          state.impact = { x: cx, y: cy, life: 0.2, maxLife: 0.2, big: true, clash: true };
          addFloater(cx, cy - 44, 'CLASH!', '#fff6d8', true);
          state.shake = Math.max(state.shake, 0.8);
          state.hitstop = Math.max(state.hitstop, 3);
        }
      }
    }
    state.projectiles = state.projectiles.filter((pr) => pr.alive);
  }

  function stepParticles(dt) {
    for (const pt of state.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 500 * dt;
    }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const fl of state.floaters) {
      fl.life -= dt;
      fl.y -= 46 * dt;
    }
    state.floaters = state.floaters.filter((fl) => fl.life > 0);
    for (const gh of state.ghosts) gh.life -= dt;
    state.ghosts = state.ghosts.filter((gh) => gh.life > 0);
  }

  /** Embers drift up on Ember's side, snow falls on Frost's side — the stage breathes. */
  function stepAmbient(dt) {
    if (state.ambient.length < 70 && random() < 0.5) {
      const emberSide = random() < 0.55;
      state.ambient.push({
        kind: emberSide ? 'ember' : 'snow',
        x: emberSide ? random() * 640 : 640 + random() * 640,
        y: emberSide ? FIELD.groundY - random() * 40 : random() * 60,
        vx: (random() - 0.5) * 26,
        vy: emberSide ? -(26 + random() * 42) : 22 + random() * 30,
        size: emberSide ? 2.5 + random() * 3 : 2 + random() * 2.5,
        phase: random() * Math.PI * 2,
        life: 6 + random() * 4,
      });
    }
    for (const a of state.ambient) {
      a.life -= dt;
      a.phase += dt * 2;
      a.x += (a.vx + Math.sin(a.phase) * 14) * dt;
      a.y += a.vy * dt;
      if (a.kind === 'ember') a.vy -= 6 * dt;
    }
    state.ambient = state.ambient.filter((a) => a.life > 0 && a.y > -20 && a.y < FIELD.groundY + 20);
  }

  function pushApart() {
    const a = state.p1;
    const b = state.p2;
    if (!a.onGround || !b.onGround) return;
    const minGap = FIGHTER.halfWidth * 2 - 6;
    const dx = b.x - a.x;
    if (Math.abs(dx) >= minGap) return;
    const push = (minGap - Math.abs(dx)) / 2;
    const dir = dx >= 0 ? 1 : -1;
    a.x = Math.min(ARENA.right, Math.max(ARENA.left, a.x - push * dir));
    b.x = Math.min(ARENA.right, Math.max(ARENA.left, b.x + push * dir));
  }

  function faceEachOther() {
    for (const [self, other] of [[state.p1, state.p2], [state.p2, state.p1]]) {
      if (self.onGround && (self.state === 'idle' || self.state === 'walk' || self.state === 'block')) {
        self.facing = other.x > self.x ? 1 : -1;
      }
    }
  }

  /** A dashing fighter leaves fading afterimages behind. */
  function stepDashGhosts() {
    for (const f of [state.p1, state.p2]) {
      if (f.state === 'dash' && random() < 0.7) {
        state.ghosts.push({ x: f.x, y: f.y, facing: f.facing, def: f.def, life: 0.28, maxLife: 0.28 });
      }
    }
  }

  /**
   * One fixed step. `inputs` is { p1, p2 } from the input device, or null on the title
   * screen. Returns event flags for the caller (hit, block, round end, match end).
   */
  function step(dt, inputs) {
    let events = 0;
    state.time += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.4);
    stepParticles(dt);
    stepAmbient(dt);

    if (state.phase === 'title') {
      state.titleT += dt;
      return 0;
    }

    if (state.phase === 'intro') {
      state.phaseT += dt;
      if (state.phaseT < 0.75) state.banner = { main: `ROUND ${state.round}`, sub: '' };
      else state.banner = { main: 'FIGHT!', sub: '' };
      if (state.phaseT >= INTRO_FIGHT_AT) {
        state.phase = 'fight';
        state.phaseT = 0;
        state.banner = null;
      }
      return 0;
    }

    if (state.phase === 'roundEnd') {
      state.phaseT += dt;
      if (state.phaseT >= ROUND_END_SECONDS) {
        const winner = state.roundWinner;
        if (winner && winner.roundsWon >= ROUNDS_TO_WIN) {
          state.matchWinner = winner;
          state.phase = 'matchEnd';
          state.phaseT = 0;
          state.banner = { main: `${winner.def.name} WINS THE MATCH`, sub: `${state.p1.roundsWon} — ${state.p2.roundsWon} · PRESS SPACE OR CLICK TO FIGHT AGAIN` };
          events |= EVENT_MATCH;
        } else {
          if (winner) state.round += 1;
          startRound();
          events |= EVENT_ROUND;
        }
      }
      return events;
    }

    if (state.phase === 'matchEnd') {
      return 0;
    }

    // Fight phase. A hit freezes the world: fighters, timer and projectiles stop.
    // The impact flash is frozen with them, at full brightness.
    if (state.hitstop > 0) {
      state.hitstop -= 1;
      return 0;
    }
    if (state.impact) {
      state.impact.life -= dt;
      if (state.impact.life <= 0) state.impact = null;
    }

    state.timer = Math.max(0, state.timer - dt);
    // A combo with no follow-up inside its window drops.
    for (const combo of [state.comboP1, state.comboP2]) {
      if (combo.timer > 0) {
        combo.timer -= dt;
        if (combo.timer <= 0) combo.count = 0;
      }
    }
    faceEachOther();

    const blank = { move: 0, tapDir: 0, jump: false, block: false, punch: false, kick: false, sweep: false, uppercut: false, special: false };
    const in1 = inputs ? inputs.p1 : blank;
    const in2 = inputs ? inputs.p2 : blank;
    p1.update(in1, dt);
    p2.update(in2, dt);
    pushApart();
    stepDashGhosts();

    // A whiffed swing answers with dust where the limb ended.
    for (const f of [state.p1, state.p2]) {
      if (f.whiff) {
        whiffDust(f.whiff.x, f.whiff.y);
        f.whiff = null;
      }
    }

    // A special that just entered its active frame looses its projectile.
    for (const [api, key] of [[p1, 'p1'], [p2, 'p2']]) {
      const f = api.fighter;
      if (f.move && f.move.def.id === 'special' && !f.move.projSpawned && f.move.t >= f.move.def.startup) {
        f.move.projSpawned = true;
        spawnProjectile(key);
      }
    }

    // Attacks land, then projectiles, then the round's end is checked.
    events |= resolveAttack(state.p1, state.p2, p1, p2, 'p1', 'p2');
    if (state.p2.health > 0) events |= resolveAttack(state.p2, state.p1, p2, p1, 'p2', 'p1');
    for (const pr of [...state.projectiles]) {
      if (!pr.alive) continue;
      const defender = pr.owner === 'p1' ? state.p2 : state.p1;
      const defenderApi = pr.owner === 'p1' ? p2 : p1;
      if (defender.health > 0) events |= resolveProjectile(pr, defender, defenderApi, pr.owner, pr.owner === 'p1' ? 'p2' : 'p1');
    }
    stepProjectiles(dt);

    const p1Dead = state.p1.health <= 0;
    const p2Dead = state.p2.health <= 0;
    if (p1Dead || p2Dead) {
      if (p1Dead && p2Dead) endRound(null, 'draw');
      else endRound(p1Dead ? state.p2 : state.p1, 'ko');
      events |= EVENT_ROUND;
      if (p1Dead || p2Dead) events |= EVENT_KO;
      return events;
    }
    if (state.timer <= 0) {
      if (state.p1.health === state.p2.health) endRound(null, 'draw');
      else endRound(state.p1.health > state.p2.health ? state.p1 : state.p2, 'time');
      events |= EVENT_ROUND;
      return events;
    }
    return events;
  }

  resetFighters();
  return {
    state, step, resetMatch, startRound,
    spawnProjectile, hitSpark, blockSpark,
  };
}
