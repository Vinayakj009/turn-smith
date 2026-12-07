/* The Fast solution: a two-phase solver (about 20 moves), shown in its two parts.
 *
 * Phase 1 turns the cube into one that can be finished with only U, D and half turns of the
 * other faces (every piece "oriented", the middle-layer edges in the middle layer).
 * Phase 2 finishes it using only those moves.
 */
import { canonical, faceletString, parseAlg, centers, moveInFrame, invertAlg } from './cube.js';

let worker = null, readyFlag = false, nextId = 1;
const waiting = new Map();
const readyWaiters = [];

export function warmUp() {
  if (worker) return;
  worker = new Worker(new URL('./fast-worker.js', import.meta.url));
  worker.onmessage = (e) => {
    const d = e.data;
    if (d.ready) { readyFlag = true; readyWaiters.splice(0).forEach((f) => f()); return; }
    const w = waiting.get(d.id);
    if (!w) return;
    waiting.delete(d.id);
    if (d.error) w.reject(new Error(d.error)); else w.resolve(d.moves);
  };
  worker.onerror = (e) => {
    const err = new Error('The Fast solver could not start' + (e && e.message ? ': ' + e.message : ''));
    waiting.forEach((w) => w.reject(err)); waiting.clear();
  };
}
export const isReady = () => readyFlag;
export function whenReady() { warmUp(); return readyFlag ? Promise.resolve() : new Promise((r) => readyWaiters.push(r)); }

// Solve any cube (held any way). Resolves to { moves, phase1, phase2 } said in the held frame.
export async function solveFast(state) {
  warmUp();
  const o = canonical(state);
  if (!o) throw new Error('not a cube');
  const id = nextId++;
  const raw = await new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, facelets: faceletString(o.state) });
  });
  const from = centers(o.state), to = centers(state);
  const moves = parseAlg(raw).map((m) => moveInFrame(m, from, to));
  return splitPhases(moves);
}

// Phase 2 is the longest tail made only of U, D (any) and half turns of R, L, F, B, said in the frame
// where white is up. The held frame may differ, so compare by the axis that holds white and yellow.
export function splitPhases(moves, udFaces = null) {
  const isG1 = (m) => (udFaces ? udFaces.includes(m[0]) : 'UD'.includes(m[0])) || m.endsWith('2');
  let k = moves.length;
  while (k > 0 && isG1(moves[k - 1])) k--;
  return { moves, phase1: moves.slice(0, k), phase2: moves.slice(k) };
}

// Well-known short patterns, so someone studying the Fast solution can spot them.
const PATTERNS = [
  { alg: "R U R' U'", name: 'sexy move' }, { alg: "U R U' R'", name: 'reverse sexy move' },
  { alg: "R' F R F'", name: 'sledgehammer' }, { alg: "F R' F' R", name: 'reverse sledgehammer' },
  { alg: "R U R'", name: 'insert' }, { alg: "R U' R'", name: 'insert' }, { alg: "R' U' R", name: 'insert' }, { alg: "R' U R", name: 'insert' },
];
// Every face swap of each pattern (so "L U L' U'" also counts).
const FACE_SETS = ['RUF', 'LUB', 'FUL', 'BUR', 'RDB', 'LDF', 'FDR', 'BDL', 'URB', 'DRF', 'ULF', 'DLB'];
const VARIANTS = [];
for (const p of PATTERNS) {
  for (const fs of FACE_SETS) {
    const map = { R: fs[0], U: fs[1], F: fs[2] };
    const moves = parseAlg(p.alg).map((m) => (map[m[0]] || m[0]) + m.slice(1));
    VARIANTS.push({ moves, name: p.name });
  }
}
VARIANTS.sort((a, b) => b.moves.length - a.moves.length);
// Split a move list into groups: known patterns get a name, other moves stand alone.
export function groupMoves(moves) {
  const out = [];
  for (let i = 0; i < moves.length;) {
    const v = VARIANTS.find((x) => x.moves.every((m, j) => moves[i + j] === m));
    if (v) { out.push({ moves: v.moves.slice(), name: v.name }); i += v.moves.length; }
    else { out.push({ moves: [moves[i]] }); i++; }
  }
  return out;
}
export { invertAlg };
