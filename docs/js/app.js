/* TurnSmith app: screens, input, feedback, saving. The cube rules live in cube.js, the solvers in
 * search.js, learn.js and fast.js, the levels in levels.js and puzzles.js, the 3D view in view3d.js.
 * Plain JavaScript modules, no build step, works offline. */
import * as Cube from './cube.js';
import { shortest } from './search.js';
import { solveLearn, stepReached, STEPS } from './learn.js';
import * as Fast from './fast.js';
import * as Levels from './levels.js';
import { levelPuzzles, practicePuzzles } from './puzzles.js';
import { CubeView, hasWebGL, COLOUR_CSS } from './view3d.js';

const { MAX_LEVEL, PUZZLES_PER_LEVEL, UNLOCK_SOLVED } = Levels;
const STORE = 'turnsmith.v1';            // every key this app saves starts with "turnsmith."
const RELOADS_KEY = 'turnsmith.update-reloads';
const HISTORY_DAYS = 60;
const POPUP_GUARD_MS = 500;
const BIG_LEVELS = [5, 10];
// "Solve my cube" is built but not shipped yet: true shows its button on the home screen.
const SOLVE_MY_CUBE = false;
const SPEEDS = { fast: 100, normal: 150, slow: 250 };
const CHEERS = ['Great job!', 'Super!', 'You got it!', 'Well done!', 'Amazing!', 'Nice!', 'Brilliant!', 'Solved!'];

const $ = (id) => document.getElementById(id);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayKey = () => dayKey(new Date());
const shortDate = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const playedFmt = (secs) => (secs <= 0 ? '0 min' : secs < 60 ? 'under 1 min' : Math.round(secs / 60) + ' min');
const clockFmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// Solve times: 12.34 or 1:02.34
function timeFmt(ms) {
  if (ms == null || !isFinite(ms)) return '–';
  const cs = Math.floor(ms / 10), s = Math.floor(cs / 100), m = Math.floor(s / 60);
  const rest = String(s % 60).padStart(m ? 2 : 1, '0') + '.' + String(cs % 100).padStart(2, '0');
  return m ? m + ':' + rest : rest;
}
const pretty = (m) => m.replace("'", '′');
const prettyAlg = (moves) => moves.map(pretty).join(' ');

// ---------- Saved state ----------
function defaults() {
  return {
    v: 1, unlocked: 1, startLevel: null, puzzleSeed: 0, streak: 0, bestStreak: 0, solvedCount: 0,
    undoMoves: 0, undoShortest: 0, undoCount: 0, solveTimes: [], realTimes: [], recent: [], dailySecs: {},
    settings: { sound: true, speed: 'normal', letters: false }, onboarded: false,
  };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.v === 1) {
      const out = Object.assign(defaults(), s, { settings: Object.assign(defaults().settings, s.settings) });
      // Saves from a version with more levels: keep progress inside the levels that exist now.
      out.unlocked = Math.max(1, Math.min(Levels.MAX_LEVEL, out.unlocked || 1));
      if (out.startLevel && out.startLevel >= out.unlocked) out.startLevel = null;
      return out;
    }
  } catch (e) { /* fall through */ }
  return defaults();
}
let S = load();
function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }
const startLevel = () => Math.min(S.unlocked, S.startLevel || S.unlocked);
function pruneHistory() {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - HISTORY_DAYS);
  const c = dayKey(cutoff);
  for (const k of Object.keys(S.dailySecs)) if (k < c) delete S.dailySecs[k];
}
function addRecent(r) {
  S.recent.unshift(Object.assign({ at: Date.now() }, r));
  S.recent.length = Math.min(S.recent.length, 20);
}
function addSolveTime(ms) {
  S.solveTimes.push(ms);
  if (S.solveTimes.length > 100) S.solveTimes.shift();
}
// Average of the last n, dropping the best and worst (competition style).
function avgOf(times, n) {
  if (times.length < n) return null;
  const t = times.slice(-n).sort((a, b) => a - b).slice(1, -1);
  return t.reduce((a, b) => a + b, 0) / t.length;
}
const best = (times) => (times.length ? Math.min(...times) : null);

// ---------- Screens and the phone's back button ----------
let navPushed = false;
function pushNav() { if (!navPushed) { history.pushState({ ts: 1 }, ''); navPushed = true; } }
let view = null;
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id !== 'home' && id !== 'nogl') pushNav();
  const slot = { play: 'playStage', follow: 'followStage', free: 'freeStage' }[id];
  if (view && slot) view.mount($(slot));
}
const isScreen = (id) => $(id).classList.contains('active');

// ---------- Sound (generated, no files) ----------
let actx = null;
function audio() {
  if (!S.settings.sound) return null;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  } catch (e) { return null; }
}
function tone(freq, start, dur, type = 'sine', vol = 0.16) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
function horn(freq, start, dur) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + start;
  const f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(2600, t + 0.08);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.05);
  g.gain.setValueAtTime(0.14, t + dur - 0.08); g.gain.linearRampToValueAtTime(0, t + dur);
  f.connect(g).connect(a.destination);
  [1, 1.005, 0.5].forEach((m) => {
    const o = a.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = freq * m;
    o.connect(f); o.start(t); o.stop(t + dur + 0.05);
  });
}
const sfx = {
  turn: () => tone(520 + Math.random() * 60, 0, 0.04, 'triangle', 0.05),
  right: () => { tone(880, 0, 0.09, 'triangle'); tone(1320, 0.05, 0.12, 'triangle'); },
  wrong: () => tone(180, 0, 0.25, 'square', 0.08),
  tick: () => tone(1000, 0, 0.04, 'sine', 0.06),
  level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.18, 'triangle')),
  horns: () => { horn(392, 0, 0.22); horn(392, 0.25, 0.22); horn(523, 0.5, 0.6); },
  hint: () => tone(740, 0, 0.12, 'sine', 0.08),
};

// ---------- Feedback ----------
function flash(el, cls) {
  el.classList.remove('flash-good', 'flash-bad'); void el.offsetWidth; el.classList.add(cls);
  clearTimeout(flash.t); flash.t = setTimeout(() => el.classList.remove(cls), 300);
}
function celebrate(big, where = 'burst') {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const b = $(where);
  b.innerHTML = '';
  const bits = big ? ['🎺', '🎉', '🔥', '⭐', '🏆'] : ['⭐', '🌟', '✨', '🎉', '💚'];
  const n = big ? 24 : 12;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    const ang = (Math.PI * 2 * i) / n;
    const dist = (big ? 130 : 90) + Math.random() * 60;
    s.textContent = pick(bits);
    s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    s.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
    s.style.setProperty('--rot', Math.random() * 360 - 180 + 'deg');
    b.appendChild(s);
  }
  clearTimeout(b._t);
  b._t = setTimeout(() => (b.innerHTML = ''), 1200);
}
function setMessage(text, cls, ms) {
  const m = $('message');
  m.textContent = text;
  m.className = 'message ' + (cls || '');
  clearTimeout(setMessage.t);
  if (text && ms !== 0) setMessage.t = setTimeout(() => { m.textContent = ''; }, ms || (cls === 'big' ? 2200 : 1400));
}
function shakeStage(id) {
  const st = $(id);
  st.classList.remove('shake'); void st.offsetWidth; st.classList.add('shake');
}

