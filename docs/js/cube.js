/* TurnSmith cube model: a 3×3 cube as 54 coloured stickers, with every move built from 3D geometry.
 *
 * Stickers are numbered face by face in the order U R F D L B, nine per face, read row by row the
 * way the face is usually drawn on a flat net (the same order the Fast solver uses):
 *   U seen from above with B at the top, D seen from below with F at the top,
 *   R F L B seen from the side with U at the top.
 * Colours are numbers 0 to 5, the colour of each face's centre on a solved cube:
 *   0 white (U), 1 red (R), 2 green (F), 3 yellow (D), 4 orange (L), 5 blue (B), 6 = not set yet.
 *
 * Coordinates: x to the right, y up, z towards you (out of the front face). Every cubie sits at
 * x, y, z in {-1, 0, 1}.
 *
 * Plain ES module with no DOM use, so the test scripts can load it in Node.
 */

export const FACES = 'URFDLB';
export const COLOR_NAMES = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
export const UNSET = 6;

const NORMAL = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
const RIGHT = { U: [1, 0, 0], R: [0, 0, -1], F: [1, 0, 0], D: [1, 0, 0], L: [0, 0, 1], B: [-1, 0, 0] };
const DOWN = { U: [0, 0, 1], R: [0, -1, 0], F: [0, -1, 0], D: [0, 0, -1], L: [0, -1, 0], B: [0, -1, 0] };

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const key3 = (v) => v.join(',');

// STICKERS[i] = { face, pos: cubie position, normal }
export const STICKERS = [];
for (const f of FACES) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const pos = add(add(NORMAL[f], mul(RIGHT[f], c - 1)), mul(DOWN[f], r - 1));
      STICKERS.push({ face: f, pos, normal: NORMAL[f].slice() });
    }
  }
}
const stickerAt = new Map(STICKERS.map((s, i) => [key3(s.pos) + '|' + key3(s.normal), i]));

// Rotate an integer vector a quarter turn about a unit axis: +1 = anticlockwise seen from the axis tip.
function quarter(v, axis, sign) {
  return add(mul(cross(axis, v), sign), mul(axis, dot(axis, v)));
}

const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
// Each basic move: axis, which layers (coordinate along the axis) and turn sign for a clockwise turn.
// "Clockwise" is as seen looking at that face; slices follow L (M), D (E) and F (S); x y z turn the
// whole cube like R, U and F.
export const BASE_MOVES = {
  U: { axis: 'y', layers: [1], sign: -1 },
  D: { axis: 'y', layers: [-1], sign: 1 },
  E: { axis: 'y', layers: [0], sign: 1 },
  R: { axis: 'x', layers: [1], sign: -1 },
  L: { axis: 'x', layers: [-1], sign: 1 },
  M: { axis: 'x', layers: [0], sign: 1 },
  F: { axis: 'z', layers: [1], sign: -1 },
  B: { axis: 'z', layers: [-1], sign: 1 },
  S: { axis: 'z', layers: [0], sign: -1 },
  x: { axis: 'x', layers: [-1, 0, 1], sign: -1 },
  y: { axis: 'y', layers: [-1, 0, 1], sign: -1 },
  z: { axis: 'z', layers: [-1, 0, 1], sign: -1 },
};

// PERM[m][i] = where the sticker at i goes after one clockwise quarter turn of m.
const PERM = {};
for (const [m, d] of Object.entries(BASE_MOVES)) {
  const a = AXES[d.axis];
  PERM[m] = STICKERS.map((s, i) => {
    if (!d.layers.includes(dot(s.pos, a))) return i;
    const p = quarter(s.pos, a, d.sign), n = quarter(s.normal, a, d.sign);
    return stickerAt.get(key3(p) + '|' + key3(n));
  });
}

