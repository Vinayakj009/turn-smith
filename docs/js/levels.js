/* TurnSmith levels: 10 levels of undo puzzles. Level n is a twist whose shortest way back is
 * n + 2 moves (level 1: 3 moves, level 10: 12 moves). Every level gives 10 puzzles; solve 8 to unlock
 * the next.
 */
export const MAX_LEVEL = 10;
export const PUZZLES_PER_LEVEL = 10;
export const UNLOCK_SOLVED = 8;
const SPARE = 2, HINTS = 3;

export const BANDS = [{ first: 1, type: 'undo', trains: 'Undo a twist; each level needs one more move than the last' }];
export const bandOf = () => BANDS[0];

export function levelSpec(n) {
  n = Math.max(1, Math.min(MAX_LEVEL, Math.round(n) || 1));
  return {
    level: n, band: 1, type: 'undo', len: n + 2, faces: 'URFLDB', half: n >= 3, spare: SPARE,
    time: 0, hints: HINTS, view: 'helpful', step: 0,
    changes: n === 1 ? [] : n === 3 ? ['len', 'half'] : ['len'],
  };
}

export const timeWords = (s) => (!s ? 'no time limit' : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`);
export const stepName = () => '';

// What a level asks for, as rows of [key, label, value] (for the settings screen).
export function levelRows(n) {
  const s = levelSpec(n);
  return [
    ['len', 'Puzzle', `undo a ${s.len}-move twist`],
    ['half', 'Half turns in the twist', s.half ? 'yes' : 'no'],
    ['spare', 'Move limit', `${s.len + s.spare} (${s.spare} spare)`],
    ['hints', 'Hints', `${s.hints} per level`],
  ];
}

// What is new at level n, in words.
export function levelNews(n) {
  if (n <= 1) return '';
  const s = levelSpec(n);
  return `${s.len}-move twists` + (n === 3 ? ', with half turns' : '');
}
