// Maintenance and calibration: errors against tolerance, intervals, reliability and what an instrument touched. Runs on the server and in the browser demo.
import { addDays, addMonths, months, round, sum } from '../../shared/calc.js';
import { instrumentProblem, lite, past, same, standing, yes } from '../../shared/checks.js';
import { lotOf } from '../production/logic.js';
import { readings } from '../qc/logic.js';

export const FAULTS = ['Wear', 'Electrical', 'Software', 'Wrong use', 'Missing maintenance', 'Contamination', 'Outside supply', 'Other'];
export const REASONS = ['New', 'Moved', 'Repaired', 'Changed', 'Periodic'];
export const STAGES = ['Installation (IQ)', 'Operation (OQ)', 'Performance (PQ)'];
export const VERDICTS = ['Not affected', 'Inspect again', 'Affected'];
const ids = (l) => l.map((x) => x.id), live = (l) => l.filter((r) => r.status !== 'void'), days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), one = (n) => Math.round(n * 10) / 10;

/* ---------- calibration ---------- */
const inside = (value, p) => Math.abs(round(value - p.nominal)) <= p.tol;
/** Sets error and result of each point, and the outcome of the whole calibration. */
export function judgePoints(d) {
  const l = (d.points ?? []).filter((p) => [p.nominal, p.tol, p.found].every(Number.isFinite));
  for (const p of d.points ?? []) { delete p.error; delete p.result; }
  for (const p of l) { p.error = round(p.found - p.nominal); p.result = inside(p.found, p) ? 'Pass' : 'Fail'; }
  for (const k of ['outcome', 'share', 'ratio']) delete d[k];
  if (!l.length || l.length < d.points.length) return;
  d.outcome = l.every((p) => p.result === 'Pass') ? 'Pass' : 'Fail';
  if (l.every((p) => p.tol > 0)) d.share = one(Math.max(...l.map((p) => (Math.abs(p.error) / p.tol) * 100)));
  const u = l.filter((p) => p.u > 0); if (u.length) d.ratio = one(Math.min(...u.map((p) => p.tol / p.u)));
}
/** Points still outside after adjustment. */
export const stillOut = (d) => (d.points ?? []).filter((p) => !inside(p.left ?? p.found, p));
/** Completed calibrations of one instrument, oldest first. */
export const calibrations = (c, eq) => c.pointing(eq, 'calibration', 'equipment').filter((x) => x.status === 'completed').sort((a, b) => a.data.date.localeCompare(b.data.date) || a.id - b.id);
/** What the results say about the interval. list: [{ date, share, outcome }], oldest first. */
export function intervalAdvice(list, every) {
  if (!every || !list.length) return null;
  const last = list.slice(-3), l = list.filter((x) => x.share !== undefined), out = { every, advised: every, why: 'Fewer than three calibrations: keep the interval.' };
  if (l.length >= 3) { // straight line through the largest error at each calibration
    const x = l.map((p) => days(l[0].date, p.date)), y = l.map((p) => p.share), mx = sum(x) / x.length, my = sum(y) / y.length, sxx = sum(x, (v) => (v - mx) ** 2), slope = sxx ? sum(x.map((v, i) => (v - mx) * (y[i] - my))) / sxx : 0, at = my + slope * (x.at(-1) - mx);
    if (slope > 0 && at < 100) { const n = Math.round((100 - at) / slope); if (n < 3650) out.reaches = addDays(l.at(-1).date, n); }
  }
  if (last.at(-1).outcome === 'Fail') return { ...out, advised: Math.max(1, Math.floor(every / 2)), why: 'The last calibration failed: halve the interval.' };
  if (out.reaches && out.reaches < addMonths(l.at(-1).date, every)) return { ...out, advised: Math.max(1, Math.floor(every / 2)), why: 'At this drift the instrument leaves its tolerance before the next calibration.' };
  if (last.length < 3) return out;
  if (last.every((x) => x.outcome === 'Pass' && x.share <= 50)) return { ...out, advised: Math.max(every, Math.min(24, Math.round(every * 1.5))), why: 'Three passes in a row with less than half of the tolerance used: the interval can be longer.' };
  return { ...out, why: 'The results support the interval.' };
}
/** Smallest distance between a value and its limits. */
const margin = (l, min, max) => round(Math.min(...l.map((v) => Math.min(max === undefined ? Infinity : max - v, min === undefined ? Infinity : v - min))));
const compare = (gap, err) => (!Number.isFinite(gap) || !err ? undefined : gap < 0 ? 'A value is outside its limit' : gap > err ? `Closest value is ${gap} inside the limit, more than the error of ${err}` : `Closest value is only ${gap} inside the limit, the error was ${err}`);
/** Every result an instrument was used for between two dates. err: the largest error found. */
export function usesOf(c, eq, from, to, err) {
  const when = (d) => !!d && (!from || d >= from) && (!to || d <= to), out = [];
  for (const t of ['inspection', 'process_check']) for (const r of live(c.pointing(eq, t))) {
    const l = r.data.tests.filter((x) => x.instrument === eq); if (!l.length || !when(r.data.date)) continue;
    const gaps = l.filter((x) => x.min !== undefined || x.max !== undefined).flatMap((x) => { const v = readings(x.measured); return v.length ? [margin(v, x.min, x.max)] : []; });
    out.push({ record: r.id, date: r.data.date, lot: t === 'inspection' ? r.data.lot : lotOf(c, r.data.work_order)?.id, note: compare(Math.min(...gaps), err) });
  }
  for (const w of live(c.pointing(eq, 'work_order'))) {
    const l = w.data.operations.filter((o) => o.equipment === eq && when(o.date)); if (!l.length) continue;
    const v = l.filter((o) => o.value !== undefined && (o.min !== undefined || o.max !== undefined));
    out.push({ record: w.id, date: l.map((o) => o.date).sort().at(-1), lot: lotOf(c, w.id)?.id, note: compare(Math.min(...v.map((o) => margin([o.value], o.min, o.max))), err) });
  }
  for (const x of c.pointing(eq, 'calibration', 'standards')) if (x.status === 'completed' && when(x.data.date)) out.push({ record: x.id, date: x.data.date, note: 'Used as the standard in this calibration' });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.record - b.record);
}
/** What an assessment starts with. Decisions already made are kept. */
export function assessment(c, cal, old = []) {
  const eq = cal.data.equipment, before = calibrations(c, eq).filter((x) => x.id !== cal.id && x.data.date <= cal.data.date && yes(x.data.usable)).at(-1), bad = cal.data.points.filter((p) => p.result === 'Fail'), err = Math.max(...bad.map((p) => Math.abs(p.error)));
  return {
    from: before?.data.date, to: cal.data.date, error: bad.map((p) => `${p.what ? `${p.what} ` : ''}${p.nominal}: found ${p.found}, tolerance ±${p.tol}`).join('; '),
    uses: usesOf(c, eq, before?.data.date, cal.data.date, bad.length ? err : 0).map(({ record, lot, note }) => { const o = old.find((x) => x.record === record); return { record, lot, note, verdict: o?.verdict, reason: o?.reason }; }),
  };
}

