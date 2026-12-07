/* Exact shortest solutions for cubes up to 7 face turns from solved (meet in the middle).
 *
 * A table holds every cube within 4 turns of solved (about 47,000) and the first turn of a shortest
 * way home. A cube up to 7 turns away is found by trying every 0 to 3 turns from it and looking up
 * the table. Used to check puzzles ("this 5-move puzzle really needs 5 moves") and for hints.
 */
import { FACE_MOVES, solved, applyMove, stateKey, invertMove, canonical, moveInFrame, centers } from './cube.js';

const TABLE_DEPTH = 4, FORWARD_DEPTH = 3;
export const MAX_EXACT = TABLE_DEPTH + FORWARD_DEPTH;
let table = null; // key -> [depth, index of the move towards solved, or -1]

function build() {
  table = new Map();
  let frontier = [solved()];
  table.set(stateKey(frontier[0]), [0, -1]);
  for (let d = 1; d <= TABLE_DEPTH; d++) {
    const next = [];
    for (const s of frontier) {
      for (let i = 0; i < FACE_MOVES.length; i++) {
        const t = applyMove(s, FACE_MOVES[i]);
        const k = stateKey(t);
        if (table.has(k)) continue;
        // From t, the inverse of the move just made goes one step closer to solved.
        table.set(k, [d, FACE_MOVES.indexOf(invertMove(FACE_MOVES[i]))]);
        next.push(t);
      }
    }
    frontier = next;
  }
}
export function ready() { if (!table) build(); }

// Shortest solution (list of face moves) of a cube held white up, green in front, if it is at most
// `maxLen` (<= 7) turns from solved; otherwise null.
function solveCanonical(s, maxLen = MAX_EXACT) {
  ready();
  const home = (t) => {
    const out = [];
    let k = stateKey(t), e = table.get(k);
    while (e && e[0] > 0) {
      const m = FACE_MOVES[e[1]];
      out.push(m);
      t = applyMove(t, m);
      e = table.get(stateKey(t));
    }
    return out;
  };
  const hit = table.get(stateKey(s));
  if (hit) return hit[0] <= maxLen ? home(s) : null;
  let best = null;
  let level = [[s, []]];
  for (let j = 1; j <= FORWARD_DEPTH && j <= maxLen; j++) {
    const next = [];
    for (const [t, path] of level) {
      const last = path[path.length - 1];
      for (const m of FACE_MOVES) {
        if (last && last[0] === m[0]) continue;
        const u = applyMove(t, m);
        const e = table.get(stateKey(u));
        if (e && j + e[0] <= maxLen && (!best || j + e[0] < best.length)) best = path.concat(m, home(u));
        if (j < FORWARD_DEPTH) next.push([u, path.concat(m)]);
      }
    }
    if (best && best.length <= j + 1) break; // nothing shorter can turn up at the next level
    level = next;
  }
  return best;
}

// Shortest solution of any cube (held any way, slices allowed), said in the frame it is held in.
export function shortest(s, maxLen = MAX_EXACT) {
  const o = canonical(s);
  if (!o) return null;
  const sol = solveCanonical(o.state, maxLen);
  if (!sol) return null;
  const from = centers(o.state), to = centers(s);
  return sol.map((m) => moveInFrame(m, from, to));
}
// Number of face turns needed, or Infinity if more than maxLen.
export function distance(s, maxLen = MAX_EXACT) {
  const sol = shortest(s, maxLen);
  return sol ? sol.length : Infinity;
}
