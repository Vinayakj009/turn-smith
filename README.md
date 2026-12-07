# TurnSmith

A 3D twisty-cube trainer: a virtual 3×3 cube you turn by swiping, 10 levels of undo-the-twist challenges, and free play with a timer. It works offline once opened and installs on a phone like an app.

**Live app:** https://vinayakj009.github.io/turn-smith/ · **All games:** https://vinayakj009.github.io/

## How to play

- **Swipe** across the cube to turn the layer under your finger. **Drag** on the space around it to look around; ↺ puts the view back.
- Keyboard: U D L R F B turn a face clockwise (Shift for anticlockwise), M E S turn the middle layers, arrow keys turn the whole cube, Backspace undoes, H gives a hint, Esc stops.
- Moves are counted the usual face-turn way: a half turn is one move (two quarter turns of the same face in a row count once), a middle-layer turn is two, whole-cube turns are free. Undo takes a move back, but the undone move still counts.

## Modes

- **Challenges:** 10 levels of 10 puzzles each. Solve 8 of 10 to unlock the next level. After a fail the cube shakes and plays a solution slowly; you can retry the puzzle once or skip it. Streaks of 2, 4, 8, 16 … play the horns, as in Spelling Bee.
- **Solve my cube** (hidden for now, see Levels): tap your cube's colours onto a flat net (centres fixed, white on top, green in front). The app checks it is a real cube (nine of each colour, no twisted corner, flipped edge or swapped pair), then shows the Fast or Learn solution move by move on the 3D cube with an arrow on each layer.
- **Free play:** scramble the 3D cube and race the clock (best, average of 5, average of 12), or time solves of your own real cube.

## Levels

10 levels, from `docs/js/levels.js`. Every level is undo puzzles: level n is a twist that needs n + 2 moves to undo (level 1: 3 moves, level 10: 12 moves), with 2 spare moves and 3 hints per level. Half turns join the twists from level 3. Solve 8 of a level's 10 puzzles to unlock the next. Twists of up to 7 moves are checked with an exact search to need exactly that many; longer ones are checked to need more than 7.

Solve my cube (Fast and Learn solutions) is built but hidden for now; it comes back in a later version.

## Files

- `docs/` is the whole app, served by GitHub Pages from `main` `/docs`. Plain HTML, CSS and JavaScript modules, no build step.
  - `js/cube.js`: the cube model (54 stickers, every move built from 3D geometry), real-cube check, scrambles.
  - `js/search.js`: exact shortest solutions up to 7 moves (meet in the middle), for puzzle checks and hints.
  - `js/learn.js`: the Learn (beginner layer-by-layer) solver, written for TurnSmith.
  - `js/fast.js`, `js/fast-worker.js`: the Fast solver, run in a Web Worker.
  - `js/levels.js`, `js/puzzles.js`: levels and puzzles. `js/view3d.js`: the three.js cube and swipe controls. `js/app.js`: screens, saving.
  - `vendor/three/`: three.js r187 (MIT), minified into one file and loaded with an import map.
  - `vendor/cubejs/`: the cubejs two-phase solver 1.3.2 (MIT, licence kept alongside).
  - `sw.js`: service worker, scoped to `/turn-smith/`, cache named `turn-smith-<version>`. Everything saved uses keys starting with `turnsmith.`.
- `scripts/test.mjs`: checks the cube model against cubejs, solves thousands of random cubes with both solvers, and checks every level's puzzles are beatable (`node scripts/test.mjs`, or `quick`).
- `scripts/build.mjs`: refreshes the offline file list and version in `docs/sw.js`.
- `scripts/icons.mjs`: draws the app icons.
- `server.js`: tiny local server (`node server.js`, then http://localhost:8080/).

**After changing anything in `docs/`, run `node scripts/build.mjs`**, otherwise installed apps keep the old cached version.