/* ---------- maintenance ---------- */
/** The approved plans or procedures that name this equipment. */
export const plansFor = (c, type, eq) => c.pointing(eq, type, 'equipment').filter((p) => p.status === 'approved');
export const openOrders = (c, eq) => c.pointing(eq, 'maintenance_order', 'equipment').filter((o) => ['draft', 'working'].includes(o.status));
/** Failures and repair in the last year. */
export function reliability(c, eq, on) {
  const e = c.get(eq), since = [addDays(on, -365), e.data.installed].filter(Boolean).sort().at(-1), all = live(c.pointing(eq, 'maintenance_order', 'equipment')), at = (o) => o.data.failed ?? o.data.done ?? o.created_at.slice(0, 10);
  const bad = all.filter((o) => o.data.kind === 'Breakdown' && at(o) >= since), fixed = bad.filter((o) => o.data.downtime !== undefined), pm = all.filter((o) => o.data.kind === 'Preventive' && o.status === 'completed' && o.data.done >= since), span = Math.max(1, days(since, on)), down = sum(fixed, (o) => o.data.downtime);
  return { failures: bad.length, downtime: down, mtbf: bad.length ? Math.round(span / bad.length) : undefined, mttr: fixed.length ? one(down / fixed.length) : undefined, services: pm.length, ontime: pm.length ? Math.round((pm.filter((o) => o.data.done <= o.data.due).length / pm.length) * 100) : undefined, days: span };
}