// ---------- Move names ----------
// A move is a string like "R", "R'", "R2", "M", "y'". Parsed form: { base, turns } with turns 1, 2 or 3.
export function parseMove(m) {
  const base = m[0];
  if (!BASE_MOVES[base]) throw new Error('Unknown move ' + m);
  const t = m.slice(1);
  const turns = t === '' ? 1 : t === '2' || t === "2'" ? 2 : t === "'" || t === '’' || t === '′' ? 3 : NaN;
  if (!turns) throw new Error('Unknown move ' + m);
  return { base, turns };
}
export const moveName = (base, turns) => base + (turns === 1 ? '' : turns === 2 ? '2' : "'");
export function parseAlg(s) {
  return String(s || '').trim().split(/\s+/).filter(Boolean).map((m) => moveName(...Object.values(parseMove(m))));
}
export const invertMove = (m) => { const { base, turns } = parseMove(m); return moveName(base, (4 - turns) % 4 || 4); };
export const invertAlg = (moves) => moves.slice().reverse().map(invertMove);
export const isRotation = (m) => 'xyz'.includes(m[0]);
export const isSlice = (m) => 'MES'.includes(m[0]);
export const isFaceMove = (m) => FACES.includes(m[0]);

// The 18 face moves, in a fixed order (used by searches).
export const FACE_MOVES = [];
for (const f of FACES) for (const t of [1, 2, 3]) FACE_MOVES.push(moveName(f, t));

// Full sticker permutation of a move (with turns), cached.
const permCache = new Map();
export function movePerm(m) {
  let p = permCache.get(m);
  if (p) return p;
  const { base, turns } = parseMove(m);
  const one = PERM[base];
  p = Array.from({ length: 54 }, (_, i) => i);
  for (let t = 0; t < turns; t++) p = p.map((x) => one[x]);
  p = Int8Array.from(p);
  permCache.set(m, p);
  return p;
}

// ---------- States ----------
export function solved() {
  const s = new Uint8Array(54);
  for (let i = 0; i < 54; i++) s[i] = Math.floor(i / 9);
  return s;
}
export function applyMove(state, m) {
  const p = movePerm(m);
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[p[i]] = state[i];
  return out;
}
export function applyAlg(state, moves) {
  let s = state;
  for (const m of typeof moves === 'string' ? parseAlg(moves) : moves) s = applyMove(s, m);
  return s;
}
export const stateKey = (s) => String.fromCharCode.apply(null, s);
export const sameState = (a, b) => { for (let i = 0; i < 54; i++) if (a[i] !== b[i]) return false; return true; };

// Solved in any orientation: every face is one colour.
export function isSolved(s) {
  for (let f = 0; f < 6; f++) {
    const c = s[f * 9 + 4];
    for (let i = 0; i < 9; i++) if (s[f * 9 + i] !== c) return false;
  }
  return true;
}
export const centers = (s) => [4, 13, 22, 31, 40, 49].map((i) => s[i]);

// ---------- Whole-cube orientations ----------
// The 24 ways to hold the cube, each as the shortest list of x / y / z turns that reaches it.
export const ORIENTATIONS = (() => {
  const seen = new Map();
  const start = solved();
  const queue = [[start, []]];
  seen.set(stateKey(centers(start)), []);
  while (queue.length) {
    const [s, path] = queue.shift();
    for (const r of ['x', 'y', 'z', "x'", "y'", "z'", 'x2', 'y2', 'z2']) {
      const t = applyMove(s, r);
      const k = stateKey(centers(t));
      if (!seen.has(k)) { seen.set(k, path.concat(r)); queue.push([t, path.concat(r)]); }
    }
  }
  return [...seen.values()];
})();

// Turn the whole cube so the centres sit where `want` says: want = { U: colour, F: colour }.
// Returns { state, rotation: [moves] } or null if the centres are not a real cube's.
export function orient(s, want = { U: 0, F: 2 }) {
  for (const rot of ORIENTATIONS) {
    const t = applyAlg(s, rot);
    if (t[4] === want.U && t[22] === want.F) return { state: t, rotation: rot };
  }
  return null;
}
// Standard orientation: white up, green in front (what the Fast solver expects).
export const canonical = (s) => orient(s, { U: 0, F: 2 });

