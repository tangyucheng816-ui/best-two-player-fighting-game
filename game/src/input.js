// Keyboard and pointer input for two players on one keyboard, plus the shared
// confirm (start / restart) and pause actions. Held keys steer; attack and jump keys
// are edge-triggered, so a press between two frames is never lost and never counted
// twice. A fresh press of a move direction is reported as `tapDir` for one frame:
// press the same direction twice in quick succession and the fighter dashes.
//
// Player 1 — Ember:  A / D move, W jump, S block, F punch, G kick, V sweep,
//                     B uppercut, H fireball. Double-tap A or D to dash.
// Player 2 — Frost:  Arrow keys move / jump / block, K punch, L kick, . sweep,
//                     / uppercut, ; ice shard. Double-tap an arrow to dash.
// Start / restart: Space, Enter, or a click. Pause: P or Escape.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const P1 = {
  left: 'KeyA', right: 'KeyD', jump: 'KeyW', block: 'KeyS',
  punch: 'KeyF', kick: 'KeyG', sweep: 'KeyV', uppercut: 'KeyB', special: 'KeyH',
};
const P2 = {
  left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', block: 'ArrowDown',
  punch: 'KeyK', kick: 'KeyL', sweep: 'Period', uppercut: 'Slash', special: 'Semicolon',
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

// Keys the game uses at all: their browser defaults (scrolling, mostly) are suppressed.
const GAME_KEYS = new Set([
  ...Object.values(P1), ...Object.values(P2),
  'Space', 'Enter', 'KeyP', 'Escape',
]);

function readPlayer(held, pressed, map) {
  // A direction key pressed this frame (and not already held) is a fresh tap.
  let tapDir = 0;
  if (pressed.has(map.left)) tapDir = -1;
  else if (pressed.has(map.right)) tapDir = 1;
  return {
    move: (held.has(map.right) ? 1 : 0) - (held.has(map.left) ? 1 : 0),
    tapDir,
    jump: pressed.has(map.jump),
    block: held.has(map.block),
    punch: pressed.has(map.punch),
    kick: pressed.has(map.kick),
    sweep: pressed.has(map.sweep),
    uppercut: pressed.has(map.uppercut),
    special: pressed.has(map.special),
  };
}

export function createInput(target) {
  const held = new Set();
  const pressed = new Set();
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (!GAME_KEYS.has(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    pressed.add(event.code);
    if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything.
  window.addEventListener('blur', () => {
    held.clear();
    pressed.clear();
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The two players' inputs for this frame. Call once per frame, after stepping. */
    takePlayers() {
      const p1 = readPlayer(held, pressed, P1);
      const p2 = readPlayer(held, pressed, P2);
      pressed.clear();
      return { p1, p2 };
    },
    /** The one-shot confirm / pause presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