/* ---------- one record ---------- */
export const VIEWS = ['equipment', 'qualification', 'facility', 'maintenance_plan', 'maintenance_order', 'equipment_check', 'calibration_plan', 'calibration', 'oot'];
const history = (l) => l.map((x) => ({ id: x.id, date: x.data.date, outcome: x.data.outcome, share: x.data.share, usable: x.data.usable, every: undefined }));
export function mntView(c, t, r, guards) {
  const v = standing(c, t, r, guards), d = r.data, eq = r.type === 'equipment' ? r : d.equipment && !Array.isArray(d.equipment) ? c.get(d.equipment) : null;
  const cal = eq && ['equipment', 'calibration'].includes(r.type) && yes(eq.data.calibrate) ? history(calibrations(c, eq.id)) : null;
  if (cal) Object.assign(v, { calibrations: cal, advice: intervalAdvice(cal, eq.data.cal_months) });
  if (['maintenance_plan', 'calibration_plan'].includes(r.type)) { const of = r.type === 'maintenance_plan' ? 'maintenance_order' : null; v.next_due = (d.equipment ?? []).map((id) => { const o = of && openOrders(c, id).find((x) => x.data.plan && same(c, x.data.plan, r.id)); return { equipment: id, order: o?.id, due: of ? o?.data.due : c.get(id).data.cal_due }; }); }
  if (r.type === 'calibration') v.oots = ids(live(c.pointing(r.id, 'oot', 'calibration')));
  if (r.type === 'oot') { v.ncs = ids(live(c.pointing(d.calibration, 'nc', 'source'))); v.waiting = (d.uses ?? []).filter((x) => !x.verdict).length; }
  if (r.type !== 'equipment') { if (eq) v.problem = instrumentProblem(c, eq.id, c.today) ?? null; return v; }
  const plans = plansFor(c, 'maintenance_plan', r.id), proc = plansFor(c, 'calibration_plan', r.id).at(-1), of = (type) => live(c.pointing(r.id, type, 'equipment')).sort((a, b) => b.id - a.id);
  return Object.assign(v, {
    today: c.today, problem: r.status === 'retired' ? `${r.number} ${r.title} is retired` : instrumentProblem(c, r.id, c.today) ?? null, plans: ids(plans), procedure: proc ? { id: proc.id, place: proc.data.place, points: proc.data.points.map(({ what, nominal, tol }) => ({ what, nominal, tol })) } : null, daily: plans.flatMap((p) => p.data.daily ?? []),
    orders: of('maintenance_order').map((o) => ({ id: o.id, kind: o.data.kind, due: o.data.due, done: o.data.done, downtime: o.data.downtime })), checks: ids(of('equipment_check')).slice(0, 30), qualifications: ids(of('qualification')), oots: ids(of('oot')), numbers: reliability(c, r.id, c.today),
    uses: usesOf(c, r.id, addDays(c.today, -365)).reverse().map(({ record, date, lot }) => ({ record, date, lot })),
  });
}
/** Ids a view mentions, so that the reader gets their names. */
export const mntIds = (v) => [...['plans', 'checks', 'qualifications', 'oots', 'ncs'].flatMap((k) => v[k] ?? []), v.procedure?.id, ...['calibrations', 'orders'].flatMap((k) => (v[k] ?? []).map((x) => x.id)), ...(v.uses ?? []).flatMap((x) => [x.record, x.lot]), ...(v.next_due ?? []).flatMap((x) => [x.equipment, x.order])].filter(Boolean);
/** The complete file of one piece of equipment. */
export function equipmentRecords(c, id) {
  const out = [id]; for (const [t, f] of [['qualification', 'equipment'], ['maintenance_plan', 'equipment'], ['calibration_plan', 'equipment'], ['calibration', 'equipment'], ['oot', 'equipment'], ['maintenance_order', 'equipment'], ['equipment_check', 'equipment']]) out.push(...ids(live(c.pointing(id, t, f))));
  return [...new Set(out)];
}