// ---------- Move words ----------
const FACE_WORDS = { U: 'top', D: 'bottom', R: 'right', L: 'left', F: 'front', B: 'back', M: 'middle (between left and right)', E: 'middle (between top and bottom)', S: 'middle (between front and back)' };
function moveWords(m) {
  const { base, turns } = Cube.parseMove(m);
  if (Cube.isRotation(m)) {
    const w = {
      x: ['Tip the whole cube so the front goes up', 'Turn the whole cube over (front to back, twice)', 'Tip the whole cube so the front goes down'],
      y: ['Turn the whole cube so the front goes to the left', 'Turn the whole cube half way round', 'Turn the whole cube so the front goes to the right'],
      z: ['Tilt the whole cube clockwise (as you look at it)', 'Turn the whole cube upside down (sideways, twice)', 'Tilt the whole cube anticlockwise'],
    }[base];
    return w[turns - 1];
  }
  const face = FACE_WORDS[base];
  const how = turns === 2 ? 'half a turn' : turns === 1 ? 'clockwise' : 'anticlockwise';
  const seen = 'MES'.includes(base) ? ` (the way ${{ M: 'L', E: 'D', S: 'F' }[base]} turns)` : ' (as you look at that face)';
  return `Turn the ${face} layer ${how}${turns === 2 ? '' : seen}`;
}

// =====================================================================
// Challenges
// =====================================================================
// G: the level being played.
let G = null;

function startLevel_(level, practice = false) {
  const puzzles = practice ? practicePuzzles() : levelPuzzles(level, S.puzzleSeed);
  const spec = Levels.levelSpec(level);
  G = {
    level, practice, spec, puzzles, idx: 0, results: [], hintsLeft: practice ? 9 : spec.hints, score: 0,
    bestStreak: 0, popupShown: false, newUnlock: 0, streakBefore: S.bestStreak,
  };
  $('play').classList.toggle('practice', practice);
  show('play');
  view.speed = SPEEDS[S.settings.speed];
  startPuzzle(false);
}

function startPuzzle(isRetry) {
  const p = G.puzzles[G.idx];
  Object.assign(G, {
    p, cube: Uint8Array.from(p.start), history: [], movesUsed: 0, lastQ: null, phase: 'play',
    timeLeft: p.time || 0, elapsed: 0, retry: !!isRetry, started: performance.now(),
  });
  if (!isRetry) G.retryUsed = false;
  view.clearMove();
  view.setState(p.start);
  if (G.spec.view === 'random' && !G.practice) view.randomView(Cube.rng(G.level * 100 + G.idx + S.puzzleSeed * 7));
  else view.resetView(false);
  view.enabled = true;
  $('failPanel').hidden = true;
  setMessage('');
  renderPlay();
}

function taskText() {
  const p = G.p;
  if (G.practice) return `Practice ${G.idx + 1} of 3: one twist to undo`;
  if (p.kind === 'undo') return p.exact === false
    ? `Undo the ${p.optimal}-move twist: no way back in fewer than 8 moves`
    : `Undo the twist: it takes ${p.optimal} move${p.optimal === 1 ? '' : 's'}`;
  if (p.kind === 'drill') {
    const st = STEPS[p.step - 1];
    return `Learn drill, step ${p.step} of 7: ${st.name}<small>${st.goal}</small>`;
  }
  return 'Solve the whole cube, any way you like';
}

function renderPlay() {
  const p = G.p;
  $('playTitle').textContent = G.practice ? 'Practice' : `Level ${G.level}`;
  $('playSub').textContent = G.practice ? `Puzzle ${G.idx + 1} of 3` : `Puzzle ${G.idx + 1} of ${PUZZLES_PER_LEVEL}` + (G.retry ? ' · second try' : '');
  $('taskText').innerHTML = taskText();
  const lim = isFinite(p.limit) ? p.limit : null;
  $('movesText').textContent = lim ? `${G.movesUsed} / ${lim}` : String(G.movesUsed);
  $('movesText').parentElement.classList.toggle('tight', lim && lim - G.movesUsed <= 1);
  $('streakNum').textContent = S.streak;
  $('streak').classList.toggle('hot', S.streak >= 2);
  $('scoreText').textContent = G.score.toLocaleString('en-GB');
  $('hintText').textContent = `Hint (${G.hintsLeft})`;
  $('hintBtn').disabled = !G.hintsLeft || G.phase !== 'play';
  $('undoBtn').disabled = !G.history.length || G.phase !== 'play';
  renderTimer();
}
function renderTimer() {
  const el = $('timerText');
  el.hidden = !G.p.time;
  if (G.p.time) {
    el.textContent = clockFmt(G.timeLeft);
    el.classList.toggle('low', G.timeLeft <= 15);
  }
}

// Face-turn counting: a half turn is one move, so two quarter turns of the same face in the same
// direction straight after each other count once. Middle layers count two, whole-cube turns none.
function countTurn(m) {
  if (Cube.isRotation(m)) return 0;
  if (Cube.isSlice(m)) { G.lastQ = null; return 2; }
  const { turns } = Cube.parseMove(m);
  if (turns === 2) { G.lastQ = null; return 1; }
  if (G.lastQ && G.lastQ.face === m[0] && G.lastQ.turns === turns && !G.lastQ.merged) { G.lastQ.merged = true; return 0; }
  G.lastQ = { face: m[0], turns, merged: false };
  return 1;
}

function goalReached() {
  const p = G.p;
  if (p.kind === 'drill') return stepReached(G.cube, p.step - 1);
  return Cube.isSolved(G.cube);
}

function playTurn(m) {
  if (!G || G.phase !== 'play' || askOpen() || popupOpen()) return;
  G.cube = Cube.applyMove(G.cube, m);
  G.history.push(m);
  G.movesUsed += countTurn(m);
  view.turn(m);
  view.clearMove();
  sfx.turn();
  if (goalReached()) win();
  else if (G.movesUsed >= G.p.limit) fail('moves');
  renderPlay();
}
function playUndo() {
  if (!G || G.phase !== 'play' || !G.history.length) return;
  const m = G.history.pop();
  const inv = Cube.invertMove(m);
  G.cube = Cube.applyMove(G.cube, inv);
  G.lastQ = null;
  view.turn(inv);
  view.clearMove();
  sfx.turn();
  if (goalReached()) win(); // undoing a slip can land on the goal
  renderPlay();
}

// The next move towards the goal, said for the cube as it is held now.
function nextHintMove() {
  const p = G.p;
  if (p.kind === 'undo') {
    const sol = shortest(G.cube, 7);
    if (sol && sol.length) return sol[0];
    // Long twists: if the cube is somewhere along the puzzle's own way back, give its next move.
    let t = p.start;
    for (const m of p.answer) {
      if (Cube.sameState(Cube.orient(t, { U: 0, F: 2 }).state, Cube.orient(G.cube, { U: 0, F: 2 }).state)) {
        const o = Cube.canonical(G.cube), ot = Cube.canonical(t);
        return Cube.moveInFrame(Cube.moveInFrame(m, Cube.centers(t), Cube.centers(ot.state)), Cube.centers(o.state), Cube.centers(G.cube));
      }
      t = Cube.applyMove(t, m);
    }
    return null;
  }
  // Drills: the first move of a Learn solution from here (in the held frame).
  const o = Cube.orient(G.cube, { U: 3, F: 2 });
  const sol = solveLearn(G.cube);
  const first = sol.steps.flatMap((s) => s.moves)[0];
  if (!first) return null;
  return Cube.moveInFrame(first, Cube.centers(o.state), Cube.centers(G.cube));
}
function playHint() {
  if (!G || G.phase !== 'play' || !G.hintsLeft) return;
  const m = nextHintMove();
  if (!m) {
    setMessage(G.history.length ? 'Too tangled for a hint: try ⟲ Undo first' : 'No hint here', 'info');
    return;
  }
  G.hintsLeft--;
  view.showMove(m);
  sfx.hint();
  setMessage(`Hint: ${pretty(m)}, ${moveWords(m).replace(/^Turn/, 'turn')}`, 'info', 4000);
  renderPlay();
}