// A face move worked out on a turned copy of the cube, said in the frame of the cube as it is held:
// the face to turn is the one whose centre has the same colour.
export function moveInFrame(m, fromCenters, toCenters) {
  if (!isFaceMove(m)) return m;
  const colour = fromCenters[FACES.indexOf(m[0])];
  return FACES[toCenters.indexOf(colour)] + m.slice(1);
}

// ---------- Tidy move lists ----------
// Merge neighbouring turns of the same face (R R -> R2, R R' -> nothing). Rotations and slices stay.
export function simplify(moves) {
  const out = [];
  for (const m of moves) {
    const last = out[out.length - 1];
    if (last && last[0] === m[0]) {
      const t = (parseMove(last).turns + parseMove(m).turns) % 4;
      out.pop();
      if (t) out.push(moveName(m[0], t));
    } else out.push(m);
  }
  return out.length === moves.length ? out : simplify(out);
}
// Face-turn count: a half turn is one move, a middle-layer turn is two, whole-cube turns are free.
export const countMoves = (moves) => moves.reduce((n, m) => n + (isRotation(m) ? 0 : isSlice(m) ? 2 : 1), 0);

// ---------- Pieces ----------
// Edge and corner slots as lists of sticker indexes, grouped by cubie position.
const byPos = new Map();
STICKERS.forEach((s, i) => { const k = key3(s.pos); if (!byPos.has(k)) byPos.set(k, []); byPos.get(k).push(i); });
// Each slot starts at its U or D sticker (or, for the four middle edges, its F or B sticker); a corner's
// other two stickers follow clockwise, so twists can be counted round the corner.
const rank = (i) => ({ U: 0, D: 0, F: 1, B: 1, R: 2, L: 2 })[STICKERS[i].face];
function order(ids) {
  ids.sort((a, b) => rank(a) - rank(b));
  if (ids.length === 3) {
    const [n0, n1, n2] = ids.map((i) => STICKERS[i].normal);
    if (dot(cross(n0, n1), n2) < 0) [ids[1], ids[2]] = [ids[2], ids[1]];
  }
  return ids;
}
export const EDGE_SLOTS = [...byPos.values()].filter((g) => g.length === 2).map(order);
export const CORNER_SLOTS = [...byPos.values()].filter((g) => g.length === 3).map(order);
export const slotName = (ids) => ids.map((i) => STICKERS[i].face).join('');

// Find where the piece with these colours is. Returns { slot: index, stickers: [i, ...] in colour order } or null.
export function findPiece(s, colours) {
  const slots = colours.length === 2 ? EDGE_SLOTS : CORNER_SLOTS;
  for (let k = 0; k < slots.length; k++) {
    const ids = slots[k];
    const cols = ids.map((i) => s[i]);
    if (colours.every((c) => cols.includes(c))) return { slot: k, stickers: colours.map((c) => ids[cols.indexOf(c)]) };
  }
  return null;
}