/* ---------- department home ---------- */
const count = (l) => Object.entries(l.reduce((o, k) => { if (k) o[k] = (o[k] ?? 0) + 1; return o; }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
/** brief(r): the record as the reader may see it. */
export function mntBoard(c, { today, brief = lite }) {
  const eqs = c.all('equipment').filter((e) => e.status !== 'retired'), used = eqs.filter((e) => e.status !== 'draft'), soon = addDays(today, 30), all = live(c.all('maintenance_order')), open = all.filter((o) => ['draft', 'working'].includes(o.status)), oots = c.all('oot').filter((x) => ['draft', 'review'].includes(x.status));
  const order = (o) => ({ ...brief(o), equipment: brief(c.get(o.data.equipment)), kind: o.data.kind, due: o.data.due, late: o.data.due < today, stopped: yes(o.data.stopped) }), cal = eqs.filter((e) => yes(e.data.calibrate));
  const calDue = cal.map((e) => { const h = history(calibrations(c, e.id)), p = plansFor(c, 'calibration_plan', e.id).at(-1); return { ...brief(e), kind: e.data.kind, due: e.data.cal_due, every: e.data.cal_months, late: !e.data.cal_due || past(e.data.cal_due, today), soon: !!e.data.cal_due && e.data.cal_due <= soon, share: h.at(-1)?.share, place: p?.data.place, procedure: !!p, points: p?.data.points.map(({ what, nominal, tol }) => ({ what, nominal, tol })), advice: intervalAdvice(h, e.data.cal_months) }; }).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
  const broken = all.filter((o) => o.data.kind === 'Breakdown' && (o.data.failed ?? o.created_at.slice(0, 10)) >= addDays(today, -365)), planned = open.filter((o) => o.data.plan && o.data.due > soon), wo = open.filter((o) => !o.data.plan || o.data.due <= soon);
  return {
    today, loop: [{ label: 'Requested', note: 'Due within 30 days', n: wo.filter((o) => o.status === 'draft').length, go: 't-maintenance_order' }, { label: 'At work', note: 'Work started', n: open.filter((o) => o.status === 'working').length, go: 't-maintenance_order' }, { label: 'Out of service', note: 'Cannot be used', n: used.filter((e) => e.status === 'out').length, go: 't-equipment' }, { label: 'Calibrate', note: 'Due within 30 days', n: calDue.filter((e) => e.late || e.soon).length, go: 't-calibration' }, { label: 'Assess', note: 'Out of tolerance', n: oots.length, go: 't-oot' }],
    blocked: used.map((e) => ({ ...brief(e), place: e.data.location, why: e.status === 'out' ? e.data.hold ?? openOrders(c, e.id).filter((o) => yes(o.data.stopped)).map((o) => `${o.number} ${o.title}`)[0] ?? 'Taken out of service' : instrumentProblem(c, e.id, today)?.replace(`${e.number} ${e.title} is `, '') })).filter((x) => x.why), register: eqs.map((e) => ({ ...brief(e), serial: e.data.serial, kind: e.data.kind, place: e.data.location, cal: e.data.cal_due, pm: e.data.pm_due, problem: e.status === 'draft' ? null : instrumentProblem(c, e.id, today) ?? null })),
    orders: wo.map(order).sort((a, b) => b.stopped - a.stopped || a.due.localeCompare(b.due)), planned: planned.map(order).sort((a, b) => a.due.localeCompare(b.due)), noplan: used.filter((e) => ['Production', 'Utility'].includes(e.data.kind) && !plansFor(c, 'maintenance_plan', e.id).length).map((e) => ({ ...brief(e), place: e.data.location })),
    calibrate: calDue, oots: oots.map((x) => ({ ...brief(x), due: x.data.due, late: past(x.data.due, today), uses: (x.data.uses ?? []).length, open: (x.data.uses ?? []).filter((u) => !u.verdict).length })),
    reliability: used.map((e) => ({ ...brief(e), ...reliability(c, e.id, today) })).filter((x) => x.failures || x.services).sort((a, b) => b.downtime - a.downtime || b.failures - a.failures), causes: count(broken.map((o) => o.data.cause)), months: months(today, 6).map((m) => { const l = broken.filter((o) => (o.data.failed ?? o.created_at).startsWith(m)); return { month: m, failures: l.length, downtime: sum(l, (o) => o.data.downtime) }; }),
    facilities: c.all('facility').filter((f) => ['draft', 'review', 'approved'].includes(f.status)).map((f) => ({ ...brief(f), kind: f.data.kind, next: f.data.next, late: past(f.data.next, today), soon: f.data.next <= addDays(today, 60) })).sort((a, b) => a.next.localeCompare(b.next)),
  };
}

/* ---------- printable tables ---------- */
export function mntReport(kind, c, { today, state, typeName, ref }, id) {
  const name = (x) => { const r = x && ref(x); return r ? `${r.number} ${r.title}` : ''; }, eqs = c.all('equipment').filter((e) => !['retired', 'draft'].includes(e.status));
  if (kind === 'due') { const l = [...eqs.filter((e) => yes(e.data.calibrate)).map((e) => ({ e, what: 'Calibration', due: e.data.cal_due ?? '' })), ...c.all('maintenance_order').filter((o) => ['draft', 'working'].includes(o.status)).map((o) => ({ e: c.get(o.data.equipment), what: `${o.number} ${o.title}`, due: o.data.due })), ...c.all('facility', 'approved').map((f) => ({ e: f, what: 'Requalification', due: f.data.next }))].sort((a, b) => a.due.localeCompare(b.due)); return { title: 'Calibration and maintenance due', note: `${l.length} due dates, ${l.filter((x) => x.due < today).length} overdue on ${today}.`, rows: [['Due', 'Overdue', 'Equipment', 'Serial', 'Location', 'What'], ...l.map((x) => [x.due || 'never done', x.due < today ? 'Yes' : '', `${x.e.number} ${x.e.title}`, x.e.data.serial ?? '', x.e.data.location ?? '', x.what])] }; }
  if (kind === 'reliability') return { title: 'Equipment reliability', note: `Last 12 months up to ${today}. Days between failures are calendar days.`, rows: [['Equipment', 'Location', 'Failures', 'Downtime h', 'Days between failures', 'Hours per repair', 'Services done', 'Services on time %', 'Status'], ...eqs.map((e) => { const x = reliability(c, e.id, today); return [`${e.number} ${e.title}`, e.data.location, x.failures, x.downtime, x.mtbf ?? '', x.mttr ?? '', x.services, x.ontime ?? '', state(e)]; })] };
  if (kind === 'equipment') { const r = c.get(id); return { title: `Equipment file: ${r.title}`, number: r.number, note: `Serial ${r.data.serial}, ${r.data.location}. ${r.status === 'retired' ? 'Retired.' : instrumentProblem(c, id, today) ?? `Usable on ${today}.`}`, rows: [['Kind', 'Number', 'Revision', 'Title', 'Date', 'Status'], ...equipmentRecords(c, id).map((x) => { const q = ref(x), d = c.get(x).data; return [typeName(q.type), q.number, q.rev, q.title === name(id) ? '' : q.title, d.date ?? d.done ?? d.due ?? c.get(x).created_at.slice(0, 10), state(q)]; })] }; }
}