function win() {
  G.phase = 'won';
  view.enabled = false;
  const p = G.p;
  const ms = performance.now() - G.started;
  const res = { ok: true, moves: G.movesUsed, ms, optimal: p.optimal || null };
  if (!G.practice) {
    S.streak++;
    S.bestStreak = Math.max(S.bestStreak, S.streak);
    G.bestStreak = Math.max(G.bestStreak, S.streak);
    S.solvedCount++;
    let pts = 10 * G.level;
    if (isFinite(p.limit)) pts += 5 * Math.max(0, p.limit - G.movesUsed);
    if (p.time) pts += Math.floor(G.timeLeft / 10);
    G.score += pts;
    if (p.kind === 'undo') { S.undoMoves += G.movesUsed; S.undoShortest += p.optimal; S.undoCount++; }
    if (p.kind === 'full') addSolveTime(ms);
    addRecent({ kind: p.kind, level: G.level, moves: G.movesUsed, ms, step: p.step || 0 });
    save();
  }
  G.results[G.idx] = res;
  const doubled = !G.practice && S.streak >= 2 && (S.streak & (S.streak - 1)) === 0;
  const after = () => {
    view.spin();
    flash($('playStage'), 'flash-good');
    if (doubled) {
      sfx.horns(); celebrate(true);
      setMessage(`🎺 ${S.streak} in a row! 🎺`, 'big');
      const st = $('streak'); st.classList.remove('boom'); void st.offsetWidth; st.classList.add('boom');
    } else {
      sfx.right(); celebrate(false);
      setMessage(p.kind === 'drill' && p.step < 7 ? `Step done! ${pick(CHEERS)}` : pick(CHEERS), 'good');
    }
    renderPlay();
    const solvedN = G.results.filter((r) => r && r.ok).length;
    setTimeout(() => {
      if (!G || G.phase !== 'won') return;
      if (!G.practice && !G.popupShown && solvedN >= UNLOCK_SOLVED && G.level < MAX_LEVEL) {
        G.popupShown = true;
        if (G.level + 1 > S.unlocked) {
          S.unlocked = G.level + 1;
          if (S.startLevel && S.startLevel >= G.level) S.startLevel = null;
          save();
          G.newUnlock = G.level + 1;
          openPopup(G.level + 1);
          return;
        }
      }
      nextPuzzle();
    }, doubled ? 1800 : 1300);
  };
  whenIdle(after);
}

function fail(reason) {
  G.phase = 'failed';
  view.enabled = false;
  if (!G.practice) {
    if (S.streak >= 2) setTimeout(() => setMessage(`Streak was ${S.streak}`, 'bad'), 1300);
    S.streak = 0;
    save();
  }
  const go = () => {
    sfx.wrong();
    shakeStage('playStage');
    flash($('playStage'), 'flash-bad');
    setMessage(reason === 'time' ? "Time's up!" : 'Out of moves!', 'bad');
    renderPlay();
    setTimeout(() => replayAnswer(reason), 1100);
  };
  whenIdle(go);
}

// Show the puzzle again and play a solution slowly, so the player sees how it was done.
async function replayAnswer(reason) {
  if (!G || G.phase !== 'failed') return;
  const p = G.p;
  let answer = p.answer;
  if (!answer) {
    setMessage('Working out a solution…', 'info', 0);
    try { answer = (await Fast.solveFast(p.start)).moves; } catch (e) { answer = Cube.invertAlg(p.scramble); }
    if (!G || G.phase !== 'failed') return;
  }
  G.phase = 'replay';
  view.setState(p.start);
  setMessage(`Here's how: ${prettyAlg(answer)}`, 'info', 0);
  let i = 0;
  const step = () => {
    if (!G || G.phase !== 'replay') return;
    if (i >= answer.length) { view.clearMove(); showFailPanel(reason); return; }
    const m = answer[i++];
    view.showMove(m);
    setTimeout(() => {
      if (!G || G.phase !== 'replay') return;
      view.turn(m, { dur: 420 });
      whenIdle(() => setTimeout(step, 250));
    }, 450);
  };
  step();
}
function showFailPanel(reason) {
  G.phase = 'decide';
  G.results[G.idx] = { ok: false };
  $('failTitle').textContent = reason === 'time' ? "Time's up" : 'Out of moves';
  const canRetry = !G.retryUsed;
  $('failText').textContent = canRetry ? 'Try this puzzle once more, or move on.' : 'On to the next one.';
  $('retryBtn').hidden = !canRetry;
  $('skipBtn').textContent = G.idx + 1 >= G.puzzles.length ? 'Finish level ▶' : 'Next puzzle ▶';
  $('failPanel').hidden = false;
  renderPlay();
}
function retryPuzzle() {
  if (!G || G.phase !== 'decide') return;
  G.retryUsed = true;
  startPuzzle(true);
}
function nextPuzzle() {
  if (!G) return;
  G.idx++;
  if (G.idx >= G.puzzles.length) { finishLevel(); return; }
  startPuzzle(false);
}

function whenIdle(fn) {
  if (!view.busy) { fn(); return; }
  const prev = view.onIdle;
  view.onIdle = () => { view.onIdle = prev; fn(); };
}

function finishLevel(stopped) {
  const g = G;
  G = null;
  view.clearMove();
  if (g.practice) { S.onboarded = true; save(); goHome(); return; }
  const ok = g.results.filter((r) => r && r.ok);
  const solvedN = ok.length;
  $('sumEmoji').textContent = stopped ? '🛑' : solvedN >= UNLOCK_SOLVED ? (BIG_LEVELS.includes(g.level) ? '🏆' : '🎉') : '💪';
  $('sumTitle').textContent = stopped ? `Level ${g.level} stopped` : solvedN >= UNLOCK_SOLVED ? `Level ${g.level} passed!` : `Level ${g.level} done`;
  $('sumSolved').textContent = `${solvedN} of ${PUZZLES_PER_LEVEL}`;
  const badges = [];
  if (g.newUnlock) badges.push(`Level ${g.newUnlock} unlocked`);
  if (S.bestStreak > g.streakBefore && S.bestStreak >= 2) badges.push(`New best streak: ${S.bestStreak}!`);
  if (!stopped && solvedN < UNLOCK_SOLVED && g.level < MAX_LEVEL && g.level >= S.unlocked) badges.push(`Solve ${UNLOCK_SOLVED} to unlock level ${g.level + 1}`);
  $('sumBadges').innerHTML = badges.map((b) => `<span>${b}</span>`).join('');
  $('sumMoves').textContent = ok.length ? (ok.reduce((t, r) => t + r.moves, 0) / ok.length).toFixed(1) : '–';
  $('sumTime').textContent = ok.length ? timeFmt(ok.reduce((t, r) => t + r.ms, 0) / ok.length) : '–';
  $('sumStreak').textContent = '🔥 ' + g.bestStreak;
  $('sumScore').textContent = g.score.toLocaleString('en-GB');
  const next = Math.min(MAX_LEVEL, g.level + 1);
  $('nextLevelBtn').hidden = !(next > g.level && next <= S.unlocked);
  $('nextLevelBtn').textContent = `Level ${next} ▶`;
  $('nextLevelBtn').onclick = () => startLevel_(next);
  $('againBtn').onclick = () => startLevel_(g.level);
  show('summary');
}

