// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Flat shapes and canvas text; no images, no network.
//
// Fighters are drawn as original canvas figures, each in its own colours and build:
// Ember is stocky with a flame crest and a headband, Frost is lean with a pointed
// hood and a trailing scarf. Every pose — idle, walk, jump, punch, kick, sweep,
// uppercut, dash, special, block, hit, knocked out, winning — reads at a glance,
// and a hit lands with a spark, a frozen frame and a floating damage number.
// The stage is a sunset rooftop: drifting clouds, a three-layer skyline with lit
// windows, a blinking antenna, rooftop props and string lights, and embers rising
// on Ember's side while snow falls on Frost's.

import { ARENA, FIELD, FIGHTER, FONT, MOVES, PALETTE, ROUND_TIME, ROUNDS_TO_WIN } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 700, line: 30 };

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/** A tiny deterministic hash so the skyline's lit windows never flicker between frames. */
function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  // The ghost health bars trail the real ones, so a hit reads as a white flash.
  const ghost = new Map();

  // The skyline is laid out once, with lit windows picked by hash: stable forever.
  const skylineFar = [[0, 470, 120, 150], [150, 500, 90, 120], [300, 460, 140, 160], [470, 490, 100, 130], [640, 455, 130, 165], [820, 485, 110, 135], [980, 460, 140, 160], [1160, 500, 120, 120]];
  const skylineMid = [[40, 515, 130, 105], [220, 535, 110, 85], [400, 510, 150, 110], [610, 530, 120, 90], [800, 520, 130, 100], [1000, 505, 140, 115], [1180, 535, 100, 85]];
  const skylineNear = [[80, 555, 120, 65], [280, 570, 100, 50], [470, 550, 140, 70], [820, 560, 120, 60], [1020, 548, 130, 72]];
  const windows = [];
  for (const [bx, by, bw, bh] of [...skylineFar, ...skylineMid, ...skylineNear]) {
    for (let wx = bx + 12; wx < bx + bw - 12; wx += 26) {
      for (let wy = by + 14; wy < by + bh - 12; wy += 30) {
        if (hash01(wx * 3 + wy * 7) < 0.34) windows.push([wx, wy, hash01(wx + wy) < 0.5]);
      }
    }
  }
  // Three clouds, slow, at different heights and speeds.
  const clouds = [
    { x: 90, y: 120, w: 190, h: 30, speed: 7 },
    { x: 560, y: 82, w: 240, h: 36, speed: 11 },
    { x: 980, y: 168, w: 170, h: 26, speed: 5 },
  ];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function rrect(x, y, w, h, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, w, h, r);
    context.fill();
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  /** A limb as a thick round-capped line. */
  function limb(x1, y1, x2, y2, width, color) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  function drawCloud(c, t) {
    const span = FIELD.width + 360;
    const x = ((c.x + t * c.speed + 180) % span) - 180;
    context.fillStyle = PALETTE.cloud;
    context.beginPath();
    context.ellipse(x, c.y, c.w / 2, c.h / 2, 0, 0, Math.PI * 2);
    context.ellipse(x + c.w * 0.28, c.y - 8, c.w * 0.32, c.h * 0.42, 0, 0, Math.PI * 2);
    context.ellipse(x - c.w * 0.3, c.y + 4, c.w * 0.26, c.h * 0.36, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.cloudHi;
    context.beginPath();
    context.ellipse(x, c.y - 6, c.w * 0.36, c.h * 0.3, 0, 0, Math.PI * 2);
    context.fill();
  }

  function drawStage(state) {
    const t = state.time || 0;
    // Dusk sky in four bands, a low sun with a halo, and clouds drifting through it.
    const sky = context.createLinearGradient(0, 0, 0, FIELD.groundY);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.35, PALETTE.skyHigh);
    sky.addColorStop(0.68, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.groundY);
    context.save();
    context.globalAlpha = 0.22;
    circle(640, 430, 170, PALETTE.sun);
    context.globalAlpha = 0.35;
    circle(640, 430, 135, PALETTE.sun);
    context.restore();
    circle(640, 430, 108, PALETTE.sun);
    circle(640, 430, 76, PALETTE.sunCore);
    for (const c of clouds) drawCloud(c, t);
    // Three skyline layers, far to near, with their lit windows.
    context.fillStyle = PALETTE.skylineFar;
    for (const [x, y, w, h] of skylineFar) context.fillRect(x, y, w, h);
    context.fillStyle = PALETTE.skylineMid;
    for (const [x, y, w, h] of skylineMid) context.fillRect(x, y, w, h);
    context.fillStyle = PALETTE.skyline;
    for (const [x, y, w, h] of skylineNear) context.fillRect(x, y, w, h);
    for (const [x, y, warm] of windows) {
      context.fillStyle = warm ? 'rgba(255,210,61,0.85)' : 'rgba(155,232,255,0.7)';
      context.fillRect(x, y, 9, 11);
    }
    // An antenna on the far skyline, its beacon blinking once a second.
    context.strokeStyle = '#1a1230';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(700, 455);
    context.lineTo(700, 392);
    context.stroke();
    context.beginPath();
    context.moveTo(686, 408);
    context.lineTo(714, 408);
    context.stroke();
    if (Math.floor(t * 1.4) % 2 === 0) {
      context.save();
      context.globalAlpha = 0.5 + 0.4 * Math.sin(t * 9);
      circle(700, 388, 7, '#ff4d3d');
      context.restore();
      circle(700, 388, 4, '#ff8a7a');
    }
    // The rooftop platform: warm planks, a centre emblem, house banners,
    // an AC unit, a water tank and a string of warm bulbs overhead.
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.groundTop;
    context.fillRect(0, FIELD.groundY, FIELD.width, 10);
    context.strokeStyle = PALETTE.groundLine;
    context.lineWidth = 2;
    for (let x = 40; x < FIELD.width; x += 90) {
      context.beginPath();
      context.moveTo(x, FIELD.groundY + 12);
      context.lineTo(x, FIELD.height);
      context.stroke();
    }
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(640, FIELD.groundY + 52, 34, 0, Math.PI * 2);
    context.stroke();
    text('✦', 640, FIELD.groundY + 66, 30, PALETTE.gold, 'center', 'middle');
    // Rooftop props at the edges, clear of the fight.
    context.fillStyle = '#2c1c12';
    context.fillRect(96, FIELD.groundY - 34, 74, 34);
    context.fillStyle = '#4a2f1d';
    context.fillRect(104, FIELD.groundY - 26, 58, 8);
    context.fillRect(104, FIELD.groundY - 12, 58, 8);
    context.fillStyle = '#33241a';
    context.fillRect(1110, FIELD.groundY - 52, 64, 52);
    context.fillStyle = '#4a2f1d';
    context.beginPath();
    context.moveTo(1104, FIELD.groundY - 52);
    context.lineTo(1142, FIELD.groundY - 68);
    context.lineTo(1180, FIELD.groundY - 52);
    context.closePath();
    context.fill();
    // String lights sagging between two poles above the arena.
    context.strokeStyle = '#241a30';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(180, 84);
    context.quadraticCurveTo(640, 150, 1100, 84);
    context.stroke();
    for (let i = 0; i <= 12; i += 1) {
      const u = i / 12;
      const bx = 180 + (1100 - 180) * u;
      const by = 84 + Math.sin(u * Math.PI) * 58;
      circle(bx, by + 8, 4, i % 2 ? '#ffd23d' : '#ff9a5e');
    }
    // Banners at the arena's edges, each with its house mark.
    context.fillStyle = PALETTE.banner;
    context.fillRect(28, 96, 44, 150);
    context.fillStyle = PALETTE.bannerBlue;
    context.fillRect(FIELD.width - 72, 96, 44, 150);
    context.fillStyle = '#f5efe6';
    context.beginPath();
    context.moveTo(28, 246); context.lineTo(50, 226); context.lineTo(72, 246);
    context.closePath(); context.fill();
    context.beginPath();
    context.moveTo(FIELD.width - 72, 246); context.lineTo(FIELD.width - 50, 226); context.lineTo(FIELD.width - 28, 246);
    context.closePath(); context.fill();
    // Flame mark on Ember's banner, snowflake on Frost's.
    context.fillStyle = '#ffb347';
    context.beginPath();
    context.moveTo(50, 132);
    context.quadraticCurveTo(66, 158, 50, 176);
    context.quadraticCurveTo(34, 158, 50, 132);
    context.fill();
    context.strokeStyle = '#9be8ff';
    context.lineWidth = 3;
    for (let a = 0; a < 3; a += 1) {
      const ang = (a * Math.PI) / 3;
      context.beginPath();
      context.moveTo(FIELD.width - 50 - Math.cos(ang) * 12, 154 - Math.sin(ang) * 12);
      context.lineTo(FIELD.width - 50 + Math.cos(ang) * 12, 154 + Math.sin(ang) * 12);
      context.stroke();
    }
  }

  function drawAmbient(ambient) {
    for (const a of ambient) {
      const flicker = a.kind === 'ember' ? 0.55 + 0.45 * Math.sin(a.phase * 3) : 0.85;
      context.save();
      context.globalAlpha = clamp01(a.life / 2) * flicker;
      context.fillStyle = a.kind === 'ember' ? '#ff9a3c' : '#d6f6ff';
      context.beginPath();
      context.arc(a.x, a.y, a.size, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  function drawShadow(f) {
    const squash = f.onGround ? 1 : 0.55;
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(f.x, FIELD.groundY + 12, 52 * squash + 14, 9, 0, 0, Math.PI * 2);
    context.fill();
  }

  /** A fading afterimage left behind by a dash. */
  function drawGhost(g) {
    const a = clamp01(g.life / g.maxLife) * 0.35;
    context.save();
    context.globalAlpha = a;
    context.translate(g.x, g.y);
    context.scale(g.facing, 1);
    context.fillStyle = g.def.body;
    context.beginPath();
    context.roundRect(-26, -152, 52, 66, 12);
    context.fill();
    context.beginPath();
    context.arc(0, -164, 20, 0, Math.PI * 2);
    context.fill();
    context.fillRect(-14, -88, 10, 86);
    context.fillRect(4, -88, 10, 86);
    context.restore();
  }

  /**
   * One fighter, drawn in local space facing right (the caller flips it by facing).
   * The pose comes from the fighter's state and its move clock; a punch reaches, a
   * kick extends, a sweep stays low, an uppercut rises, a dash leans hard forward,
   * a block walls up, a hit leans back, a knockout lies flat.
   */
  function drawFighter(f) {
    const d = f.def;
    const stocky = d.build === 'stocky';
    const torsoW = stocky ? 62 : 48;
    const bob = f.state === 'idle' ? Math.sin(f.walkPhase * 0.6) * 2 : 0;
    const flash = f.state === 'hit' && Math.floor(f.hitstun / 2) % 2 === 0;
    const body = flash ? '#ffffff' : d.body;
    const dark = flash ? '#e8e8e8' : d.dark;
    const moveId = f.move ? f.move.def.id : null;
    const moveT = f.move ? f.move.t : 0;
    const moveDef = f.move ? f.move.def : null;
    const active = moveDef && moveT >= moveDef.startup && moveT < moveDef.startup + moveDef.active;

    context.save();
    context.translate(f.x, f.y);
    context.scale(f.facing, 1);

    if (f.state === 'ko') {
      // Flat on the ground, head away from the opponent, stars circling.
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.ellipse(0, 10, 86, 10, 0, 0, Math.PI * 2);
      context.fill();
      rrect(-96, -34, 150, 32, 12, body);
      circle(-104, -18, 20, d.skin);
      limb(-40, -8, 8, -4, 13, dark);
      limb(-40, -8, 14, -2, 13, dark);
      circle(-104, -24, 7, d.hair);
      context.fillStyle = PALETTE.gold;
      for (const [sx, sy] of [[-128, -58], [-96, -66], [-64, -58]]) {
        text('✦', sx, sy, 16, PALETTE.gold, 'center', 'middle');
      }
      context.restore();
      return;
    }

    // The sweep crouches the whole body low; the uppercut lifts it.
    let crouch = 0;
    let lift = 0;
    if (moveId === 'sweep') crouch = 52;
    if (moveId === 'uppercut' && active) lift = -14;

    // Legs. The stance widens to block, tucks to jump, reaches for a kick,
    // and stretches low along the ground for a sweep.
    const hipY = -88 + crouch;
    const step = f.state === 'walk' ? Math.sin(f.walkPhase) * 16 : 0;
    const spread = f.state === 'block' ? 26 : 16;
    const legColor = dark;
    if (moveId === 'kick' && moveT >= moveDef.startup) {
      limb(-8, hipY, -18, -2, 15, legColor);
      limb(6, hipY, 128, -68, 15, legColor);
      circle(132, -68, 9, d.glove);
      // Boot on the kicking foot.
      rrect(124, -76, 18, 12, 5, '#241a30');
    } else if (moveId === 'sweep' && moveT >= moveDef.startup - 2) {
      // One leg stretched low along the ground, the other folded under.
      limb(-8, hipY, -24, -6, 15, legColor);
      limb(6, hipY, 116, -16, 15, legColor);
      rrect(110, -24, 20, 12, 5, '#241a30');
    } else if (f.state === 'dash') {
      limb(-8, hipY, -30, -6, 15, legColor);
      limb(8, hipY, 34, -10, 15, legColor);
    } else if (!f.onGround) {
      limb(-8, hipY, -20, -34, 15, legColor);
      limb(8, hipY, 20, -40, 15, legColor);
    } else {
      limb(-8, hipY, -spread + step, -2, 15, legColor);
      limb(8, hipY, spread - step, -2, 15, legColor);
    }
    // Boots on the standing feet.
    if (moveId !== 'kick' && moveId !== 'sweep' && f.onGround) {
      rrect(-spread + step - 10, -10, 20, 10, 4, '#241a30');
      rrect(spread - step - 10, -10, 20, 10, 4, '#241a30');
    }

    // Torso, leaning into a punch or away from a hit, low on a sweep.
    let lean = 0;
    if (moveId === 'punch') lean = 8;
    if (moveId === 'special') lean = 6;
    if (moveId === 'sweep') lean = 14;
    if (moveId === 'uppercut') lean = active ? -6 : 4;
    if (f.state === 'dash') lean = 16;
    if (f.state === 'hit') lean = -12;
    if (f.state === 'block') lean = -4;
    context.save();
    context.translate(lean, bob + crouch + lift);
    // Shaded torso: a vertical gradient from light to body to dark.
    const grad = context.createLinearGradient(0, -152, 0, -84);
    grad.addColorStop(0, flash ? '#ffffff' : d.light);
    grad.addColorStop(0.45, body);
    grad.addColorStop(1, dark);
    context.fillStyle = grad;
    context.beginPath();
    context.roundRect(-torsoW / 2, -150, torsoW, 66, 12);
    context.fill();
    // Shoulder pads.
    circle(-torsoW / 2 + 4, -142, 9, dark);
    circle(torsoW / 2 - 4, -142, 9, dark);
    // Belt at the waist, with a buckle.
    context.fillStyle = d.accent;
    context.fillRect(-torsoW / 2, -96, torsoW, 10);
    context.fillStyle = PALETTE.gold;
    context.fillRect(-5, -97, 10, 12);
    // Chest emblem, glowing.
    context.save();
    context.globalAlpha = 0.9;
    circle(0, -124, 10, d.accent);
    context.restore();
    circle(0, -124, 5, '#fff6d8');

    // Head: Ember's flame crest and headband, Frost's pointed hood and scarf.
    circle(0, -164, 20, d.skin);
    if (d.id === 'ember') {
      context.fillStyle = d.hair;
      context.beginPath();
      context.moveTo(-18, -176);
      context.quadraticCurveTo(-6, -206, 4, -188);
      context.quadraticCurveTo(14, -204, 18, -176);
      context.closePath();
      context.fill();
      // Headband with tails that flutter with the walk phase.
      context.fillStyle = '#ff4d3d';
      context.fillRect(-20, -174, 40, 7);
      const flutter = Math.sin(f.walkPhase * 1.4) * 5;
      context.beginPath();
      context.moveTo(-19, -172);
      context.lineTo(-38, -166 + flutter);
      context.lineTo(-36, -158 + flutter);
      context.lineTo(-19, -166);
      context.closePath();
      context.fill();
    } else {
      context.fillStyle = d.light;
      context.beginPath();
      context.moveTo(-22, -158);
      context.quadraticCurveTo(-24, -196, 0, -198);
      context.quadraticCurveTo(24, -196, 22, -158);
      context.quadraticCurveTo(10, -172, 0, -172);
      context.quadraticCurveTo(-10, -172, -22, -158);
      context.closePath();
      context.fill();
      context.fillStyle = d.accent;
      context.beginPath();
      context.moveTo(-4, -198); context.lineTo(4, -198); context.lineTo(0, -210);
      context.closePath(); context.fill();
      // Scarf trailing behind, swaying with the walk phase.
      const sway = Math.sin(f.walkPhase * 1.2) * 6;
      context.strokeStyle = d.accent;
      context.lineWidth = 7;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(-16, -150);
      context.quadraticCurveTo(-34, -146 + sway, -44, -134 + sway);
      context.stroke();
    }
    // Eye, looking toward the opponent, with a brow above it.
    circle(9, -166, 3.5, '#14101f');
    context.strokeStyle = '#14101f';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(4, -174);
    context.lineTo(14, -173);
    context.stroke();
    context.restore();

    // Arms, in local space (the torso's lean is already applied above only to the
    // torso; arms are drawn from the shoulder, so they follow the same lean).
    const shoulderY = -136 + bob + crouch + lift;
    const shoulderX = lean;
    if (f.state === 'win') {
      limb(shoulderX, shoulderY, shoulderX + 16, shoulderY - 52, 13, body);
      circle(shoulderX + 16, shoulderY - 56, 9, d.glove);
      limb(shoulderX, shoulderY, shoulderX + 30, shoulderY + 18, 13, body);
      circle(shoulderX + 30, shoulderY + 20, 9, d.glove);
    } else if (f.state === 'block' || f.blockstun > 0) {
      // Both forearms up in front: a guard that reads as a wall.
      limb(shoulderX, shoulderY, shoulderX + 26, shoulderY - 26, 13, body);
      limb(shoulderX, shoulderY, shoulderX + 30, shoulderY + 2, 13, body);
      circle(shoulderX + 28, shoulderY - 28, 9, d.glove);
      circle(shoulderX + 32, shoulderY, 9, d.glove);
      context.strokeStyle = d.light;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(shoulderX + 30, shoulderY - 12, 26, -1.1, 1.1);
      context.stroke();
    } else if (moveId === 'uppercut' && moveT >= moveDef.startup - 2) {
      // One fist driven straight up, the other arm braced low.
      limb(shoulderX, shoulderY, shoulderX + 12, shoulderY - 78, 13, body);
      circle(shoulderX + 12, shoulderY - 82, 11, d.glove);
      limb(shoulderX, shoulderY, shoulderX - 14, shoulderY + 22, 13, body);
      circle(shoulderX - 16, shoulderY + 24, 9, d.glove);
    } else if (moveId === 'sweep' && moveT >= moveDef.startup - 2) {
      // Both hands planted low behind for balance while the leg sweeps.
      limb(shoulderX, shoulderY, shoulderX - 18, shoulderY + 34, 13, body);
      limb(shoulderX, shoulderY, shoulderX - 26, shoulderY + 8, 13, body);
      circle(shoulderX - 20, shoulderY + 36, 9, d.glove);
      circle(shoulderX - 28, shoulderY + 10, 9, d.glove);
    } else if (moveId === 'punch' && moveT >= moveDef.startup) {
      // The jab is out; the rear hand stays at the chin.
      limb(shoulderX, shoulderY, shoulderX + 88, shoulderY - 6, 13, body);
      circle(shoulderX + 92, shoulderY - 6, 10, d.glove);
      limb(shoulderX, shoulderY, shoulderX + 10, shoulderY + 22, 13, body);
      circle(shoulderX + 10, shoulderY + 24, 9, d.glove);
    } else if (moveId === 'special' && moveT >= moveDef.startup - 2) {
      // Both palms forward, loosing the blast.
      limb(shoulderX, shoulderY, shoulderX + 44, shoulderY - 14, 13, body);
      limb(shoulderX, shoulderY, shoulderX + 44, shoulderY + 10, 13, body);
      circle(shoulderX + 48, shoulderY - 14, 9, d.glove);
      circle(shoulderX + 48, shoulderY + 10, 9, d.glove);
    } else if (moveId === 'kick') {
      limb(shoulderX, shoulderY, shoulderX - 12, shoulderY + 16, 13, body);
      limb(shoulderX, shoulderY, shoulderX - 6, shoulderY - 20, 13, body);
      circle(shoulderX - 14, shoulderY + 18, 9, d.glove);
      circle(shoulderX - 8, shoulderY - 22, 9, d.glove);
    } else if (moveId === 'sweep') {
      limb(shoulderX, shoulderY, shoulderX + 10, shoulderY + 20, 13, body);
      limb(shoulderX, shoulderY, shoulderX + 4, shoulderY - 18, 13, body);
      circle(shoulderX + 12, shoulderY + 22, 9, d.glove);
      circle(shoulderX + 6, shoulderY - 20, 9, d.glove);
    } else if (f.state === 'dash') {
      // Arms pumping back while the body leans into the burst.
      limb(shoulderX, shoulderY, shoulderX - 24, shoulderY - 6, 13, body);
      limb(shoulderX, shoulderY, shoulderX - 18, shoulderY + 22, 13, body);
      circle(shoulderX - 26, shoulderY - 6, 9, d.glove);
      circle(shoulderX - 20, shoulderY + 24, 9, d.glove);
    } else if (f.state === 'hit') {
      limb(shoulderX, shoulderY, shoulderX - 26, shoulderY - 26, 13, body);
      limb(shoulderX, shoulderY, shoulderX - 20, shoulderY + 20, 13, body);
      circle(shoulderX - 28, shoulderY - 28, 9, d.glove);
      circle(shoulderX - 22, shoulderY + 22, 9, d.glove);
    } else {
      // Guard: fists up, ready.
      limb(shoulderX, shoulderY, shoulderX + 22, shoulderY - 22, 13, body);
      limb(shoulderX, shoulderY, shoulderX + 18, shoulderY + 16, 13, body);
      circle(shoulderX + 24, shoulderY - 24, 9, d.glove);
      circle(shoulderX + 20, shoulderY + 18, 9, d.glove);
    }
    context.restore();
  }

  function drawProjectile(pr) {
    const pulse = 1 + Math.sin(performance.now() / 90) * 0.12;
    context.save();
    context.globalAlpha = 0.35;
    circle(pr.x, pr.y, pr.radius * 1.9 * pulse, pr.color);
    context.globalAlpha = 1;
    circle(pr.x, pr.y, pr.radius * pulse, pr.color);
    circle(pr.x, pr.y, pr.radius * 0.55, pr.core);
    // A bright leading edge, so the blast reads as travelling.
    circle(pr.x + Math.sign(pr.vx) * pr.radius * 0.5, pr.y, pr.radius * 0.3, '#ffffff');
    context.restore();
  }

  function drawParticles(particles) {
    for (const pt of particles) {
      const a = clamp01(pt.life / pt.maxLife);
      context.save();
      context.globalAlpha = a;
      context.fillStyle = pt.color;
      context.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      context.restore();
    }
  }

  /** Floating damage numbers and labels: they rise and fade above the hit. */
  function drawFloaters(floaters) {
    for (const fl of floaters) {
      const a = clamp01(fl.life / fl.maxLife);
      const size = fl.big ? 30 : 22;
      context.save();
      context.globalAlpha = a;
      context.font = `900 ${size}px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.lineWidth = 5;
      context.strokeStyle = 'rgba(10,7,20,0.85)';
      context.strokeText(fl.text, fl.x, fl.y);
      context.fillStyle = fl.color;
      context.fillText(fl.text, fl.x, fl.y);
      context.restore();
    }
  }

  /**
   * The bright core flash of a hit: a starburst that reads in a still frame.
   * A block draws a pale ring instead; a projectile clash draws a double burst.
   */
  function drawImpact(impact) {
    if (!impact) return;
    const a = clamp01(impact.life / impact.maxLife);
    const r = impact.big ? 34 : 22;
    context.save();
    context.globalAlpha = a;
    if (impact.block) {
      context.strokeStyle = '#9be8ff';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(impact.x, impact.y, r, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = '#f5efe6';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(impact.x, impact.y, r * 0.6, 0, Math.PI * 2);
      context.stroke();
    } else {
      context.fillStyle = '#fff6d8';
      context.beginPath();
      context.arc(impact.x, impact.y, r * 0.55, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = impact.clash ? '#9be8ff' : '#ffd23d';
      context.lineWidth = 5;
      for (let i = 0; i < 8; i += 1) {
        const ang = (i / 8) * Math.PI * 2 + 0.4;
        context.beginPath();
        context.moveTo(impact.x + Math.cos(ang) * r * 0.5, impact.y + Math.sin(ang) * r * 0.5);
        context.lineTo(impact.x + Math.cos(ang) * r * 1.5, impact.y + Math.sin(ang) * r * 1.5);
        context.stroke();
      }
      if (impact.clash) {
        context.strokeStyle = '#ffd23d';
        for (let i = 0; i < 8; i += 1) {
          const ang = (i / 8) * Math.PI * 2 + 0.8;
          context.beginPath();
          context.moveTo(impact.x + Math.cos(ang) * r * 0.7, impact.y + Math.sin(ang) * r * 0.7);
          context.lineTo(impact.x + Math.cos(ang) * r * 1.9, impact.y + Math.sin(ang) * r * 1.9);
          context.stroke();
        }
      }
    }
    context.restore();
  }

  function healthColor(frac) {
    if (frac > 0.5) return PALETTE.healthFull;
    if (frac > 0.25) return PALETTE.healthMid;
    return PALETTE.healthLow;
  }

  function drawHealthBar(f, x, y, width, flip, combo) {
    const frac = clamp01(f.health / FIGHTER.maxHealth);
    const key = f.def.id;
    const shown = ghost.get(key) ?? frac;
    const next = shown + (frac - shown) * 0.08;
    ghost.set(key, next);
    // Frame.
    rrect(x - 3, y - 3, width + 6, 32, 6, '#0a0714');
    // The ghost (damage just taken) trails behind the real bar.
    context.fillStyle = PALETTE.healthBack;
    context.fillRect(x, y, width, 26);
    const ghostW = next * width;
    const realW = frac * width;
    context.fillStyle = PALETTE.healthGhost;
    if (flip) context.fillRect(x + width - ghostW, y, ghostW, 26);
    else context.fillRect(x, y, ghostW, 26);
    context.fillStyle = healthColor(frac);
    if (flip) context.fillRect(x + width - realW, y, realW, 26);
    else context.fillRect(x, y, realW, 26);
    // Name and round pips.
    text(f.def.name, flip ? x + width : x, y - 10, 20, PALETTE.text, flip ? 'right' : 'left');
    for (let i = 0; i < ROUNDS_TO_WIN; i += 1) {
      const px = flip ? x + width - 14 - i * 26 : x + 14 + i * 26;
      circle(px, y + 44, 8, i < f.roundsWon ? PALETTE.gold : '#3a3049');
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(px, y + 44, 8, 0, Math.PI * 2);
      context.stroke();
    }
    // Special meter: fills as the blast recharges, gold when ready.
    const ready = f.specialCooldown === 0;
    const meterFrac = ready ? 1 : 1 - f.specialCooldown / MOVES.special.cooldown;
    const my = y + 58;
    context.fillStyle = '#2a2138';
    context.fillRect(x, my, width, 7);
    context.fillStyle = ready ? PALETTE.gold : f.def.light;
    if (flip) context.fillRect(x + width - meterFrac * width, my, meterFrac * width, 7);
    else context.fillRect(x, my, meterFrac * width, 7);
    text(
      ready ? `${f.def.specialName.toUpperCase()} READY` : f.def.specialName.toUpperCase(),
      flip ? x + width : x, my + 20, 12, ready ? PALETTE.gold : PALETTE.muted, flip ? 'right' : 'left',
    );
    // Combo counter: big and pulsing under the bar while the combo is alive.
    if (combo && combo.count >= 2) {
      const pulse = 1 + (combo.timer / 1.4) * 0.25;
      const size = Math.round(30 * pulse);
      const cx = flip ? x + width - 70 : x + 70;
      context.save();
      context.textAlign = flip ? 'right' : 'left';
      context.textBaseline = 'top';
      context.font = `900 ${size}px ${FONT}`;
      context.lineWidth = 6;
      context.strokeStyle = 'rgba(10,7,20,0.85)';
      context.strokeText(`${combo.count} HITS`, cx, y + 76);
      context.fillStyle = PALETTE.combo;
      context.fillText(`${combo.count} HITS`, cx, y + 76);
      context.restore();
      text('COMBO', flip ? x + width - 70 : x + 70, y + 76 + size + 4, 13, f.def.light, flip ? 'right' : 'left');
    }
  }

  function drawHud(state) {
    drawHealthBar(state.p1, 40, 30, 460, false, state.comboP1);
    drawHealthBar(state.p2, 780, 30, 460, true, state.comboP2);
    // Timer in the middle.
    const t = Math.ceil(state.timer);
    rrect(588, 22, 104, 52, 8, '#0a0714');
    text(String(Math.max(0, t)), 640, 62, 40, PALETTE.timer, 'center');
    text(`ROUND ${state.round}`, 640, 92, 15, PALETTE.muted, 'center');
    // Controls, small, at the bottom — kept short so the two lines never meet.
    text('P1 EMBER — A/D move · W jump · S block · F punch · G kick · V sweep · B uppercut · H fireball', 40, FIELD.height - 16, 12, PALETTE.muted, 'left');
    text('P2 FROST — ←/→ move · ↑ jump · ↓ block · K punch · L kick · . sweep · / uppercut · ; ice shard', FIELD.width - 40, FIELD.height - 16, 12, PALETTE.muted, 'right');
  }

  function drawPanel(title, lines, prompt, top) {
    const height = 104 + lines.length * 28 + 64;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = top === undefined ? (FIELD.height - height) / 2 : top;
    context.fillStyle = 'rgba(10,7,20,0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    rrect(x, y, PANEL.width, height, 14, PALETTE.panel);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    text(title, FIELD.width / 2, y + 64, 42, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 112 + i * 28, 18, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.gold, 'center');
  }

  function drawBanner(main, sub, color) {
    context.save();
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = 'rgba(0,0,0,0.6)';
    context.shadowBlur = 18;
    context.fillStyle = color || PALETTE.text;
    context.font = `900 92px ${FONT}`;
    context.fillText(main, FIELD.width / 2, FIELD.height / 2 - 30);
    context.shadowBlur = 0;
    if (sub) {
      context.font = `600 28px ${FONT}`;
      context.fillStyle = PALETTE.text;
      context.fillText(sub, FIELD.width / 2, FIELD.height / 2 + 44);
    }
    context.restore();
  }

  const TITLE_LINES = [
    'EMBER — the Forge Brawler  ·  FROST — the Glacier Duelist',
    'First to 2 rounds · 60 seconds a round · combos count, sweeps break guards',
    'P1: A/D move · W jump · S block · F punch · G kick · V sweep · B uppercut · H fireball',
    'P2: ←/→ move · ↑ jump · ↓ block · K punch · L kick · . sweep · / uppercut · ; ice shard',
    'Double-tap a move direction to dash · Space starts · P pauses',
  ];

  /** Paint one frame: the stage, the fighters, the HUD, then the screen's panel. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Screen shake: a dying tremor on the heavy hits, nothing at rest.
    const sh = state.shake || 0;
    const ox = (Math.random() - 0.5) * sh * 16;
    const oy = (Math.random() - 0.5) * sh * 12;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + ox * view.scale, view.y + oy * view.scale);
    drawStage(state);
    drawAmbient(state.ambient);
    drawShadow(state.p1);
    drawShadow(state.p2);
    for (const g of state.ghosts) drawGhost(g);
    drawFighter(state.p1);
    drawFighter(state.p2);
    for (const pr of state.projectiles) drawProjectile(pr);
    drawParticles(state.particles);
    drawImpact(state.impact);
    drawFloaters(state.floaters);
    drawHud(state);
    if (screen === SCREEN_TITLE) {
      // The title panel sits high, so both fighters stand clear below it.
      drawPanel('EMBER CLASH', TITLE_LINES, 'Press Space or click to start', 40);
    } else if (state.phase === 'intro' && state.banner) {
      drawBanner(state.banner.main, state.banner.sub, state.banner.main === 'FIGHT!' ? PALETTE.gold : PALETTE.text);
    } else if (state.phase === 'roundEnd' && state.banner) {
      drawBanner(state.banner.main, state.banner.sub, state.banner.main === 'K.O.!' ? PALETTE.ko : PALETTE.text);
    } else if (state.phase === 'matchEnd' && state.banner) {
      drawBanner(state.banner.main, state.banner.sub, PALETTE.gold);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The fighters will wait for you.'], 'Press P to resume');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
