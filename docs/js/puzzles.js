/* Puzzles for a level: the same 10 every time for a given level and seed (fair and learnable).
 *
 * A puzzle: { kind: 'undo' | 'drill' | 'full', start: cube, scramble, answer, limit, time, step }
 *   undo:  the cube was twisted `scramble`; the shortest way back is exactly that long (checked).
 *   drill: a cube with the steps before `step` done (built by the Learn solver), goal: finish `step`.
 *   full:  a full 20-move scramble, any way to solve it, against the clock.
 */
import { solved, applyAlg, invertAlg, randomScramble, rng, countMoves } from './cube.js';
import { distance, MAX_EXACT } from './search.js';
import { solveLearn, STEPS } from './learn.js';
import { levelSpec, PUZZLES_PER_LEVEL } from './levels.js';

const pickHalf = (v, i) => (Number.isInteger(v) ? v : i % 2 ? Math.ceil(v) : Math.floor(v));

export function undoPuzzle(len, faces, half, rand) {
  for (let tries = 0; tries < 200; tries++) {
    const scramble = randomScramble(len, rand, faces, half);
    const start = applyAlg(solved(), scramble);
    // The shortest way back must be exactly as long as the twist (otherwise a "5-move" puzzle
    // could be a 3-move one). The exact search reaches MAX_EXACT (7) moves: a longer twist must
    // need more than that, which makes an 8-move twist exactly 8 and a longer one at least 8.
    const ok = len <= MAX_EXACT ? distance(start, len) === len : distance(start, MAX_EXACT) === Infinity;
    if (ok) return { kind: 'undo', start, scramble, answer: invertAlg(scramble), optimal: len, exact: len <= MAX_EXACT + 1 };
  }
  throw new Error('could not make an undo puzzle');
}

export function drillPuzzle(step, rand) {
  for (let tries = 0; tries < 50; tries++) {
    const scramble = randomScramble(25, rand);
    const scrambled = applyAlg(solved(), scramble);
    const sol = solveLearn(scrambled);
    const before = sol.rotation.concat(...sol.steps.slice(0, step - 1).map((s) => s.moves));
    const answer = sol.steps[step - 1].moves;
    if (countMoves(answer) < 4) continue; // already (nearly) done by luck: make another
    return { kind: 'drill', start: applyAlg(scrambled, before), scramble, answer, step, stepKey: STEPS[step - 1].key, optimal: countMoves(answer) };
  }
  throw new Error('could not make a drill');
}

export function fullPuzzle(rand) {
  const scramble = randomScramble(20, rand);
  return { kind: 'full', start: applyAlg(solved(), scramble), scramble, answer: null };
}

export function levelPuzzles(level, seed = 0) {
  const s = levelSpec(level);
  const rand = rng((level * 7919 + seed * 104729 + 12345) >>> 0);
  const out = [];
  for (let i = 0; i < PUZZLES_PER_LEVEL; i++) {
    let p;
    const drill = s.type === 'drill' || (s.type === 'mix' && i % 2 === 1);
    if (s.type === 'full') p = fullPuzzle(rand);
    else if (drill) p = drillPuzzle(s.step, rand);
    else p = undoPuzzle(pickHalf(s.len, i), s.faces, s.half, rand);
    if (p.kind === 'undo') p.limit = p.optimal + pickHalf(s.spare, i);
    else if (p.kind === 'drill') p.limit = p.optimal + (s.type === 'mix' ? s.drillSpare : s.spare);
    else p.limit = Infinity;
    p.time = drill && s.type === 'mix' ? s.time * 2 : s.time; // drills take more moves than undo puzzles
    p.index = i;
    out.push(p);
  }
  return out;
}

// Three 1-move practice puzzles for the first-run setup.
export function practicePuzzles() {
  return ["R'", 'U', "F'"].map((m) => ({ kind: 'undo', start: applyAlg(solved(), [m]), scramble: [m], answer: invertAlg([m]), optimal: 1, limit: 4, time: 0, practice: true }));
}