// ---------- Level-up popup ----------
let popupAt = 0, popupLevel = 0;
const popupOpen = () => $('levelOverlay').classList.contains('active');
function openPopup(level) {
  popupLevel = level;
  popupAt = performance.now();
  const big = BIG_LEVELS.includes(level - 1) || level === MAX_LEVEL;
  $('levelOverlay').classList.toggle('big', big);
  $('lvlEmoji').textContent = big ? '🎺🏆🎺' : '🎉';
  $('lvlTitle').textContent = big ? `Level ${level}! Amazing!` : `Level ${level} unlocked!`;
  const news = Levels.levelNews(level);
  let text = news ? `What's new: ${news}.` : '';
  $('lvlText').textContent = text;
  $('lvlGo').textContent = `Go to level ${level}`;
  $('lvlStay').textContent = `Stay on level ${level - 1}`;
  const ov = $('levelOverlay');
  ov.classList.add('active', 'wait');
  setTimeout(() => ov.classList.remove('wait'), POPUP_GUARD_MS);
  if (document.activeElement) document.activeElement.blur();
  if (big) sfx.horns(); else setTimeout(sfx.level, 150);
}
function closePopup() { $('levelOverlay').classList.remove('active', 'wait', 'big'); }
function popupChoose(go) {
  if (!popupOpen() || performance.now() - popupAt < POPUP_GUARD_MS) return;
  closePopup();
  if (go) startLevel_(popupLevel);
  else nextPuzzle();
}

// ---------- Yes / No popup ----------
let askCb = null;
const askOpen = () => $('askOverlay').classList.contains('active');
function ask({ emoji, title, text, yes, no }, cb) {
  $('askEmoji').textContent = emoji || '';
  $('askTitle').textContent = title;
  $('askText').textContent = text || '';
  $('askYes').textContent = yes;
  $('askNo').textContent = no || '';
  $('askNo').hidden = !no;
  askCb = cb || null;
  $('askOverlay').classList.add('active');
  if (document.activeElement) document.activeElement.blur();
}
function answer(yes) {
  $('askOverlay').classList.remove('active');
  lastFrame = performance.now();
  const cb = askCb; askCb = null;
  if (cb) cb(yes);
  if (updateReady) applyUpdate();
}
function confirmLeave() {
  if (askOpen()) return;
  if (isScreen('play') && G) {
    ask({ emoji: '🛑', title: 'Stop playing?', text: G.p.time && G.phase === 'play' ? `The clock is paused at ${clockFmt(G.timeLeft)}.` : 'Your progress on this level so far still counts.', yes: 'Keep playing', no: 'Stop' },
      (keep) => { if (!keep) { if (G.practice) { G = null; S.onboarded = true; save(); goHome(); } else finishLevel(true); } });
    return;
  }
  if (isScreen('free') && F.running) {
    ask({ emoji: '🛑', title: 'Stop this solve?', text: 'The timer is paused.', yes: 'Keep solving', no: 'Stop' }, (keep) => { if (!keep) { F.running = false; goHome(); } });
    return;
  }
  goHome();
}

// =====================================================================
// Free play
// =====================================================================
const F = { cube: Cube.solved(), scrambled: false, running: false, t0: 0, elapsed: 0, history: [], tab: 'virtual', real: { state: 'ready', t0: 0, scramble: [] } };

function openFree() {
  show('free');
  view.speed = SPEEDS[S.settings.speed];
  view.enabled = true;
  view.clearMove();
  view.setState(F.cube);
  setFreeTab(F.tab);
  renderFree();
}
function setFreeTab(tab) {
  F.tab = tab;
  $('tabVirtual').classList.toggle('on', tab === 'virtual');
  $('tabReal').classList.toggle('on', tab === 'real');
  $('freeVirtual').hidden = tab !== 'virtual';
  $('freeReal').hidden = tab !== 'real';
  if (tab === 'virtual') view.mount($('freeStage'));
  if (tab === 'real' && !F.real.scramble.length) newRealScramble();
  renderFree();
}
function freeScramble() {
  const sc = Cube.randomScramble(20);
  F.cube = Cube.applyAlg(Cube.solved(), sc);
  F.scrambled = true; F.running = false; F.elapsed = 0; F.history = [];
  view.setState(F.cube);
  $('freeNote').textContent = 'Timer starts on your first turn';
  $('freeTime').classList.remove('done');
  renderFree();
}
function freeTurn(m) {
  F.cube = Cube.applyMove(F.cube, m);
  F.history.push(m);
  view.turn(m);
  sfx.turn();
  if (F.scrambled && !F.running && !Cube.isRotation(m)) { F.running = true; F.t0 = performance.now(); $('freeNote').textContent = 'Solving…'; }
  if (F.running && Cube.isSolved(F.cube)) {
    F.running = false; F.scrambled = false;
    F.elapsed = performance.now() - F.t0;
    const ms = F.elapsed;
    const wasBest = !S.solveTimes.length || ms < best(S.solveTimes);
    addSolveTime(ms);
    addRecent({ kind: 'free', moves: Cube.countMoves(Cube.simplify(F.history)), ms });
    save();
    whenIdle(() => {
      view.spin(); sfx.right(); celebrate(wasBest, 'freeBurst');
      $('freeTime').classList.add('done');
      $('freeNote').textContent = wasBest ? 'New best! 🏆' : 'Solved! 🎉';
    });
  }
  renderFree();
}
function freeUndo() {
  if (!F.history.length) return;
  const inv = Cube.invertMove(F.history.pop());
  F.cube = Cube.applyMove(F.cube, inv);
  view.turn(inv);
  sfx.turn();
  renderFree();
}
function avgLine(times) {
  return `Best <b>${timeFmt(best(times))}</b> · Avg of 5 <b>${timeFmt(avgOf(times, 5))}</b> · Avg of 12 <b>${timeFmt(avgOf(times, 12))}</b>`;
}
function renderFree() {
  const t = F.running ? performance.now() - F.t0 : F.elapsed;
  $('freeTime').textContent = timeFmt(t);
  if (!F.scrambled && !F.running && !F.elapsed) $('freeNote').textContent = 'Press Scramble to start';
  $('freeAvgV').innerHTML = avgLine(S.solveTimes);
  $('freeAvgR').innerHTML = avgLine(S.realTimes);
  const r = F.real;
  $('realTime').textContent = timeFmt(r.state === 'running' ? performance.now() - r.t0 : r.elapsed || 0);
  $('realNote').textContent = r.state === 'running' ? 'Tap to stop' : r.state === 'done' ? 'Tap to start the next one' : 'Tap to start';
  $('realPad').classList.toggle('running', r.state === 'running');
}
function newRealScramble() {
  F.real.scramble = Cube.randomScramble(20);
  $('realScramble').textContent = prettyAlg(F.real.scramble);
}
function realTap() {
  const r = F.real;
  if (r.state === 'running') {
    r.elapsed = performance.now() - r.t0;
    r.state = 'done';
    S.realTimes.push(r.elapsed);
    if (S.realTimes.length > 100) S.realTimes.shift();
    addRecent({ kind: 'real', ms: r.elapsed });
    save();
    sfx.right();
    newRealScramble();
  } else {
    r.state = 'running';
    r.t0 = performance.now();
  }
  renderFree();
}

