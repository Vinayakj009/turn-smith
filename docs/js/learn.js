/* The Learn solution: the beginner layer-by-layer method in 7 steps, each with a goal and an
 * explanation, so a beginner can follow it on a real cube.
 *
 * The method holds the cube white face DOWN (green in front), builds the white layer, then the
 * middle layer, then solves the yellow face on top. Each step is a small search over a handful of
 * beginner moves ("algorithms") plus turns of the top layer, so every step only uses moves a
 * beginner learns, and checks it keeps the steps before it solved.
 */
import {
  applyMove, applyAlg, parseAlg, invertAlg, simplify, orient, centers, moveInFrame, stateKey,
  EDGE_SLOTS, CORNER_SLOTS, FACE_MOVES, findPiece, STICKERS, solved, isSolved,
} from './cube.js';

const WHITE = 0, YELLOW = 3;

export const STEPS = [
  { key: 'cross', name: 'White cross', goal: 'Make a white cross on the bottom, with each edge matching the centre beside it.',
    how: 'Bring each white edge down one at a time, so its other colour lines up with the centre on its side. The moves may lift a placed edge for a moment, but they always put it back.' },
  { key: 'corners', name: 'White corners', goal: 'Finish the white layer by putting the four white corners in.',
    how: 'Turn the top until a white corner sits above the spot it belongs in, then repeat R U R′ U′ (seen from that corner’s side) until it drops in the right way round.' },
  { key: 'middle', name: 'Middle layer', goal: 'Put the four middle-layer edges in, so the bottom two layers are solved.',
    how: 'Find a top edge with no yellow. Turn the top so its front colour matches the centre below it, then send it left or right with the matching move pattern.' },
  { key: 'ycross', name: 'Yellow cross', goal: 'Make a yellow cross on top (the corners don’t matter yet).',
    how: 'Use F R U R′ U′ F′. Start from a dot, an L shape (held at the back left) or a line (held left to right), and repeat until you see a cross.' },
  { key: 'yedges', name: 'Yellow edges', goal: 'Turn the yellow edges so each matches the centre on its side.',
    how: 'Turn the top until two edges match, hold them at the back and right, then do R U R′ U R U2 R′. Repeat if needed, then turn the top to line them up.' },
  { key: 'ycorners', name: 'Place yellow corners', goal: 'Move each yellow corner to its own spot (twisted is fine for now).',
    how: 'Find a corner already in its spot and hold it at the front right, then do U R U′ L′ U R′ U′ L until all four are in place.' },
  { key: 'twist', name: 'Twist yellow corners', goal: 'Twist the yellow corners so the whole cube is solved.',
    how: 'Hold the cube with a corner to fix at the front right of the top. Repeat R′ D′ R D until its yellow faces up (the cube looks broken for a moment, that’s fine). Turn only the top to bring the next corner there, and repeat. Finish by turning the top.' },
];

// ---------- Rewriting a move pattern as seen from another side ----------
// y-turn the names: what "R" means when the cube's right face is in front, and so on.
const SIDES = ['F', 'R', 'B', 'L'];
function fromSide(alg, k) {
  return parseAlg(alg).map((m) => {
    const i = SIDES.indexOf(m[0]);
    return i < 0 ? m : SIDES[(i + k) % 4] + m.slice(1);
  });
}

// ---------- What "done" means for each step (cube held white down) ----------
const C = (s) => centers(s); // U R F D L B centre colours
const pieceSolved = (s, slot) => slot.every((i) => s[i] === s[faceCentre(i)]);
const faceCentre = (i) => Math.floor(i / 9) * 9 + 4;
const hasFace = (slot, f) => slot.some((i) => STICKERS[i].face === f);
const D_EDGES = EDGE_SLOTS.filter((sl) => hasFace(sl, 'D'));
const D_CORNERS = CORNER_SLOTS.filter((sl) => hasFace(sl, 'D'));
const MID_EDGES = EDGE_SLOTS.filter((sl) => !hasFace(sl, 'U') && !hasFace(sl, 'D'));
const U_EDGES = EDGE_SLOTS.filter((sl) => hasFace(sl, 'U'));
const U_CORNERS = CORNER_SLOTS.filter((sl) => hasFace(sl, 'U'));