// ---------- Is this a real cube? ----------
// Checks a colour layout typed in by the player. Returns { ok: true } or { ok: false, message }.
export function checkState(s) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 54; i++) counts[s[i]]++;
  if (counts[UNSET]) return { ok: false, message: `${counts[UNSET]} square${counts[UNSET] === 1 ? ' is' : 's are'} still empty.` };
  const wrong = counts.slice(0, 6).map((n, c) => [n, c]).filter(([n]) => n !== 9);
  if (wrong.length) {
    const parts = wrong.map(([n, c]) => `${n} ${COLOR_NAMES[c]}`);
    return { ok: false, message: `Each colour should appear 9 times, but there ${wrong.length === 1 && wrong[0][0] === 1 ? 'is' : 'are'} ${parts.join(', ')}.` };
  }
  const o = canonical(s);
  if (!o) return { ok: false, message: 'The centre squares are not in the places they are on a real cube.' };
  const t = o.state;
  const ref = solved();
  const name = (cols) => cols.map((c) => COLOR_NAMES[c]).join('-');
  // Corners: each must be a real corner, once, and the twists must add up.
  const cornerPieces = CORNER_SLOTS.map((ids) => ids.map((i) => ref[i]));
  const edgePieces = EDGE_SLOTS.map((ids) => ids.map((i) => ref[i]));
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  let twist = 0, flip = 0;
  const cPerm = [], ePerm = [];
  for (const ids of CORNER_SLOTS) {
    const cols = ids.map((i) => t[i]);
    const k = cornerPieces.findIndex((p) => sameSet(p, cols));
    if (k < 0) return { ok: false, message: `There is a ${name(cols)} corner, and a real cube has no such corner. Check those three squares.` };
    if (cPerm.includes(k)) return { ok: false, message: `The ${name(cornerPieces[k])} corner appears twice. Check the corners.` };
    cPerm.push(k);
    // Twist: where the U/D colour (white or yellow) sits, counted round the corner.
    twist += cols.findIndex((c) => c === 0 || c === 3);
  }
  for (const ids of EDGE_SLOTS) {
    const cols = ids.map((i) => t[i]);
    const k = edgePieces.findIndex((p) => sameSet(p, cols));
    if (k < 0) return { ok: false, message: `There is a ${name(cols)} edge, and a real cube has no such edge. Check those two squares.` };
    if (ePerm.includes(k)) return { ok: false, message: `The ${name(edgePieces[k])} edge appears twice. Check the edges.` };
    ePerm.push(k);
    flip += edgeFlip(ids, cols);
  }
  if (twist % 3) {
    const bad = CORNER_SLOTS.map((ids) => ids.map((i) => t[i])).find((cols) => cols.findIndex((c) => c === 0 || c === 3) !== 0);
    return { ok: false, message: `One corner looks twisted. Check the ${bad ? name(bad) : ''} corner: its colours may be entered the wrong way round.` };
  }
  if (flip % 2) return { ok: false, message: 'One edge looks flipped: its two colours are the wrong way round. Check the edges.' };
  if (parity(cPerm) !== parity(ePerm)) return { ok: false, message: 'Two pieces look swapped. Check that every piece is entered where it really is.' };
  return { ok: true };
}
// Edge flip in the usual sense: the slot's first sticker (on U/D, or F/B for a middle slot) should hold
// the piece's U/D colour, or its F/B colour if it has none.
function edgeFlip(ids, cols) {
  const ud = (c) => c === 0 || c === 3, fb = (c) => c === 2 || c === 5;
  const ref = cols.some(ud) ? cols.find(ud) : cols.find(fb);
  return cols[0] === ref ? 0 : 1;
}
function parity(p) {
  let n = 0;
  const seen = new Array(p.length).fill(false);
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue;
    let j = i, len = 0;
    while (!seen[j]) { seen[j] = true; j = p[j]; len++; }
    n += len - 1;
  }
  return n % 2;
}

// ---------- For the Fast solver ----------
// Facelet string ("UUUUUUUUURRR...") of a cube held white up, green in front.
export function faceletString(s) {
  const c = centers(s);
  let out = '';
  for (let i = 0; i < 54; i++) out += FACES[c.indexOf(s[i])];
  return out;
}

// ---------- Random scrambles ----------
// A random list of face turns: never the same face twice in a row, and never three turns of one axis
// in a row (so no move undoes or repeats the one before).
export function randomScramble(len, rand = Math.random, faces = FACES, halfTurns = true) {
  const axisOf = (f) => 'UD'.includes(f) ? 0 : 'RL'.includes(f) ? 1 : 2;
  const out = [];
  while (out.length < len) {
    const f = faces[Math.floor(rand() * faces.length)];
    const n = out.length;
    if (n && out[n - 1][0] === f) continue;
    if (n >= 2 && axisOf(out[n - 1][0]) === axisOf(f) && axisOf(out[n - 2][0]) === axisOf(f)) continue;
    // Opposite faces commute: keep them in one fixed order so "U D" and "D U" are not both made.
    if (n && axisOf(out[n - 1][0]) === axisOf(f) && FACES.indexOf(out[n - 1][0]) > FACES.indexOf(f)) continue;
    const turns = halfTurns ? 1 + Math.floor(rand() * 3) : rand() < 0.5 ? 1 : 3;
    out.push(moveName(f, turns));
  }
  return out;
}

// Seeded random numbers (mulberry32), the same as NumberCrunch.
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
