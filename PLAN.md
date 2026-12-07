# TurnSmith: game plan

Dec 7, 2026 · Vinayak Shantaram Joshi · Draft for review

## Overview

TurnSmith is a 3D twisty-cube trainer: a virtual 3×3 cube you turn by swiping, 50 levels of challenges that build from undoing one twist to timed full solves, and a solver that shows how to solve your own real cube two ways, Fast and Learn. It lives in its own repo at `vinayakj009.github.io/turn-smith/` and gets a card on the BrainGym hub.

- **Goal:** train look-ahead, spatial reasoning and real cube-solving skill, step by step.
- **Audience:** children and adults, including people who have never solved a cube; levels 1 to 5 must feel easy for anyone.
- **Platforms:** phone (portrait, touch) and laptop (mouse and keyboard), installable as an offline app like ChaserRead and NumberCrunch.
- **3D:** three.js (WebGL), vendored into the repo with no build step. The cube is 27 blocks built in code, so there are no model files.
- **Name:** never use the word "Rubik's" anywhere (it's a trademark). Say "cube" or "twisty cube".
- **Pattern:** levels, level-up popup, settings, stats and install work like ChaserRead and NumberCrunch. The streak and cheers work like Spelling Bee.

## Core gameplay

The app has three modes on the home screen: **Challenges** (the 50 levels), **Solve my cube** (Fast and Learn solutions) and **Free play** (scramble, turn, time yourself).

**The cube.**

- A standard 3×3 with standard colours: white opposite yellow, green opposite blue, red opposite orange. White on top and green in front at the start.
- Moves use standard letters: U D L R F B, with ′ for anticlockwise and 2 for a half turn. Middle-layer and whole-cube turns are allowed for turning, but moves are counted in the usual face-turn way.
- A turn animates in about 150 ms (setting: fast, normal, slow). Turns queue so quick swipes are never lost.
- The cube notices when it's solved, in any orientation.

**Controls.**

- **Phone:** swipe across the cube to turn the layer under your finger in that direction. Drag on the background to look around the cube. A small ↺ button snaps the view back to the start.
- **Laptop:** the same with the mouse, plus keys: U D L R F B turn clockwise, with Shift for anticlockwise. Arrow keys turn the whole cube. Space starts and stops the timer in Free play.
- **Undo** (⟲) takes back the last move. In challenges, an undone move still counts toward the move limit, so undo is for fixing a slip, not for free tries. (Open question 1.)
- **Swipe feel is the riskiest part.** It gets built and phone-tested first, before anything else. A swipe must pick the right layer on a small screen at least 95% of the time in testing.

**Challenges: how a level plays.**

1. Each level is a set of 10 puzzles. A puzzle is solved when the cube is solved within the level's rules (move limit and, on later levels, time limit).
2. Solving 8 of the 10 unlocks the next level.
3. After a fail, the player can retry that puzzle once (counts as a new try) or skip it.
4. Puzzles come from a fixed seed per level, so the same level always gives the same 10 puzzles (fair and learnable), with "New puzzles" in settings to reshuffle.

**Right and wrong.**

- **Solved:** the cube does a short spin, a star burst and cheer word play, the streak goes up, and the next puzzle appears.
- **Failed** (move or time limit hit): the cube shakes, then plays the shortest answer back slowly so the player sees how it was done. The streak resets.

**Streak (like Spelling Bee).** "🔥 N in a row" for puzzles solved in a row. Doubling the streak (2, 4, 8, 16 …) plays the horns and a big 🎺🎉🔥 burst. Best streak ever is saved.

**Free play.** Scramble (a fair random 20-move scramble), then solve with a timer that starts on the first turn. Keeps best time, average of 5 and average of 12. Includes a "real cube" timer: scramble shown as letters for your own cube, Space or tap to start and stop.

**Solve my cube.**

1. **Enter colours** by tapping: pick a colour, tap squares on a flat net of the six faces (or on the 3D cube). Centres are fixed, so the player fills 48 squares.
2. **Check:** before solving, the app checks nine of each colour and that the cube is one a real cube can reach (no twisted corner, flipped edge or swapped pair). If not, it says what's wrong in plain words ("one corner looks twisted, check the yellow-red-green corner").
3. **Pick a solution:**
   - **Fast:** a two-phase solver finds about 20 moves in a second or two. Shown in its two labelled parts, with moves grouped where they match well-known patterns, so someone practising it has something to study.
   - **Learn:** the beginner layer-by-layer method in 7 steps: white cross, white corners, middle layer, yellow cross, yellow edges, place yellow corners, twist yellow corners. Each step has a one-line goal, a short explanation and its moves.
4. **Follow along:** the 3D cube shows the entered cube and plays one move at a time with an arrow on the layer. Next and Back buttons, and an auto-play speed. The player copies each move on their real cube.
5. Camera scanning comes in version 2 (see Staging).

## Levels and scoring

There are 50 levels in five bands; each unlocks after 8 of 10 puzzles at the level below, and every level stays beatable.

**Difficulty settings.** Each level mixes these settings, each moving between a level 1 value and a level 50 limit:

| Setting | Level 1 | Level 50 (limit) |
| --- | --- | --- |
| Puzzle type | undo puzzle | full scramble |
| Scramble length (undo puzzles) | 1 move | 7 moves |
| Move limit | scramble + 3 spare | scramble exactly |
| Half turns and back faces (D, B) in scrambles | none | all faces, half turns |
| Time limit per puzzle | none (levels 1 to 10) | full solve in 3 minutes |
| Hints (glow on the layer to turn) | 3 per level | none |
| View | turns freely, starts at a helpful angle | starts at a random angle |

**The five bands** (the exact steps come from the formula below):

| Levels | What it trains |
| --- | --- |
| 1 to 10 | Undo puzzles of 1 to 3 moves; U, R, F only, then L; spare moves and hints; no timer |
| 11 to 20 | Undo puzzles of 3 to 5 moves; all faces, half turns; spare moves shrink to 1; timer starts (generous) |
| 21 to 30 | Learn drills: a cube where only one beginner step is left (for example, "finish the white cross"), working up the 7 steps in order; the Learn hint for that step is available |
| 31 to 40 | Undo puzzles of 5 to 7 moves with exact move limits, mixed with last-layer drills (steps 4 to 7) against the clock |
| 41 to 50 | Timed full solves: the player solves a full scramble any way they like, with a time limit that falls from 15 minutes to 3 minutes; no hints |

**The surprise mix (same as ChaserRead and NumberCrunch).** Within each band, difficulty rises steadily, and a fixed, seeded pseudo-random choice decides which one or two settings take that level's step. The mix is the same on every play, no step is big, and all levels come from one formula plus the band table. The settings screen shows what each level changes.

**Keeping every level beatable.**

- Undo puzzles are checked so the scramble can't be solved in fewer moves than intended by accident (otherwise a "5-move" puzzle could be a 3-move one) and so the move limit always allows the true shortest solution. A small exact search (fine for 7 moves) does this at puzzle-generation time.
- Learn drills are built by solving a random cube with the Learn solver up to the step before, so they're always valid.
- Full-solve time limits are tuned for someone who has learned the beginner method in levels 21 to 30. Levels 45 to 50 must be play-tested before release. (Open question 2.)

**Score.** Each solved puzzle earns 10 × level points, plus a bonus for spare moves left (and, on timed levels, spare seconds). Fails earn nothing.

**Level-up popup (same as ChaserRead).** "Level 7 unlocked!" with what changes, **Go to level 7** (Enter) and **Stay on level 6** (Esc). Input ignored for the first 0.5 s, and swipes never trigger the buttons. Levels 10, 20, 30, 40 and 50 get a bigger celebration, and finishing level 30 says "You can now solve a cube with the beginner method."

## Screens and features

| Screen or feature | What it does |
| --- | --- |
| Home | Challenges (highest unlocked level), Solve my cube, Free play, best streak, best full-solve time, today's practice time, ← All games, ⚙ settings |
| First-run setup | 30-second how-to: swipe to turn, drag to look, undo; then three 1-move practice puzzles; "Run setup again" in settings |
| Challenge play | Level, puzzle N of 10, moves used / limit, timer (when the level has one), 🔥 streak; the 3D cube; undo, hint and 🏠 buttons |
| Level-up popup | As above |
| Level summary | Puzzles solved, average moves, average time, best streak, new-best markers, Next level / Try again |
| Solve my cube | Colour entry, check, Fast or Learn, follow-along player |
| Free play | Scramble, timer, best and averages, real-cube timer |
| ⚙ Settings | Level picker (unlocked only, with what each level changes), turn speed, sound on or off, show move letters on the cube, new puzzles, reset stats, run setup again, About with version and offline status |
| Stats | Highest level, best streak, puzzles solved, average moves over the shortest possible, full-solve best, average of 5 and 12, recent solves, 30-day practice chart with daily streak |
| Install app | Chrome on Android and computers; iPhone gets Share, then Add to Home Screen instructions |
| Offline | Service worker caches the app, three.js and the solver after the first visit; updates apply on the home screen |
| Pause and protect | Pauses timers when the app goes to the background; 🏠 and the phone back button ask "Stop playing?" with Keep playing as the big button |
| No WebGL | A short message on the rare device without WebGL, with a link back to the hub |

**Reset stats** clears levels, times, streaks and history after a confirm.

## Staging

- **Version 1 (this build):** the 3D cube, swipe controls, 50 levels, Free play, Solve my cube with tapped-in colours, Fast and Learn solutions, stats, offline, install.
- **Version 2 (later, its own task):** camera scanning. Hold each face up to a 3×3 grid, read colours using the centre square as the reference for your lighting, then go straight to the check-and-correct screen. Runs on the device, no backend.

## Repo and hub

| Repo | Live address | Local folder |
| --- | --- | --- |
| `Vinayakj009/turn-smith` (new, public) | https://vinayakj009.github.io/turn-smith/ | `…/Programs/turn-smith` |
| `Vinayakj009/vinayakj009.github.io` (hub) | https://vinayakj009.github.io/ | `…/Programs/BrainGym` |

- Plain HTML, CSS and JavaScript ES modules, no framework and no build step beyond `scripts/build.mjs` (regenerates the service worker's cache list). GitHub Pages from `main` `/docs`.
- three.js minified file copied into `docs/vendor/three/` with an import map, like the BlackMirror prototype. About 170 KB compressed.
- Fast solver: the open-source two-phase solver `cubejs` (MIT licence; licence checked and kept in the repo), copied into `docs/vendor/`. Its tables are built once in a Web Worker on first use (a few seconds, with a "warming up the solver" note) so the screen never freezes.
- Learn solver: written for TurnSmith, step by step, so each step can be explained.
- Own manifest and icons, own service worker with cache `turn-smith-<VERSION>`, own localStorage prefix `turnsmith.`.
- No shared code with other repos; start from a copy of NumberCrunch's `docs/` for levels, popups, settings, stats, install and streak code.
- Back link "← All games" to https://vinayakj009.github.io/.
- Hub: one line in the `GAMES` list, emoji 🧊, "Twist, solve and learn the cube in 3D."

## Build notes

- **Build order:** swipe controls on a phone first, then the cube model and solved check, then levels, then solvers, then the rest.
- **Cube model tests:** a test script checks that every move and its inverse cancel, that four quarter turns return to solved, and that known move sequences give known results.
- **Puzzle tests:** generate every level's puzzles and check each undo puzzle's true shortest solution equals its scramble length and fits the move limit, and each Learn drill has exactly one step left.
- **Solver tests:** solve thousands of random cubes with both solvers and check each solution actually solves the cube; Fast should stay near 20 moves, Learn under about 150.
- **Performance:** 60 fps on a mid-range phone; render only while something moves.
- **Spelling Bee freeze:** its repo stays untouched until after 12 Dec 2026.
- **Publishing:** the public GitHub repo is created through Claude in Chrome, Pages turned on from `main` `/docs`.

**Done when:** TurnSmith is live at its address, the hub links to it, it installs and works offline on a phone, swiping feels right on a phone, both solvers pass their tests, and levels 1 to 50 have been checked as beatable.

## Open questions (my default in bold)

1. **Undo in challenges:** **undone moves still count toward the limit** / undo is free.
2. **Full-solve time limits (levels 41 to 50):** **15 minutes down to 3 minutes** / no time limit, just solve it, with times tracked.
3. **Hub emoji:** **🧊** / 🎲 / 🧩.