const done = {
  cross: (s) => D_EDGES.every((sl) => pieceSolved(s, sl)),
  corners: (s) => done.cross(s) && D_CORNERS.every((sl) => pieceSolved(s, sl)),
  middle: (s) => done.corners(s) && MID_EDGES.every((sl) => pieceSolved(s, sl)),
  ycross: (s) => done.middle(s) && U_EDGES.every((sl) => s[sl[0]] === s[4]),
  yedges: (s) => done.middle(s) && U_EDGES.every((sl) => pieceSolved(s, sl)),
  // Each top corner holds the three colours of the centres around it.
  ycorners: (s) => done.yedges(s) && U_CORNERS.every((sl) => {
    const want = sl.map(faceCentre).map((i) => s[i]);
    return sl.every((i) => want.includes(s[i]));
  }),
  twist: (s) => isSolved(s) && s[4] === YELLOW,
};
export const stepDone = (key, s) => done[key](s);

// ---------- Small searches ----------
// Breadth-first over "tokens" (each a short list of moves). Returns the moves of the fewest-token
// way to reach goal, or null.
function bfs(start, tokens, goal, maxDepth) {
  if (goal(start)) return [];
  const seen = new Set([stateKey(start)]);
  let level = [[start, []]];
  for (let d = 1; d <= maxDepth; d++) {
    const next = [];
    for (const [s, path] of level) {
      for (let t = 0; t < tokens.length; t++) {
        if (path.length && tokens[t].group && tokens[t].group === tokens[path[path.length - 1]].group) continue;
        const u = applyAlg(s, tokens[t].moves);
        const k = stateKey(u);
        if (seen.has(k)) continue;
        seen.add(k);
        const p = path.concat(t);
        if (goal(u)) return p.flatMap((i) => tokens[i].moves);
        next.push([u, p]);
      }
    }
    level = next;
  }
  return null;
}
const tok = (alg, group) => ({ moves: parseAlg(alg), group });
const U_TURNS = [tok('U', 'U'), tok("U'", 'U'), tok('U2', 'U')];

