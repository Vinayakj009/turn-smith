/* Web Worker for the Fast solution: the two-phase solver from the open-source cubejs library
 * (MIT licence, vendor/cubejs/). Its tables take a few seconds to build, so that happens here,
 * once, without freezing the screen.
 *
 * Messages in:  { id, facelets }  (a cube held white up, green in front, as a 54-letter string)
 * Messages out: { ready: true } once the tables are built, then { id, moves } or { id, error }.
 */
/* global Cube */
importScripts('../vendor/cubejs/cube.js', '../vendor/cubejs/solve.js');
Cube.initSolver();
self.postMessage({ ready: true });
self.onmessage = (e) => {
  const { id, facelets } = e.data;
  try {
    const cube = Cube.fromString(facelets);
    const moves = cube.isSolved() ? '' : cube.solve(22);
    self.postMessage({ id, moves });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