// =====================================================================
// Solve my cube
// =====================================================================
let net = null, paintColour = 0;
// Net layout on a 12 × 9 grid: U above F, then L F R B in a row, D below F.
const NET_POS = { U: [3, 0], L: [0, 3], F: [3, 3], R: [6, 3], B: [9, 3], D: [3, 6] };
function blankNet() {
  const s = new Uint8Array(54).fill(Cube.UNSET);
  for (let f = 0; f < 6; f++) s[f * 9 + 4] = f;
  return s;
}
function openSolve() {
  if (!net) net = blankNet();
  show('solve');
  Fast.warmUp();
  renderPalette();
  renderNet();
  $('pickSolution').hidden = true;
  $('checkMsg').textContent = '';
  $('solve').querySelector('.settings-body').scrollTop = 0;
}
function renderPalette() {
  $('palette').innerHTML = Cube.COLOR_NAMES.map((n, c) => `<button data-c="${c}" class="${c === paintColour ? 'on' : ''}" style="background:${COLOUR_CSS[c]}" aria-label="${n}"></button>`).join('');
}
function renderNet() {
  const cells = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 12; c++) cells.push(null);
  for (const f of Cube.FACES) {
    const [x0, y0] = NET_POS[f];
    const fi = Cube.FACES.indexOf(f);
    for (let k = 0; k < 9; k++) cells[(y0 + Math.floor(k / 3)) * 12 + x0 + (k % 3)] = fi * 9 + k;
  }
  $('net').innerHTML = cells.map((i) => {
    if (i === null) return '<span class="gap"></span>';
    const c = net[i];
    const centre = i % 9 === 4;
    return `<button class="cell${centre ? ' centre' : ''}${c === Cube.UNSET ? ' unset' : ''}" data-i="${i}" style="${c === Cube.UNSET ? '' : 'background:' + COLOUR_CSS[c]}" aria-label="${centre ? Cube.COLOR_NAMES[c] + ' centre' : 'square'}"></button>`;
  }).join('');
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 54; i++) if (net[i] < 6) counts[net[i]]++;
  $('netCounts').innerHTML = counts.map((n, c) => `<span class="${n > 9 ? 'bad' : ''}"><i style="background:${COLOUR_CSS[c]}"></i>${n}/9</span>`).join('');
}
function checkNet() {
  const r = Cube.checkState(net);
  const m = $('checkMsg');
  if (!r.ok) { m.className = 'check-msg bad'; m.textContent = r.message; $('pickSolution').hidden = true; sfx.wrong(); return; }
  if (Cube.isSolved(net)) { m.className = 'check-msg good'; m.textContent = 'That cube is already solved! 🎉'; $('pickSolution').hidden = true; return; }
  m.className = 'check-msg good';
  m.textContent = 'Looks good: this is a real cube. ✓';
  $('pickSolution').hidden = false;
  $('solverNote').textContent = Fast.isReady() ? '' : 'Warming up the Fast solver (a few seconds the first time)…';
  if (!Fast.isReady()) Fast.whenReady().then(() => { $('solverNote').textContent = ''; });
  setTimeout(() => $('pickSolution').scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
}

// ---------- Follow along ----------
// FOL = { kind, start, items: [{ move, step?, phase? }], pos, auto, speedIdx, sol }
let FOL = null;
const AUTO_SPEEDS = [{ ms: 2200, icon: '🐢', name: 'Slow' }, { ms: 1300, icon: '🚶', name: 'Normal' }, { ms: 700, icon: '🐇', name: 'Fast' }];

async function pickSolution(kind) {
  const start = Uint8Array.from(net);
  let items = [];
  let extra = {};
  if (kind === 'fast') {
    $('solverNote').textContent = Fast.isReady() ? 'Solving…' : 'Warming up the Fast solver (a few seconds the first time)…';
    try {
      const r = await Fast.solveFast(start);
      items = r.phase1.map((m) => ({ move: m, phase: 1 })).concat(r.phase2.map((m) => ({ move: m, phase: 2 })));
      extra = { p1: r.phase1.length, p2: r.phase2.length, groups1: Fast.groupMoves(r.phase1), groups2: Fast.groupMoves(r.phase2) };
    } catch (e) {
      $('solverNote').textContent = 'The Fast solver failed: ' + e.message;
      return;
    }
    $('solverNote').textContent = '';
  } else {
    const sol = solveLearn(start);
    items = sol.rotation.map((m) => ({ move: m, step: -1 }));
    sol.steps.forEach((st, i) => st.moves.forEach((m) => items.push({ move: m, step: i })));
    extra = { sol };
  }
  FOL = Object.assign({ kind, start, items, pos: 0, auto: false, speedIdx: FOL ? FOL.speedIdx : 0 }, extra);
  show('follow');
  view.enabled = false; // swipes don't turn the cube here; drag to look around still works
  view.speed = SPEEDS[S.settings.speed];
  view.setState(start);
  view.resetView(false);
  renderFollow();
}
function renderFollow() {
  const f = FOL;
  const n = f.items.length;
  const cur = f.items[f.pos];
  $('followTitle').textContent = f.kind === 'fast' ? '⚡ Fast solution' : '🎓 Learn solution';
  $('followSub').textContent = `Move ${Math.min(f.pos + (cur ? 1 : 0), n)} of ${n}` + (f.kind === 'fast' ? ` · ${n} moves` : ` · ${Cube.countMoves(f.items.map((i) => i.move))} moves`);
  // Step / phase box
  let box = '';
  if (f.kind === 'learn') {
    const si = cur ? cur.step : 7;
    if (si === -1) box = '<b>Get ready:</b> hold your cube with white on the bottom and green facing you.';
    else if (si === 7) box = '<b>All done!</b> Your cube is solved. 🎉';
    else box = `<b>Step ${si + 1} of 7: ${STEPS[si].name}.</b> ${STEPS[si].goal}<div class="how">${STEPS[si].how}</div>`;
  } else {
    if (!cur) box = '<b>All done!</b> Your cube is solved. 🎉';
    else if (cur.phase === 1) box = `<b>Part 1 of 2 (${f.p1} moves):</b> get every piece facing a good way, with the middle edges in the middle layer.`;
    else box = `<b>Part 2 of 2 (${f.p2} moves):</b> finish using only U, D and half turns of the other faces.`;
  }
  $('followStep').innerHTML = box;
  $('followMove').textContent = cur ? pretty(cur.move) : '✓';
  $('followWords').textContent = cur ? moveWords(cur.move) : 'Solved!';
  // Move list
  let html = '', idx = 0;
  const chip = (m, i) => `<span class="mv${i < f.pos ? ' done' : i === f.pos ? ' now' : ''}" data-i="${i}">${pretty(m)}</span>`;
  if (f.kind === 'fast') {
    for (const [label, groups] of [['Part 1', f.groups1], ['Part 2', f.groups2]]) {
      html += `<span class="sep">${label}</span>`;
      for (const g of groups) {
        const inner = g.moves.map((m) => chip(m, idx++)).join('');
        html += g.name ? `<span class="grp">${inner}<em>${g.name}</em></span>` : inner;
      }
    }
  } else {
    let last = null;
    f.items.forEach((it, i) => {
      if (it.step !== last) { html += `<span class="sep">${it.step === -1 ? 'Hold the cube' : `${it.step + 1}. ${STEPS[it.step].name}`}</span>`; last = it.step; }
      html += chip(it.move, i);
    });
    // Steps with no moves (already done on this cube)
  }
  $('followList').innerHTML = html;
  const now = $('followList').querySelector('.now');
  if (now) now.scrollIntoView({ block: 'nearest' });
  $('fBack').disabled = f.pos === 0;
  $('fNext').disabled = f.pos >= n;
  $('fPlay').innerHTML = (f.auto ? '⏸' : '▶') + `<small>${f.auto ? 'Pause' : 'Auto'}</small>`;
  const sp = AUTO_SPEEDS[f.speedIdx];
  $('fSpeed').innerHTML = `${sp.icon}<small>${sp.name}</small>`;
  if (cur && !view.busy) view.showMove(cur.move); else if (!cur) view.clearMove();
}
function followNext() {
  const f = FOL;
  if (!f || f.pos >= f.items.length) { if (f) f.auto = false; return; }
  const m = f.items[f.pos].move;
  view.clearMove();
  view.turn(m, { dur: Cube.isRotation(m) ? 600 : 380 });
  f.pos++;
  whenIdle(() => { if (FOL === f) renderFollow(); });
  renderFollow();
  if (f.pos >= f.items.length) { f.auto = false; whenIdle(() => { view.spin(); sfx.right(); }); }
}
function followBack() {
  const f = FOL;
  if (!f || f.pos <= 0) return;
  f.pos--;
  view.clearMove();
  view.turn(Cube.invertMove(f.items[f.pos].move), { dur: 300 });
  whenIdle(() => { if (FOL === f) renderFollow(); });
  renderFollow();
}
let autoT = 0;
function followAutoTick(now) {
  if (!FOL || !FOL.auto || !isScreen('follow') || document.hidden) return;
  if (view.busy) { autoT = now; return; }
  if (now - autoT >= AUTO_SPEEDS[FOL.speedIdx].ms) { autoT = now; followNext(); }
}

// =====================================================================
// Home, settings, stats
// =====================================================================
function goHome() {
  closePopup();
  G = null;
  if (FOL) FOL.auto = false;
  renderHome();
  show('home');
  if (updateReady) applyUpdate();
}
function renderHome() {
  const lvl = startLevel();
  $('homeLevel').textContent = `Level ${lvl} of ${MAX_LEVEL}` + (lvl < S.unlocked ? ` (highest ${S.unlocked})` : '');
  $('statStreak').textContent = S.bestStreak;
  $('statSolve').textContent = timeFmt(best(S.solveTimes));
  $('statToday').textContent = 'Today: ' + playedFmt(S.dailySecs[todayKey()] || 0) + ' practised';
}

let pickShown = null;
function renderSettings() {
  const cur = startLevel();
  if (pickShown === null) pickShown = cur;
  let html = '';
  for (let n = 1; n <= MAX_LEVEL; n++) {
    const locked = n > S.unlocked;
    html += `<button data-level="${n}" class="${n === cur ? 'on' : ''}" ${locked ? 'disabled aria-label="Level ' + n + ', locked"' : 'aria-label="Level ' + n + '"'}>${n}</button>`;
  }
  $('levelGrid').innerHTML = html;
  $('levelPickInfo').textContent = `Challenges start at level ${cur}` + (cur === S.unlocked ? ' (your highest).' : `. Your highest is ${S.unlocked}.`) +
    (S.unlocked < MAX_LEVEL ? ` Levels above ${S.unlocked} are locked.` : '');
  renderLevelDetail(pickShown);
  $('optSound').checked = !!S.settings.sound;
  $('optLetters').checked = !!S.settings.letters;
  $('optSpeed').value = S.settings.speed;
  renderInstall();
  offlineStatus();
}
function renderLevelDetail(n) {
  const s = Levels.levelSpec(n);
  const news = Levels.levelNews(n);
  const changed = new Set(s.changes);
  const band = Levels.bandOf(n);
  $('levelDetail').innerHTML = `<b>Level ${n}</b>${news ? ' · new: ' + news : ''}<table>` +
    Levels.levelRows(n).map(([k, label, v]) => `<tr class="${changed.has(k) ? 'new' : ''}"><td>${label}</td><td>${v}</td></tr>`).join('') +
    `<tr><td>Points per puzzle</td><td>${10 * n} + bonus</td></tr></table>` +
    `<div class="sample">${band.trains}.</div>`;
}

function renderStats() {
  $('stHigh').textContent = S.unlocked;
  $('stStreak').textContent = S.bestStreak;
  $('stSolved').textContent = S.solvedCount;
  $('stExtra').textContent = S.undoCount ? '+' + ((S.undoMoves - S.undoShortest) / S.undoCount).toFixed(1) : '–';
  $('stBest').textContent = timeFmt(best(S.solveTimes));
  $('stAo5').textContent = timeFmt(avgOf(S.solveTimes, 5));
  $('stAo12').textContent = timeFmt(avgOf(S.solveTimes, 12));
  renderHistory();
  const what = (r) => r.kind === 'undo' ? `Level ${r.level} undo` : r.kind === 'drill' ? `Level ${r.level} drill (step ${r.step})` : r.kind === 'full' ? `Level ${r.level} full solve` : r.kind === 'free' ? 'Free play solve' : 'Real cube';
  $('recentRows').innerHTML = S.recent.slice(0, 15).map((r) => {
    const d = new Date(r.at);
    const when = dayKey(d) === todayKey() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return `<tr><td>${when}</td><td>${what(r)}</td><td>${r.moves != null ? r.moves : '–'}</td><td>${timeFmt(r.ms)}</td></tr>`;
  }).join('');
  $('noRecent').hidden = S.recent.length > 0;
}
function renderHistory() {
  const today = new Date();
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); days.push({ d, s: S.dailySecs[dayKey(d)] || 0, i }); }
  const max = Math.max(60, ...days.map((x) => x.s));
  const chart = $('historyChart');
  chart.innerHTML = days.map((x, idx) => {
    const h = x.s ? Math.max(4, Math.round((x.s / max) * 100)) : 0;
    const label = x.i % 7 === 0 ? (x.i === 0 ? 'Today' : x.d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '';
    return `<button class="hbar${x.i === 0 ? ' today' : ''}" data-idx="${idx}" aria-label="${shortDate(x.d)}: ${playedFmt(x.s)}">` +
      `<span class="hfill" style="height:${h}%"></span><span class="hlabel">${label}</span></button>`;
  }).join('');
  const showDay = (x) => { $('historyDetail').textContent = `${shortDate(x.d)}: ${playedFmt(x.s)} practised`; };
  chart.onclick = (e) => {
    const b = e.target.closest('.hbar'); if (!b) return;
    chart.querySelectorAll('.hbar.sel').forEach((el) => el.classList.remove('sel'));
    b.classList.add('sel'); showDay(days[+b.dataset.idx]);
  };
  showDay(days[29]);
  const played = days.filter((x) => x.s > 0);
  const total = days.reduce((t, x) => t + x.s, 0);
  let streak = 0;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!S.dailySecs[dayKey(d)]) d.setDate(d.getDate() - 1);
  while (S.dailySecs[dayKey(d)]) { streak++; d.setDate(d.getDate() - 1); }
  $('historyTotals').textContent = `Total: ${playedFmt(total)} in 30 days · Average: ${played.length ? playedFmt(total / played.length) : '0 min'} on days practised (${played.length}) · Daily streak: ${streak} day${streak === 1 ? '' : 's'}`;
}

