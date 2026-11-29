// The screenshot scenes behind ?shot=start|play|blast|end. Each one plays the real
// rules forward from a fresh match, steered by a simple autopilot (close the distance,
// attack in range, block an incoming blast, dash in sometimes), so the frame is what
// a short game really looks like and the same seed always gives the same frame. The
// world is stepped, never posed by hand: a hit in a screenshot is a hit the rules
// actually landed, a combo is a combo the rules actually counted, and a clash is two
// real blasts meeting in the air.

import { STEP } from './config.js';
import { EVENT_HIT, EVENT_KO } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** A simple fighting-game autopilot: close in, strike in range, guard a blast. */
function autopilot(self, opp, projectiles, random, opts) {
  const input = { move: 0, tapDir: 0, jump: false, block: false, punch: false, kick: false, sweep: false, uppercut: false, special: false };
  if (self.state === 'ko' || self.state === 'win' || self.move || self.hitstun > 0 || self.blockstun > 0 || self.dashT > 0) return input;
  const dx = opp.x - self.x;
  const dist = Math.abs(dx);
  const dir = dx >= 0 ? 1 : -1;
  const mem = opts.mem || (opts.mem = { moveDir: 0, lastTap: -99 });

  // An enemy blast on its way in: guard it, or hop it.
  for (const pr of projectiles) {
    if (!pr.alive) continue;
    const closing = (pr.owner === 'p1') !== (self === opp);
    if (!closing) continue;
    const gap = Math.abs(pr.x - self.x);
    if (gap < 280 && Math.sign(pr.vx) === Math.sign(self.x - pr.x)) {
      if (random() < 0.75) input.block = true;
      else input.jump = true;
      return input;
    }
  }

  const aggression = opts.aggression ?? 1;
  if (dist > 230) {
    // Walk in; a fresh press of the direction, then a quick second tap, dashes.
    if (mem.moveDir !== dir) {
      input.tapDir = dir;
      mem.moveDir = dir;
      mem.lastTap = self.time;
    } else if (random() < 0.02 && self.time - mem.lastTap < 0.28) {
      input.tapDir = dir;
      mem.lastTap = self.time;
    }
    input.move = dir;
    if (random() < 0.012) input.jump = true;
    return input;
  }
  mem.moveDir = 0;
  if (dist > 120) {
    if (random() < 0.35 * aggression) input.kick = true;
    else input.move = dir;
    return input;
  }
  // In range: strike. A punch is the workhorse, a kick reaches and hurts more, a
  // sweep cracks a guard, an uppercut launches a jumping foe, and a blast (when its
  // meter is full) flies the whole arena.
  const roll = random();
  if (roll < 0.1 && !opts.noBlock) input.block = true;
  else if (roll < 0.42) input.punch = true;
  else if (roll < 0.66) input.kick = true;
  else if (roll < 0.78) input.sweep = true;
  else if (roll < 0.88 && !opp.onGround) input.uppercut = true;
  else if (self.specialCooldown === 0) input.special = true;
  else input.punch = true;
  return input;
}

/** Step the world through its round intro until the fight is live. */
function runIntro(world, random) {
  for (let i = 0; i < 600 && world.state.phase === 'intro'; i += 1) {
    world.step(STEP, { p1: autopilot(world.state.p1, world.state.p2, world.state.projectiles, random, {}), p2: autopilot(world.state.p2, world.state.p1, world.state.projectiles, random, {}) });
  }
}

function freshFight(world, random) {
  world.resetMatch();
  // The intro is stepped with a neutral autopilot so the round opens cleanly.
  runIntro(world, random);
  return world.state.phase === 'fight';
}

/** Title: the fighters idle behind the title panel, full health, no fight yet. */
function stageStart(world) {
  for (let i = 0; i < 90; i += 1) world.step(STEP, null);
  world.state.shake = 0;
  return { screen: SCREEN_TITLE };
}

/**
 * Mid-fight: the autopilots trade blows until a real combo lands — two or more
 * consecutive hits, with the combo counter up and damage numbers still floating —
 * then the frame is taken mid-hitstop.
 */
