export class HttpError extends Error { constructor(status, message, problems) { super(message); this.status = status; this.problems = problems; } }
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
/** Calendar months, clamped to month end (31 Jan + 1 month = 28/29 Feb). */
export const addMonths = (d, n) => {
  const [y, m, day] = d.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
};
export const round = (n) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;
export const sum = (a, f = (x) => x) => round(a.reduce((s, x) => s + (Number(f(x)) || 0), 0));
export const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