// ---------- Install ----------
let installPrompt = null, justInstalled = false;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (isScreen('settings')) renderInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; justInstalled = true; renderInstall(); });
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function renderInstall() {
  const b = $('installBtn'), h = $('installHint');
  if (isInstalled()) { b.disabled = true; b.textContent = '✓ Installed'; h.textContent = 'You are using the installed app.'; return; }
  if (justInstalled) { b.disabled = true; b.textContent = '✓ Installed'; h.textContent = 'Open TurnSmith from the home screen.'; return; }
  b.textContent = '📲 Install app';
  if (installPrompt) { b.disabled = false; h.textContent = 'Adds TurnSmith to the home screen, and it works without internet.'; return; }
  b.disabled = true;
  h.textContent = isIOS()
    ? 'On iPhone or iPad: tap the Share button in Safari, then "Add to Home Screen".'
    : 'Install is not offered here. Open the app in Chrome on Android (or Chrome/Edge on a computer), then try again, or use the browser menu: "Add to Home screen" / "Install app".';
}
async function installApp() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch (e) { /* ignore */ }
  installPrompt = null;
  renderInstall();
}

// ---------- Offline status ----------
function runningVersion() {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise((res) => {
    const ch = new MessageChannel();
    const done = (v) => { clearTimeout(t); res(v); };
    const t = setTimeout(() => done(null), 1500);
    ch.port1.onmessage = (e) => done(e.data && e.data.version);
    sw.postMessage('version', [ch.port2]);
  });
}
async function offlineStatus() {
  const el = $('offlineState');
  if (!('serviceWorker' in navigator) || !window.caches) { el.textContent = 'This browser cannot save the app for offline use here.'; return; }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg || !reg.active) { el.textContent = 'Not saved for offline use yet. Open the app once with internet (over https).'; return; }
  const v = await runningVersion();
  const keys = await caches.keys();
  const key = keys.find((k) => k.startsWith('turn-smith-'));
  const ver = v || (key && key.replace('turn-smith-', ''));
  el.textContent = ver ? `Ready to use offline. Version ${ver}.` : 'Saving for offline use…';
  if (updateReady || reg.waiting || reg.installing) el.textContent += ' A new version is downloading and will open on the home screen.';
}

