[![Competition](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![Rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/tangyucheng816-ui/best-two-player-fighting-game/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![Reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/tangyucheng816-ui/best-two-player-fighting-game/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

# Ember Clash — a two-player fighting game

Two original fighters on one screen, played with keyboard and mouse, offline from
static files. **Ember**, the Forge Brawler (red, stocky, flame crest, headband),
against **Frost**, the Glacier Duelist (blue, lean, pointed hood, trailing scarf).
First to 2 rounds takes the match; each round is 60 seconds. The fight happens on
a sunset rooftop: drifting clouds, a three-layer skyline with lit windows, a
blinking antenna, string lights, embers rising on Ember's side and snow falling
on Frost's.

## How to play

| | Move | Jump | Block | Punch | Kick | Sweep | Uppercut | Special | Dash |
|---|---|---|---|---|---|---|---|---|---|
| **P1 — Ember** | A / D | W | S | F | G | V | B | H — Fireball | double-tap A / D |
| **P2 — Frost** | ← / → | ↑ | ↓ | K | L | . | / | ; — Ice Shard | double-tap ← / → |

Space, Enter or a click starts and restarts. P or Escape pauses.

- **Punch** is fast and short. **Kick** reaches further and hits harder.
- **Sweep** stays low and cracks a standing guard open (guard break: extra chip
  damage and a long blockstun). It ducks under high attacks while it is out.
- **Uppercut** rises high, beats a jumping opponent, and launches the victim
  into the air with the hardest hitstop and shake in the game.
- **Dash** (double-tap a move direction) bursts forward or back, leaving
  afterimages — close the gap or escape a corner in a blink.
- **Special** looses a blast that flies the whole arena (gold meter under the
  health bar shows when it is ready again). Two blasts meeting in the air cancel
  out in a bright clash.
- **Block** cuts a hit down to a chip of damage — but only while you face your
  opponent. Hits freeze the action for a frame (hitstop) and throw sparks; a
  whiffed swing kicks up dust instead.
- **Combos count**: consecutive hits within a short window build the counter
  under your health bar, and every hit floats its damage number above the
  victim. Run out the clock and the fighter with more health takes the round.

## Files

- `game/` — the game itself: `index.html` plus ES modules under `src/` (no
  framework, no build step, no network request).
  - `src/config.js` — every tuning number, colour and move definition.
  - `src/fighter.js` — one fighter's state machine, move timing, dash and launch.
  - `src/world.js` — the match: rounds, timer, hit resolution, projectiles,
    hitstop, sparks, combos, floating damage numbers, ambient embers and snow.
  - `src/render.js` — the stage, the fighters, the HUD and the screens.
  - `src/input.js` — two players on one keyboard, with double-tap dash detection.
  - `src/shots.js` — the deterministic screenshot scenes (`?shot=`).
  - `src/random.js` — the seeded RNG that makes those scenes repeatable.
  - `src/main.js` — boot and the fixed-step loop.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output`
  and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — 4 screenshots of the game itself: title, a combo landing with
  damage numbers, a fireball-vs-ice-shard clash, and the round winner.
- `shots.json` — the four screenshot scenes and their URLs.
- `serve.ts` — serve the game locally (`node serve.ts`, then http://localhost:8080).

Run it with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
