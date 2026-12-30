// Questions that the rules of several departments ask. No database here, so they also run in the browser demo.
import { addDays, empty, sum } from './calc.js';

export const yes = (v) => v === 'Yes';
export const past = (d, on) => !!d && d < on;
export const lite = (r) => ({ id: r.id, type: r.type, number: r.number, rev: r.rev, title: r.title, status: r.status });
/** Same record in any revision. */
export const same = (c, a, b) => !!a && !!b && c.get(a).number === c.get(b).number;
export const competent = (c, emp, course, on) => c.pointing(emp, 'training', 'employee').some((t) => t.status === 'completed' && same(c, t.data.course, course) && t.data.date <= on && !past(t.data.expires, on));
export const openNc = (c, id) => c.pointing(id, 'nc').filter((n) => (n.data.lot === id || n.data.source === id) && ['evaluation', 'disposed'].includes(n.status));
/** A rejected result that was accepted by concession. */
export const conceded = (c, id) => c.pointing(id, 'nc', 'source').some((n) => n.status === 'closed' && n.data.disposition === 'Use as is (concession)');
export const instrumentProblem = (c, id, on) => {
  const e = c.get(id);
  if (e.status !== 'active') return `${e.number} ${e.title} is not in service`;
  if (yes(e.data.calibrate) && (!e.data.cal_due || e.data.cal_due < on)) return `${e.number} ${e.title} is out of calibration (due ${e.data.cal_due ?? 'never done'})`;
  if (yes(e.data.pm_stop) && past(e.data.pm_due, on)) return `${e.number} ${e.title} is overdue for maintenance (due ${e.data.pm_due})`;
};
export const lineSum = (c, type, refId, field, status, item, key = 'qty') => sum(c.pointing(refId, type, field).filter((r) => [].concat(status).includes(r.status)).flatMap((r) => r.data.lines).filter((l) => l.item === item), (l) => l[key]);
/** Ordered from suppliers and not received yet. */
export const onOrder = (c, item) => sum(c.all('purchase_order', 'issued').filter((p) => p.data.lines.some((l) => l.item === item)), (p) => Math.max(0, sum(p.data.lines.filter((l) => l.item === item), (l) => l.qty) - lineSum(c, 'grn', p.id, 'po', 'posted', item)));
/** What a sales order has already received of an item. */
export const shipped = (c, so, item) => sum(c.pointing(so, 'dispatch', 'order').filter((d) => d.status === 'posted').flatMap((d) => d.data.lines).filter((l) => c.get(l.lot).data.item === item), (l) => l.qty);
export const authorised = (c, device, market, on) => c.all('registration', 'active').some((r) => same(c, r.data.device, device) && r.data.market === market && !past(r.data.expires, on) && !past(r.data.fee_stop, on));
export const raiseNc = (c, d) => c.create('nc', { severity: 'Major', category: 'Other', containment: 'Lot identified and blocked by the system.', due: addDays(c.today, c.settings.ncDays), ...d }, { status: 'evaluation', note: 'Raised by the system' });

/* ---------- small guards ---------- */
export const need = (test, msg) => (c, r, fail) => { if (!test(r.data, c, r)) fail(msg); };
export const allYes = (keys) => (c, r, fail) => { for (const k of keys) if (r.data[k] === 'No') fail(`A check is answered "No": resolve it first (${k.replace(/^[a-z]_/, '')})`); };

/* ---------- what stops the next step ---------- */
const EXIT = /^(void|cancel|return|return_protocol|reject|revise|obsolete|reopen|suspend|withdraw|amend)$/;
/** Every way forward from here, each with what is still missing. guards: the rules of the department. */
export function nextSteps(c, t, r, guards) {
  const fields = Object.values(t.sections).flat();
  return t.flow.transitions.filter((x) => x.from.includes(r.status) && !EXIT.test(x.action)).map((x) => {
    const problems = fields.filter((f) => (f.req || x.needs.includes(f.key)) && empty(r.data[f.key])).map((f) => `${f.label} is required`);
    if (!problems.length) guards[`${t.id}.${x.action}`]?.(c, r, (m) => problems.push(m));
    return { action: x.action, label: x.label, problems: [...new Set(problems)] };
  });
}
/** Where a record stands: open or not, how long, and what stops it. */
export function standing(c, t, r, guards) {
  const closed = t.flow.states[r.status].kind !== 'open', due = t.due && r.data[t.due];
  return { closed, due, late: !closed && !!due && due < c.today, age: closed ? null : Math.round((Date.parse(c.today) - Date.parse(r.created_at.slice(0, 10))) / 864e5), next: closed ? [] : nextSteps(c, t, r, guards) };
}