// Iterative deepening over all 18 face turns, for the cross. Pieces are tracked as sticker numbers
// only, which is fast.
const DEST = {}; // DEST[m][i] = where sticker i goes
for (const m of FACE_MOVES) {
  const t = applyMove(Uint8Array.from({ length: 54 }, (_, i) => i), m);
  DEST[m] = new Int8Array(54);
  for (let i = 0; i < 54; i++) DEST[m][t[i]] = i;
}
// Moves needed to put one edge sticker pair home, ignoring everything else (24 cases each).
function edgeDistances(targetA) {
  const dist = new Map();
  const k = (a) => a;
  dist.set(k(targetA), 0);
  let frontier = [targetA];
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const a of frontier) for (const m of FACE_MOVES) {
      // Reverse search: the sticker that ends at `a` after m.
      const b = DEST[m].indexOf(a);
      if (!dist.has(b)) { dist.set(b, d); next.push(b); }
    }
    frontier = next;
  }
  return dist;
}
function solveCrossEdges(s) {
  // Track the white sticker of each white edge. "Home" is the D-face sticker of the slot whose side
  // centre matches the edge's other colour.
  const edges = [];
  for (const sl of D_EDGES) {
    const side = sl.find((i) => STICKERS[i].face !== 'D');
    const dSticker = sl.find((i) => STICKERS[i].face === 'D');
    const colour = s[faceCentre(side)];
    const p = findPiece(s, [WHITE, colour]);
    edges.push({ home: dSticker, homeSide: side, at: p.stickers[0], atSide: p.stickers[1], dist: edgeDistances(dSticker) });
  }
  // Solve the edges one at a time, nearest first, keeping earlier ones solved.
  const moves = [];
  const placed = [];
  const remaining = edges.slice();
  while (remaining.length) {
    remaining.sort((a, b) => a.dist.get(a.at) - b.dist.get(b.at));
    const e = remaining.shift();
    const group = placed.concat(e);
    const sol = idaEdges(group);
    for (const m of sol) for (const g of edges) { g.at = DEST[m][g.at]; g.atSide = DEST[m][g.atSide]; }
    moves.push(...sol);
    placed.push(e);
  }
  return moves;
}
function idaEdges(group) {
  const isHome = () => group.every((g) => g.at === g.home && g.atSide === g.homeSide);
  if (isHome()) return [];
  const h = (ats) => Math.max(...ats.map((a, i) => group[i].dist.get(a)));
  const path = [];
  const sideHome = (ats, sides) => ats.every((a, i) => a === group[i].home && sides[i] === group[i].homeSide);
  function dfs(ats, sides, g, bound, last) {
    const f = g + h(ats);
    if (f > bound) return false;
    if (sideHome(ats, sides)) return true;
    for (const m of FACE_MOVES) {
      if (last && m[0] === last[0]) continue;
      // Opposite faces commute: only try them in one order.
      if (last && opposite(last[0]) === m[0] && 'URF'.includes(m[0])) continue;
      path.push(m);
      if (dfs(ats.map((a) => DEST[m][a]), sides.map((a) => DEST[m][a]), g + 1, bound, m)) return true;
      path.pop();
    }
    return false;
  }
  const ats = group.map((g) => g.at), sides = group.map((g) => g.atSide);
  for (let bound = h(ats); bound <= 12; bound++) if (dfs(ats, sides, 0, bound, null)) return path.slice();
  throw new Error('cross search failed');
}
const opposite = (f) => ({ U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' })[f];

// ---------- Steps ----------
// Corner slots on D, with the U-layer spot above each and the "R U R' U'" pattern seen from it.
const CORNER_JOBS = [0, 1, 2, 3].map((k) => {
  const front = SIDES[k], right = SIDES[(k + 1) % 4];
  return {
    // D-layer slot touching this front face and the face to its right.
    slot: D_CORNERS.find((sl) => hasFace(sl, front) && hasFace(sl, right)),
    above: U_CORNERS.find((sl) => hasFace(sl, front) && hasFace(sl, right)),
    trigger: fromSide("R U R' U'", k),
    left: fromSide("F' U' F U", k),
  };
});
const sameSlot = (a, b) => a.length === b.length && a.every((i) => b.includes(i));

// Corner plans: lift a corner out of a wrong bottom slot, or turn the top (0 to 3 ways) and repeat a
// trigger 1 to 5 times. The cheapest plan that finishes one more corner (keeping the others) wins.
function solveCorners(s) {
  const moves = [];
  const placed = [];
  let jobs = CORNER_JOBS.slice();
  const keep = (t) => done.cross(t) && placed.every((j) => pieceSolved(t, j.slot));
  for (let guard = 0; guard < 12; guard++) {
    for (const j of jobs) if (pieceSolved(s, j.slot)) placed.push(j); // already in by luck
    jobs = jobs.filter((j) => !placed.includes(j));
    if (!jobs.length) break;
    let best = null;
    for (const job of jobs) {
      const want = job.slot.map(faceCentre).map((i) => s[i]);
      const where = CORNER_SLOTS[findPiece(s, want).slot];
      if (hasFace(where, 'D') && !sameSlot(where, job.slot)) continue; // needs lifting first
      for (const setup of [[], ['U'], ["U'"], ['U2']]) {
        for (const trig of [job.trigger, job.left]) {
          let seq = setup.slice();
          for (let n = 1; n <= 5; n++) {
            seq = seq.concat(trig);
            const t = applyAlg(s, seq);
            if (pieceSolved(t, job.slot) && keep(t)) {
              const cost = simplify(seq).length;
              if (!best || cost < best.cost) best = { cost, seq, job };
              break;
            }
          }
        }
      }
    }
    if (!best) {
      // Every unsolved corner is stuck in a wrong bottom slot: lift one out.
      const job = jobs[0];
      const want = job.slot.map(faceCentre).map((i) => s[i]);
      const where = CORNER_SLOTS[findPiece(s, want).slot];
      if (!hasFace(where, 'D')) throw new Error('corner step stuck');
      const seq = CORNER_JOBS.find((j) => sameSlot(j.slot, where)).trigger;
      s = applyAlg(s, seq); moves.push(...seq);
      continue;
    }
    s = applyAlg(s, best.seq); moves.push(...best.seq);
    placed.push(best.job);
    jobs = jobs.filter((j) => j !== best.job);
  }
  if (!done.corners(s)) throw new Error('corner step failed');
  return moves;
}

const MIDDLE_TOKENS = U_TURNS.concat([0, 1, 2, 3].flatMap((k) => [
  tok(fromSide("U R U' R' U' F' U F", k).join(' ')),
  tok(fromSide("U' L' U L U F U' F'", k).join(' ')),
]));
// One middle edge at a time; of the edges left, the one that takes the fewest moves goes first.
function solveMiddle(s) {
  const moves = [];
  const placed = [];
  let left = MID_EDGES.slice();
  while (left.length) {
    let best = null;
    for (const sl of left) {
      const keep = placed.concat([sl]);
      const sol = bfs(s, MIDDLE_TOKENS, (t) => done.corners(t) && keep.every((x) => pieceSolved(t, x)), 3);
      if (sol && (!best || simplify(sol).length < best.cost)) best = { cost: simplify(sol).length, sol, sl };
    }
    if (!best) throw new Error('middle step failed');
    s = applyAlg(s, best.sol); moves.push(...best.sol);
    placed.push(best.sl);
    left = left.filter((x) => x !== best.sl);
  }
  return moves;
}

const YCROSS_TOKENS = U_TURNS.concat([tok("F R U R' U' F'")]);
const YEDGES_TOKENS = U_TURNS.concat([tok("R U R' U R U2 R'")]);
const YCORNER_TOKENS = [0, 1, 2, 3].map((k) => tok(fromSide("U R U' L' U R' U' L", k).join(' ')));

function solveTwist(s) {
  // Fix each corner at the front-right of the top with R' D' R D, turning only the top in between.
  const moves = [];
  const run = (alg) => { for (const m of parseAlg(alg)) { s = applyMove(s, m); moves.push(m); } };
  const ufr = U_CORNERS.find((sl) => hasFace(sl, 'F') && hasFace(sl, 'R'));
  const yellowUp = () => s[ufr[0]] === s[4];
  for (let k = 0; k < 4; k++) {
    for (let g = 0; g < 3 && !yellowUp(); g++) run("R' D' R D R' D' R D");
    run('U');
  }
  // Line up the top layer.
  for (let g = 0; g < 3 && !done.twist(s); g++) run('U');
  return moves;
}

// ---------- The whole solution ----------
// Returns { rotation: [moves to hold white down, green front], steps: [{ ...STEPS[i], moves }] }.
// Moves are said in the frame of the cube as it is held at the start (after the rotation).
export function solveLearn(state) {
  const o = orient(state, { U: YELLOW, F: 2 });
  if (!o) throw new Error('not a cube');
  let s = o.state;
  const out = [];
  const step = (i, fn) => {
    const before = s;
    const raw = fn(s);
    const mv = simplify(raw);
    s = applyAlg(before, mv);
    if (!done[STEPS[i].key](s)) throw new Error('step ' + STEPS[i].key + ' failed');
    out.push(Object.assign({}, STEPS[i], { moves: mv }));
  };
  step(0, solveCrossEdges);
  step(1, solveCorners);
  step(2, solveMiddle);
  step(3, (t) => bfs(t, YCROSS_TOKENS, done.ycross, 6));
  step(4, (t) => bfs(t, YEDGES_TOKENS, done.yedges, 7));
  step(5, (t) => bfs(t, YCORNER_TOKENS, done.ycorners, 3));
  step(6, solveTwist);
  return { rotation: simplifyRotation(o.rotation), steps: out };
}
function simplifyRotation(r) { return r.slice(); }

// All moves of a Learn solution in one list (rotation first).
export const learnMoves = (sol) => sol.rotation.concat(...sol.steps.map((st) => st.moves));

// Which step (0 to 6) a cube held any way still needs, or 7 if solved.
export function currentStep(state) {
  const o = orient(state, { U: YELLOW, F: 2 });
  if (!o) return 0;
  for (let i = 0; i < STEPS.length; i++) if (!done[STEPS[i].key](o.state)) return i;
  return STEPS.length;
}
// Is step i (and every step before it) done, however the cube is held?
export function stepReached(state, i) {
  const o = orient(state, { U: YELLOW, F: 2 });
  return !!o && done[STEPS[i].key](o.state);
}
// The moves of a Learn solution, said for the cube as it is held now (for hints on a held cube).
export function learnFromHere(state) {
  const sol = solveLearn(state);
  return sol;
}
export { invertAlg, moveInFrame, solved };
