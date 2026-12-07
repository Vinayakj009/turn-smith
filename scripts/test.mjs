// Checks the cube model, both solvers and every level's puzzles. Run before publishing:
//   node scripts/test.mjs          (about a minute)
//   node scripts/test.mjs quick    (fewer random cubes)
import { createRequire } from 'node:module';
import * as C from '../docs/js/cube.js';
import { shortest, distance } from '../docs/js/search.js';
import { solveLearn, learnMoves, stepReached } from '../docs/js/learn.js';
import { splitPhases } from '../docs/js/fast.js';
import { levelSpec, MAX_LEVEL } from '../docs/js/levels.js';
import { levelPuzzles } from '../docs/js/puzzles.js';

const quick = process.argv[2] === 'quick';
let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg); } };
const section = (name) => console.log('\n' + name);

section('Cube model');
const require = createRequire(import.meta.url);
const Cube = require('../docs/vendor/cubejs/cube.js');
require('../docs/vendor/cubejs/solve.js');
for (const m of [...C.FACE_MOVES, 'M', 'E', 'S', 'x', 'y', 'z', "M'", 'E2', "S'", "x'", 'y2', "z'"]) {
  const s = C.applyMove(C.solved(), m);
  check(C.sameState(C.applyMove(s, C.invertMove(m)), C.solved()), `${m} then its inverse is not solved`);
  check(C.isSolved(C.applyAlg(C.solved(), [m, m, m, m])), `${m} four times is not solved`);
}
// Known results: the facelet strings must match the cubejs library move for move.
for (let i = 0; i < 200; i++) {
  const sc = C.randomScramble(25);
  check(C.faceletString(C.applyAlg(C.solved(), sc)) === new Cube().move(sc.join(' ')).asString(), 'facelets differ from cubejs for ' + sc.join(' '));
}
check(C.isSolved(C.applyAlg(C.solved(), "R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'")), 'sexy move x6 is not solved');
check(C.isSolved(C.applyAlg(C.solved(), 'x y z M2 M2 E E E E S2 S2')), 'rotations and full slice cycles should leave a solved-looking cube');
check(C.checkState(C.applyAlg(C.solved(), C.randomScramble(30))).ok, 'a scrambled cube fails the real-cube check');
{ const s = C.solved(); const [a, b] = C.EDGE_SLOTS[3]; [s[a], s[b]] = [s[b], s[a]]; check(!C.checkState(s).ok, 'a flipped edge passes the check'); }
{ const s = C.solved(); const [a, b, c] = C.CORNER_SLOTS[2]; [s[a], s[b], s[c]] = [s[b], s[c], s[a]]; check(!C.checkState(s).ok, 'a twisted corner passes the check'); }
console.log('ok');

section('Shortest solutions (up to 7 moves)');
for (let k = 1; k <= 7; k++) for (let i = 0; i < (quick ? 20 : 60); i++) {
  const st = C.applyAlg(C.solved(), C.randomScramble(k));
  const sol = shortest(st);
  check(sol && sol.length <= k && C.isSolved(C.applyAlg(st, sol)), `shortest() failed at depth ${k}`);
}
console.log('ok');

section('Learn solver');
{
  const N = quick ? 300 : 3000;
  let total = 0, max = 0;
  for (let i = 0; i < N; i++) {
    const st = C.applyAlg(C.solved(), C.randomScramble(25).concat(i % 4 ? [] : ['x', "y'"]));
    const mv = learnMoves(solveLearn(st));
    check(C.isSolved(C.applyAlg(st, mv)), 'Learn solution does not solve');
    const n = C.countMoves(mv); total += n; max = Math.max(max, n);
  }
  console.log(`${N} cubes, average ${(total / N).toFixed(1)} moves, longest ${max}`);
  check(total / N < 150, 'Learn average should be under about 150 moves');
}

section('Fast solver (cubejs two-phase)');
{
  Cube.initSolver();
  const N = quick ? 100 : 1000;
  let total = 0, max = 0;
  for (let i = 0; i < N; i++) {
    const st = C.applyAlg(C.solved(), C.randomScramble(30));
    const mv = C.parseAlg(Cube.fromString(C.faceletString(C.canonical(st).state)).solve(22));
    check(C.isSolved(C.applyAlg(st, mv)), 'Fast solution does not solve');
    const sp = splitPhases(mv);
    check(sp.phase1.length + sp.phase2.length === mv.length, 'phase split lost moves');
    total += mv.length; max = Math.max(max, mv.length);
  }
  console.log(`${N} cubes, average ${(total / N).toFixed(1)} moves, longest ${max}`);
  check(max <= 22, 'Fast should stay near 20 moves');
}

section('Levels 1 to 10');
for (let n = 1; n <= MAX_LEVEL; n++) {
  const spec = levelSpec(n);
  for (const seed of quick ? [0] : [0, 1, 2]) {
    for (const p of levelPuzzles(n, seed)) {
      if (p.kind === 'undo') {
        // Exact up to 7 moves; longer twists must at least need more than 7.
        if (p.optimal <= 7) check(distance(p.start, 7) === p.optimal, `level ${n}: undo puzzle's shortest solution is not ${p.optimal}`);
        else check(distance(p.start, 7) === Infinity, `level ${n}: a ${p.optimal}-move puzzle can be solved in 7 or fewer`);
        check(p.optimal === n + 2, `level ${n}: puzzle should need ${n + 2} moves`);
        check(p.limit >= p.optimal, `level ${n}: move limit below the shortest solution`);
        check(C.isSolved(C.applyAlg(p.start, p.answer)), `level ${n}: undo answer does not solve`);
      } else if (p.kind === 'drill') {
        check(p.step === 1 || stepReached(p.start, p.step - 2), `level ${n}: drill does not have the earlier steps done`);
        check(!stepReached(p.start, p.step - 1), `level ${n}: drill step already done`);
        check(stepReached(C.applyAlg(p.start, p.answer), p.step - 1), `level ${n}: drill answer does not finish the step`);
        check(C.countMoves(p.answer) <= p.limit, `level ${n}: drill limit below the Learn answer`);
      } else {
        check(spec.time >= 180, `level ${n}: full solve time limit too short`);
      }
    }
  }
}
console.log('ok');

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
