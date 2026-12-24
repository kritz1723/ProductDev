// CAPA: the 8D form, and the calculations behind the CAPA tools. Runs on the server and in the browser.
const none = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
export const METHODS = ['8D', 'Short (5-Why and actions)'];
export const BRANCHES = ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'];
export const PATHS = ['Why it happened', 'Why it was not found'];
export const ASKS = ['What', 'Where', 'When', 'How big'];
export const is8D = (d) => d.method === '8D';
/** The eight disciplines, with D0 to get ready: which fields belong to each and which have to be filled. */
export const EIGHT = [
  { d: 'D0', label: 'Prepare', keys: ['title', 'method', 'kind', 'sources', 'risk', 'owner', 'due'], must: ['title', 'kind', 'risk', 'owner', 'due'] },
  { d: 'D1', label: 'Team', keys: ['champion', 'team'], must: ['team'] },
  { d: 'D2', label: 'Problem', keys: ['statement', 'isnot'], must: ['statement', 'isnot'] },
  { d: 'D3', label: 'Containment', keys: ['correction', 'containment'], must: ['containment'] },
  { d: 'D4', label: 'Root cause', keys: ['whys', 'causes', 'root_cause', 'escape_cause', 'proof', 'extent'], must: ['whys', 'root_cause', 'escape_cause', 'proof', 'extent'] },
  { d: 'D5', label: 'Choose actions', keys: ['options', 'choice'], must: ['options', 'choice'] },
  { d: 'D6', label: 'Carry out', keys: ['actions', 'adverse', 'criteria', 'check_on', 'before_bad', 'before_n'], must: ['actions', 'adverse', 'criteria', 'check_on'] },
  { d: 'D7', label: 'Prevent', keys: ['prevent', 'changed'], must: ['prevent'] },
  { d: 'D8', label: 'Close', keys: ['after_bad', 'after_n', 'luck', 'result', 'effective', 'lessons', 'thanks'], must: ['result', 'effective', 'lessons'] },
];
export const LAYOUT = {
  by: 'method', titles: { '8D': '8D report' }, forms: { '8D': Object.fromEntries(EIGHT.map((x) => [`${x.d} ${x.label}`, x.keys])) },
  only: ['champion', 'team', 'isnot', 'containment', 'escape_cause', 'proof', 'options', 'choice', 'prevent', 'lessons', 'thanks'],
};
/** Where each step of an 8D stands: done, or what is missing. */
export const progress = (data) => EIGHT.map((x) => ({ d: x.d, label: x.label, missing: x.must.filter((k) => none(data[k])) }));

/* ---------- calculations ---------- */
/** Value of an action from 1 to 5: effect counts three times, certainty twice, ease once. */
export const actionScore = (o) => ([o.effect, o.sure, o.ease].every((x) => x >= 1) ? Math.round(((3 * o.effect + 2 * o.sure + o.ease) / 6) * 10) / 10 : undefined);
/** Fisher's exact test, one-sided: the chance of this few faults after the change if nothing had really improved. */
export function luck(badBefore, nBefore, badAfter, nAfter) {
  const v = [badBefore, nBefore, badAfter, nAfter]; if (v.some((x) => !Number.isInteger(x) || x < 0) || !nBefore || !nAfter || badBefore > nBefore || badAfter > nAfter || nBefore + nAfter > 2e6) return null;
  const N = nBefore + nAfter, K = badBefore + badAfter, f = new Float64Array(N + 1); for (let i = 2; i <= N; i++) f[i] = f[i - 1] + Math.log(i); const c = (n, k) => f[n] - f[k] - f[n - k];
  let p = 0; for (let k = Math.max(0, K - nBefore); k <= badAfter; k++) p += Math.exp(c(K, k) + c(N - K, nAfter - k) - c(N, nAfter)); return Math.min(1, p);
}
export function pareto(rows) {
  const l = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value), total = l.reduce((s, r) => s + r.value, 0); let run = 0;
  // The vital few: everything needed to reach 80 % of the total.
  return l.map((r) => { const vital = run < total * 0.8; run += r.value; return { ...r, share: r.value / total, sum: run / total, vital }; });
}
/** Is a CAPA needed, or is a correction enough? a: answers 'Yes' or 'No'. */
export const NEED = [['harm', 'Could it harm a patient or user, or break a legal requirement?'], ['failed', 'Was it fixed before, and came back?'], ['major', 'Is it a major audit finding?'], ['often', 'Has it happened three times or more in 90 days?'], ['wide', 'Does it touch more than one lot, product or process?']];
export function needed(a) {
  if (['harm', 'failed', 'major'].some((k) => a[k] === 'Yes') || (a.often === 'Yes' && a.wide === 'Yes')) return 'capa';
  if (NEED.some(([k]) => !a[k])) return 'open';
  return a.often === 'Yes' || a.wide === 'Yes' ? 'look' : 'correct';
}
export function capaDerive(d) {
  for (const o of d.options ?? []) { const s = actionScore(o); if (s === undefined) delete o.score; else o.score = s; }
  const p = luck(d.before_bad, d.before_n, d.after_bad, d.after_n); if (p === null) delete d.luck; else d.luck = Math.round(p * 1000) / 10;
}
/** What an 8D needs beyond the short form, at each signature. */
const say = { team: 'D1: name the team', isnot: 'D2: describe what the problem is and is not', containment: 'D3: record the containment actions', escape_cause: 'D4: say why the problem was not found earlier', proof: 'D4: say how the root cause was proven', options: 'D5: compare the possible actions', choice: 'D5: say which actions were chosen and why', prevent: 'D7: record what prevents it elsewhere', lessons: 'D8: write down what was learned' };
export const lacks = (d, keys, fail) => { if (is8D(d)) for (const k of keys) if (none(d[k])) fail(say[k]); };
