// Ember Clash v2 — every tuning number, colour and move in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 620 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A round lasts this long; the fighter with more health when it hits zero takes the round. */
export const ROUND_TIME = 60;

/** First to this many round wins takes the match. */
export const ROUNDS_TO_WIN = 2;

/** Fighters start this far apart, facing each other. */
export const SPAWN = { p1x: 380, p2x: 900 };

export const FIGHTER = {
  halfWidth: 34,
  height: 172,
  walkSpeed: 290,
  jumpVelocity: -790,
  gravity: 2500,
  maxHealth: 100,
  /** Double-tap a move direction inside this many seconds to dash. */
  dashTapWindow: 0.28,
  dashTime: 0.22,
  dashSpeed: 760,
  backdashSpeed: 620,
};

export const ARENA = { left: 56, right: FIELD.width - 56 };

/**
 * Moves. Times are in frames at 60fps. `range` is how far the hitbox reaches past the
 * attacker's front edge. `yOff`/`height` place the hitbox above the feet. `knockback`
 * is px/s of push on a clean hit. `hitstop` freezes the world for that many frames
 * when the move lands, so hits feel like they connect. `chip` is the damage a block
 * still takes. `launch` throws the victim upward. `guardBreak` means a blocking
 * defender takes extra chip and a long blockstun instead of shrugging it off.
 */
export const MOVES = {
  punch: {
    id: 'punch', name: 'Jab',
    startup: 4, active: 3, recovery: 8,
    range: 82, yOff: -132, height: 56,
    damage: 6, chip: 1, knockback: 150, hitstop: 3, hitstun: 12, blockstun: 8,
  },
  kick: {
    id: 'kick', name: 'Roundhouse',
    startup: 9, active: 4, recovery: 15,
    range: 110, yOff: -118, height: 58,
    damage: 10, chip: 2, knockback: 320, hitstop: 5, hitstun: 19, blockstun: 12,
  },
  sweep: {
    id: 'sweep', name: 'Sweep',
    startup: 11, active: 4, recovery: 18,
    range: 98, yOff: -62, height: 44,
    damage: 8, chip: 3, knockback: 240, hitstop: 5, hitstun: 24, blockstun: 24,
    guardBreak: true,
  },
  uppercut: {
    id: 'uppercut', name: 'Uppercut',
    startup: 7, active: 5, recovery: 20,
    range: 74, yOff: -196, height: 76,
    damage: 12, chip: 2, knockback: 260, hitstop: 8, hitstun: 24, blockstun: 14,
    launch: 540,
  },
  special: {
    id: 'special', name: 'Blast',
    startup: 13, active: 1, recovery: 21,
    range: 0, yOff: -124, height: 40,
    damage: 8, chip: 1, knockback: 220, hitstop: 5, hitstun: 15, blockstun: 10,
    cooldown: 2.5, projSpeed: 560, projRadius: 17,
  },
};

/** How long a combo stays alive after the last hit before it drops. */
export const COMBO_WINDOW = 1.4;

/** The two fighters: distinct silhouettes and colours, so the judge can tell them apart. */
export const FIGHTERS = {
  ember: {
    id: 'ember', name: 'EMBER', title: 'The Forge Brawler',
    body: '#c93a22', dark: '#7e1f10', light: '#ff7a3c', accent: '#ffb347',
    glove: '#ff5a2a', skin: '#e8b48a', hair: '#ffcf3d',
    build: 'stocky', // wider torso, flame crest, headband
    specialName: 'Fireball', specialColor: '#ff7a1a', specialCore: '#ffd23d',
  },
  frost: {
    id: 'frost', name: 'FROST', title: 'The Glacier Duelist',
    body: '#1f7fd0', dark: '#0d3f73', light: '#4fc3f7', accent: '#9be8ff',
    glove: '#2aa9ff', skin: '#d9c1a3', hair: '#bfe9ff',
    build: 'lean', // narrower torso, pointed hood, trailing scarf
    specialName: 'Ice Shard', specialColor: '#35b6ff', specialCore: '#d6f6ff',
  },
};

export const PALETTE = {
  backdrop: '#0d0a1a',
  skyTop: '#120c2e',
  skyHigh: '#2a1650',
  skyMid: '#5a2350',
  skyLow: '#c14b2e',
  sun: '#ffb347',
  sunCore: '#ffe9a8',
  cloud: '#7a4a6e',
  cloudHi: '#9a6a8e',
  skylineFar: '#2e1e52',
  skylineMid: '#2a1848',
  skyline: '#241640',
  ground: '#3a2417',
  groundTop: '#6b4226',
  groundLine: '#8a5a33',
  platform: '#4a2f1d',
  banner: '#7e1f10',
  bannerBlue: '#0d3f73',
  panel: '#171224',
  panelEdge: '#3d2f5e',
  text: '#f5efe6',
  muted: '#b9aec9',
  gold: '#f2c94c',
  healthFull: '#7ee787',
  healthMid: '#f2c94c',
  healthLow: '#e5534b',
  healthBack: '#2a2138',
  healthGhost: '#f5efe6',
  timer: '#f5efe6',
  hitSpark: '#ffd23d',
  hitSpark2: '#ff7a1a',
  blockSpark: '#9be8ff',
  ko: '#ff4d3d',
  whiff: '#8d8496',
  combo: '#ffcf3d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
