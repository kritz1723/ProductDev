// Single sampling, normal and tightened inspection, general level II (ISO 2859-1 / ANSI Z1.4 structure).
const LOTS = [[8, 'A'], [15, 'B'], [25, 'C'], [50, 'D'], [90, 'E'], [150, 'F'], [280, 'G'], [500, 'H'], [1200, 'J'], [3200, 'K'], [10000, 'L'], [35000, 'M'], [150000, 'N'], [500000, 'P'], [Infinity, 'Q']];
const LETTERS = 'ABCDEFGHJKLMNPQR', SIZE = [2, 3, 5, 8, 13, 20, 32, 50, 80, 125, 200, 315, 500, 800, 1250, 2000];
export const AQLS = ['0.010', '0.015', '0.025', '0.040', '0.065', '0.10', '0.15', '0.25', '0.40', '0.65', '1.0', '1.5', '2.5', '4.0', '6.5', '10'];
// Acceptance numbers run along the table's diagonals: 0, up, down, 1, 2, 3, 5, 7, 10, 14, 21.
const DIAGONAL = [0, 'up', 'down', 1, 2, 3, 5, 7, 10, 14, 21];
// Tightened inspection: the same samples, stricter acceptance, one column later: 0, down, down, 1, 2, 3, 5, 8, 12, 18.
const TIGHT = ['down', 0, 'down', 'down', 1, 2, 3, 5, 8, 12, 18];
export function samplingPlan(lotSize, aql, tightened = false) {
  const n = Math.ceil(Number(lotSize)), a = AQLS.indexOf(String(aql));
  if (!(n >= 1) || a < 0) return null;
  if (n === 1) return { letter: '–', sample: 1, accept: 0, reject: 1, full: true };
  const letter = LOTS.find(([max]) => n <= max)[1];
  let i = LETTERS.indexOf(letter), dir = 0;
  for (;;) {
    const d = i + a - 14, cell = d < 0 ? 'down' : d > 10 ? 'up' : (tightened ? TIGHT : DIAGONAL)[d];
    if (typeof cell === 'number') {
      const full = SIZE[i] >= n;
      return { letter: LETTERS[i], sample: Math.min(SIZE[i], n), accept: cell, reject: cell + 1, full };
    }
    let step = cell === 'up' ? -1 : 1;
    if (dir && step !== dir) step = dir;
    if (i + step < 0) step = 1;
    if (i + step >= LETTERS.length) step = -1;
    dir = step; i += step;
  }
}
/** Cp/Cpk use within-subgroup sigma from the average moving range; Pp/Ppk use overall sigma. */
export function capability(values, lsl, usl) {
  const v = values.map(Number).filter(Number.isFinite), n = v.length; if (n < 2) return null;
  const mean = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const mr = v.slice(1).reduce((a, x, i) => a + Math.abs(x - v[i]), 0) / (n - 1), within = mr / 1.128;
  const idx = (s) => {
    if (!s) return {};
    const lo = Number.isFinite(lsl) ? (mean - lsl) / (3 * s) : Infinity, hi = Number.isFinite(usl) ? (usl - mean) / (3 * s) : Infinity, k = Math.min(lo, hi);
    return { p: Number.isFinite(lsl) && Number.isFinite(usl) ? (usl - lsl) / (6 * s) : null, k: Number.isFinite(k) ? k : null };
  };
  const w = idx(within), o = idx(sd);
  return { n, mean, sd, within, cp: w.p, cpk: w.k, pp: o.p, ppk: o.k, ucl: mean + 3 * within, lcl: mean - 3 * within, out: v.filter((x) => x > mean + 3 * within || x < mean - 3 * within).length };
}