// ---------- Main loop: timers and practice time ----------
let lastFrame = performance.now();
let activeMs = 0, unsavedSecs = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(now - lastFrame, 100);
  lastFrame = now;
  if (document.hidden || askOpen()) return;
  const practising = (isScreen('play') && G && !popupOpen()) || isScreen('free') || isScreen('follow') || isScreen('solve');
  if (practising) {
    activeMs += dt;
    if (activeMs >= 1000) {
      const whole = Math.floor(activeMs / 1000);
      activeMs -= whole * 1000;
      const k = todayKey();
      S.dailySecs[k] = (S.dailySecs[k] || 0) + whole;
      if ((unsavedSecs += whole) >= 5) { unsavedSecs = 0; save(); }
    }
  }
  if (isScreen('play') && G && G.phase === 'play' && G.p.time && !popupOpen()) {
    const before = Math.ceil(G.timeLeft);
    G.timeLeft -= dt / 1000;
    if (Math.ceil(G.timeLeft) !== before) { renderTimer(); if (G.timeLeft <= 5 && G.timeLeft > 0) sfx.tick(); }
    if (G.timeLeft <= 0) { G.timeLeft = 0; renderTimer(); fail('time'); }
  }
  if (isScreen('free') && (F.running || F.real.state === 'running')) renderFree();
  followAutoTick(now);
}

document.addEventListener('visibilitychange', () => {
  lastFrame = performance.now();
  if (document.hidden) {
    save();
    // A running free-play timer pauses while the app is in the background.
    if (F.running) F.hiddenAt = performance.now();
    return;
  }
  if (F.running && F.hiddenAt) { F.t0 += performance.now() - F.hiddenAt; F.hiddenAt = 0; }
  if (isScreen('play') && G && G.phase === 'play' && G.p.time && !askOpen() && !popupOpen()) {
    ask({ emoji: '⏸️', title: 'Paused', text: `${clockFmt(G.timeLeft)} left on the clock.`, yes: 'Continue ▶' });
  }
});
window.addEventListener('pagehide', save);

// ---------- Keyboard ----------
const KEY_MOVES = { u: 'U', d: 'D', l: 'L', r: 'R', f: 'F', b: 'B', m: 'M', e: 'E', s: 'S' };
const ARROWS = { ArrowLeft: 'y', ArrowRight: "y'", ArrowUp: 'x', ArrowDown: "x'" };
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { if (isScreen('play')) playUndo(); else if (isScreen('free')) freeUndo(); }
    return;
  }
  const k = e.key;
  if (popupOpen()) {
    e.preventDefault();
    if (!e.repeat && k === 'Enter') popupChoose(true);
    else if (!e.repeat && k === 'Escape') popupChoose(false);
    return;
  }
  if (askOpen()) {
    if (k === 'Enter' || k === 'Escape') { e.preventDefault(); if (!e.repeat) answer(true); }
    else if (k === ' ') e.preventDefault();
    return;
  }
  if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
  const turnHere = isScreen('play') ? playTurn : isScreen('free') && F.tab === 'virtual' ? freeTurn : null;
  if (turnHere && !e.repeat) {
    const base = KEY_MOVES[k.toLowerCase()];
    if (base) { e.preventDefault(); turnHere(base + (e.shiftKey ? "'" : '')); return; }
    if (ARROWS[k]) { e.preventDefault(); turnHere(ARROWS[k]); return; }
  }
  if (isScreen('play')) {
    if (k === 'Backspace') { e.preventDefault(); playUndo(); }
    else if (k === 'h' || k === 'H') { /* handled above? no: h is not a move */ }
    else if (k === 'Escape') { e.preventDefault(); confirmLeave(); }
    else if (k === 'Enter' && G && G.phase === 'decide') { e.preventDefault(); if (!$('retryBtn').hidden) retryPuzzle(); else nextPuzzle(); }
    return;
  }
  if (isScreen('free')) {
    if (k === ' ' && F.tab === 'real') { e.preventDefault(); if (!e.repeat) realTap(); }
    else if (k === 'Backspace') { e.preventDefault(); freeUndo(); }
    else if (k === 'Escape') { e.preventDefault(); confirmLeave(); }
    return;
  }
  if (isScreen('follow')) {
    if (k === 'ArrowRight' || k === ' ' || k === 'Enter') { e.preventDefault(); followNext(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); followBack(); }
    else if (k === 'Escape') { e.preventDefault(); $('followBack').onclick(); }
    return;
  }
  if (isScreen('summary') && k === 'Enter' && !e.repeat && !$('nextLevelBtn').hidden) { e.preventDefault(); $('nextLevelBtn').onclick(); }
});
// H for a hint (H is not a move letter).
document.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && (e.key === 'h' || e.key === 'H') && isScreen('play') && !askOpen() && !popupOpen()) playHint(); });

// ---------- Updates ----------
let updateReady = false;
function canReloadNow() { return isScreen('home') && !G && !popupOpen() && !askOpen(); }
function applyUpdate() {
  if (!canReloadNow()) { updateReady = true; return; }
  let recent = [];
  try { recent = JSON.parse(sessionStorage.getItem(RELOADS_KEY) || '[]').filter((t) => Date.now() - t < 60000); } catch (e) { /* ignore */ }
  if (recent.length >= 3) { updateReady = false; return; }
  sessionStorage.setItem(RELOADS_KEY, JSON.stringify([...recent, Date.now()]));
  location.reload();
}