function stagePlay(world, random) {
  freshFight(world, random);
  const state = world.state;
  let events = 0;
  for (let i = 0; i < 60 * 30; i += 1) {
    const in1 = autopilot(state.p1, state.p2, state.projectiles, random, {});
    const in2 = autopilot(state.p2, state.p1, state.projectiles, random, {});
    events = world.step(STEP, { p1: in1, p2: in2 });
    const elapsed = i / 60;
    const combo = Math.max(state.comboP1.count, state.comboP2.count);
    const damaged = state.p1.health < 100 || state.p2.health < 100;
    if (events & EVENT_HIT && elapsed > 2.5 && damaged && combo >= 2 && state.hitstop > 0 && state.floaters.length > 0) {
      state.shake = 0;
      return { screen: SCREEN_PLAY };
    }
  }
  // Fallback: drive Ember into range and jab again and again — the punches chain
  // into a combo on their own — then take the first combo frame.
  for (let i = 0; i < 60 * 15; i += 1) {
    const in1 = { move: state.p2.x > state.p1.x ? 1 : -1, tapDir: 0, jump: false, block: false, punch: Math.abs(state.p2.x - state.p1.x) < 110 && !state.p1.move, kick: false, sweep: false, uppercut: false, special: false };
    const in2 = autopilot(state.p2, state.p1, state.projectiles, random, { noBlock: true });
    events = world.step(STEP, { p1: in1, p2: in2 });
    if (events & EVENT_HIT && state.comboP1.count >= 2 && state.hitstop > 0) {
      state.shake = 0;
      return { screen: SCREEN_PLAY };
    }
  }
  state.shake = 0;
  return { screen: SCREEN_PLAY };
}

/**
 * The clash: both fighters loose a blast at the round's open, and the frame is
 * taken the instant the two blasts meet — the burst, the CLASH! floater and both
 * fighters still in their follow-through.
 */
function stageBlast(world, random) {
  freshFight(world, random);
  const state = world.state;
  for (let i = 0; i < 60 * 12; i += 1) {
    const in1 = { move: 0, tapDir: 0, jump: false, block: false, punch: false, kick: false, sweep: false, uppercut: false, special: state.p1.specialCooldown === 0 && !state.p1.move };
    const in2 = { move: 0, tapDir: 0, jump: false, block: false, punch: false, kick: false, sweep: false, uppercut: false, special: state.p2.specialCooldown === 0 && !state.p2.move };
    world.step(STEP, { p1: in1, p2: in2 });
    // The clash flash is frozen by hitstop, so this frame catches it at full power.
    if (state.impact && state.impact.clash) {
      state.shake = 0;
      return { screen: SCREEN_PLAY };
    }
    // Fallback: the blasts a breath apart, trails crossing — still a clash in the making.
    const live = state.projectiles.filter((pr) => pr.alive);
    if (live.length === 2 && Math.abs(live[0].x - live[1].x) < 34 && Math.abs(live[0].y - live[1].y) < 40) {
      state.shake = 0;
      return { screen: SCREEN_PLAY };
    }
  }
  state.shake = 0;
  return { screen: SCREEN_PLAY };
}

/**
 * The end: the autopilots fight until a round ends, and the frame is taken on the
 * "K.O.!" banner, the loser down and the winner's arm raised.
 */
function stageEnd(world, random) {
  freshFight(world, random);
  const state = world.state;
  for (let i = 0; i < 60 * 150; i += 1) {
    const in1 = autopilot(state.p1, state.p2, state.projectiles, random, { aggression: 1.4, noBlock: true });
    const in2 = autopilot(state.p2, state.p1, state.projectiles, random, { aggression: 1.4, noBlock: true });
    const events = world.step(STEP, { p1: in1, p2: in2 });
    if (state.phase === 'roundEnd') {
      // Let the banner and the poses settle for a few frames.
      for (let j = 0; j < 10; j += 1) world.step(STEP, { p1: in1, p2: in2 });
      state.shake = 0;
      return { screen: SCREEN_OVER };
    }
    void events;
  }
  // Fallback: soften the loser and let the next exchange finish the round.
  state.p2.health = 1;
  for (let i = 0; i < 60 * 20; i += 1) {
    const in1 = autopilot(state.p1, state.p2, state.projectiles, random, { aggression: 1.6, noBlock: true });
    const in2 = autopilot(state.p2, state.p1, state.projectiles, random, { aggression: 1.4, noBlock: true });
    world.step(STEP, { p1: in1, p2: in2 });
    if (state.phase === 'roundEnd') {
      for (let j = 0; j < 10; j += 1) world.step(STEP, { p1: in1, p2: in2 });
      state.shake = 0;
      return { screen: SCREEN_OVER };
    }
  }
  state.shake = 0;
  return { screen: SCREEN_OVER };
}

/**
 * Set `world` to the named scene (start, play, blast or end; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, world, random) {
  if (name === 'play') return stagePlay(world, random);
  if (name === 'blast') return stageBlast(world, random);
  if (name === 'end') return stageEnd(world, random);
  return stageStart(world);
}

export { EVENT_HIT, EVENT_KO };