// ---------- Wire up ----------
function wire() {
  $('modeChallenge').onclick = () => startLevel_(startLevel());
  $('modeSolve').hidden = !SOLVE_MY_CUBE;
  if (SOLVE_MY_CUBE) $('modeSolve').onclick = openSolve;
  $('modeFree').onclick = openFree;
  $('homeBtn').onclick = confirmLeave;
  $('undoBtn').onclick = playUndo;
  $('hintBtn').onclick = playHint;
  $('viewBtn').onclick = () => view.resetView();
  $('retryBtn').onclick = retryPuzzle;
  $('skipBtn').onclick = () => { if (G && G.phase === 'decide') nextPuzzle(); };
  $('sumHome').onclick = goHome;
  $('askYes').onclick = () => answer(true);
  $('askNo').onclick = () => answer(false);
  $('lvlGo').onclick = () => popupChoose(true);
  $('lvlStay').onclick = () => popupChoose(false);

  // Free play
  $('freeHome').onclick = confirmLeave;
  $('tabVirtual').onclick = () => setFreeTab('virtual');
  $('tabReal').onclick = () => setFreeTab('real');
  $('freeScramble').onclick = freeScramble;
  $('freeUndo').onclick = freeUndo;
  $('freeView').onclick = () => view.resetView();
  $('realPad').addEventListener('pointerdown', (e) => { e.preventDefault(); realTap(); });
  $('realNew').onclick = () => { if (F.real.state !== 'running') { newRealScramble(); F.real.state = 'ready'; F.real.elapsed = 0; renderFree(); } };

  // Solve my cube
  $('solveBack').onclick = goHome;
  $('palette').onclick = (e) => { const b = e.target.closest('button[data-c]'); if (!b) return; paintColour = +b.dataset.c; renderPalette(); };
  $('net').onclick = (e) => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const i = +b.dataset.i;
    if (i % 9 === 4) return; // centres are fixed
    net[i] = net[i] === paintColour ? Cube.UNSET : paintColour;
    $('pickSolution').hidden = true; $('checkMsg').textContent = '';
    renderNet();
  };
  $('checkBtn').onclick = checkNet;
  $('clearNet').onclick = () => { if (confirm('Clear all the squares?')) { net = blankNet(); $('pickSolution').hidden = true; $('checkMsg').textContent = ''; renderNet(); } };
  $('pickFast').onclick = () => pickSolution('fast');
  $('pickLearn').onclick = () => pickSolution('learn');
  $('followBack').onclick = () => { if (FOL) FOL.auto = false; view.clearMove(); show('solve'); };
  $('followView').onclick = () => view.resetView();
  $('fNext').onclick = () => { if (FOL) FOL.auto = false; followNext(); };
  $('fBack').onclick = () => { if (FOL) FOL.auto = false; followBack(); };
  $('fPlay').onclick = () => { if (!FOL) return; FOL.auto = !FOL.auto && FOL.pos < FOL.items.length; autoT = 0; renderFollow(); };
  $('fSpeed').onclick = () => { if (!FOL) return; FOL.speedIdx = (FOL.speedIdx + 1) % AUTO_SPEEDS.length; renderFollow(); };
  $('followList').onclick = (e) => {
    const c = e.target.closest('.mv[data-i]'); if (!c || !FOL || view.busy) return;
    // Jump to a move: set the cube to the state before it.
    const i = +c.dataset.i;
    FOL.auto = false;
    FOL.pos = i;
    view.clearMove();
    view.setState(Cube.applyAlg(FOL.start, FOL.items.slice(0, i).map((x) => x.move)));
    renderFollow();
  };

  // Settings and stats
  const openSettings = () => { pickShown = null; renderSettings(); show('settings'); $('settings').querySelector('.settings-body').scrollTop = 0; };
  const openStats = () => { renderStats(); show('stats'); $('stats').querySelector('.settings-body').scrollTop = 0; };
  $('gearBtn').onclick = openSettings;
  $('settingsBack').onclick = goHome;
  let statsFrom = 'home';
  $('homeStats').onclick = () => { statsFrom = 'home'; openStats(); };
  $('openStats').onclick = () => { statsFrom = 'settings'; openStats(); };
  $('statsBack').onclick = () => { if (statsFrom === 'settings') { renderSettings(); show('settings'); } else goHome(); };
  $('levelGrid').onclick = (e) => {
    const b = e.target.closest('button[data-level]'); if (!b || b.disabled) return;
    const n = +b.dataset.level;
    S.startLevel = n >= S.unlocked ? null : n;
    pickShown = n;
    save(); renderSettings();
  };
  $('newPuzzles').onclick = () => { S.puzzleSeed++; save(); $('newPuzzles').textContent = '✓ New puzzles ready'; setTimeout(() => ($('newPuzzles').textContent = '🔀 New puzzles'), 1800); };
  $('optSound').onchange = (e) => { S.settings.sound = e.target.checked; save(); };
  $('optLetters').onchange = (e) => { S.settings.letters = e.target.checked; save(); view.setLetters(S.settings.letters); };
  $('optSpeed').onchange = (e) => { S.settings.speed = e.target.value; save(); view.speed = SPEEDS[S.settings.speed]; };
  $('installBtn').onclick = installApp;
  $('resetBtn').onclick = () => {
    if (!confirm('Reset stats? This clears levels, times, streaks and history.')) return;
    S = Object.assign(defaults(), { settings: S.settings, onboarded: true });
    save(); pickShown = null; renderSettings();
  };
  $('rerunSetup').onclick = () => show('setup');
  $('setupPractice').onclick = () => startLevel_(1, true);
  $('setupSkip').onclick = () => { S.onboarded = true; save(); goHome(); };

  window.addEventListener('popstate', () => {
    navPushed = false;
    const screen = document.querySelector('.screen.active').id;
    if (screen === 'play') { pushNav(); if (popupOpen()) popupChoose(false); else confirmLeave(); }
    else if (screen === 'free') { pushNav(); confirmLeave(); }
    else if (screen === 'stats') $('statsBack').onclick();
    else if (screen === 'follow') { pushNav(); $('followBack').onclick(); }
    else if (screen === 'settings' || screen === 'summary' || screen === 'solve') goHome();
    else if (screen === 'setup') { if (S.onboarded) goHome(); else pushNav(); }
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- Start ----------
pruneHistory();
if (!hasWebGL()) {
  show('nogl');
} else {
  view = new CubeView();
  view.speed = SPEEDS[S.settings.speed];
  view.setLetters(!!S.settings.letters);
  view.onTurn = (m) => { if (isScreen('play')) playTurn(m); else if (isScreen('free')) freeTurn(m); };
  wire();
  renderHome();
  if (!S.onboarded) show('setup');
  requestAnimationFrame(tick);
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) applyUpdate(); });
  let lastCheck = Date.now();
  navigator.serviceWorker.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60000) {
        lastCheck = Date.now();
        reg.update().catch(() => {});
      }
    });
  }).catch(() => {});
}

// For automated tests only.
window.__ts = { get state() { return S; }, get game() { return G; }, get free() { return F; }, get follow() { return FOL; }, view, Cube, playTurn, freeTurn, startLevel: startLevel_, Levels };
