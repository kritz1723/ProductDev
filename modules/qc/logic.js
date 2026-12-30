// Quality Control: judging readings, sampling levels, control charts and gauge studies. Runs on the server and in the browser demo.
import { addDays, round } from '../../shared/calc.js';
import { instrumentProblem, lite, past, standing, yes } from '../../shared/checks.js';
import { capability, samplingPlan } from '../../shared/sampling.js';

const ids = (l) => l.map((x) => x.id), live = (l) => l.filter((r) => r.status !== 'void'), decided = (r) => ['accepted', 'rejected'].includes(r.status);
/** Numbers in a measured cell: "5.01 5.00 4.99". Anything else is a remark, judged by the inspector. */
export function readings(v) { const l = String(v ?? '').trim().split(/[\s;]+/).filter(Boolean), n = l.map(Number); return l.length && n.every(Number.isFinite) ? n : []; }
/** Sets Pass or Fail where the limits decide it. */
export function judge(tests) {
  for (const t of tests ?? []) if (t.min !== undefined || t.max !== undefined) { const l = readings(t.measured); if (l.length) t.result = l.every((n) => (t.min === undefined || n >= t.min) && (t.max === undefined || n <= t.max)) ? 'Pass' : 'Fail'; }
}
export function sampleFor(plan, qty, tightened) {
  const whole = Math.max(1, Math.ceil(qty)), d = plan.data;
  if (d.sampling === '100 %') return { sample: whole, accept: 0 };
  if (d.sampling === 'Fixed sample') return { sample: Math.min(d.fixed, whole), accept: 0 };
  return samplingPlan(whole, d.aql, tightened);
}

/* ---------- switching between normal and tightened inspection ---------- */
export const supplierOf = (c, lot) => { const g = lot.data.source && c.get(lot.data.source); return g?.type === 'grn' ? c.get(g.data.po).data.supplier : null; };
/** Lots of the same item, stage and supplier, in order. Repeat inspections do not count. */
const history = (c, lot, stage) => { const who = supplierOf(c, lot); return c.pointing(lot.data.item, 'lot', 'item').filter((l) => supplierOf(c, l) === who).flatMap((l) => c.pointing(l.id, 'inspection', 'lot')).filter((i) => i.data.stage === stage && decided(i)).sort((a, b) => a.id - b.id); };
/** ISO 2859-1: tightened after 2 rejected lots in 5 or fewer, back after 5 accepted in a row, stop after 5 rejected while tightened. results: true for each accepted lot. */
export function severity(results) {
  let state = 'Normal', run = [], bad = 0;
  for (const ok of results) {
    if (state === 'Stop') break; run.push(ok);
    if (state === 'Normal') { if (run.slice(-5).filter((x) => !x).length >= 2) { state = 'Tightened'; run = []; bad = 0; } }
    else { if (!ok) bad++; if (bad >= 5) state = 'Stop'; else if (run.length >= 5 && run.slice(-5).every(Boolean)) { state = 'Normal'; run = []; } }
  }
  return state;
}
export const levelOf = (c, lot, stage) => severity(history(c, lot, stage).map((i) => i.status === 'accepted'));

/* ---------- control charts ---------- */
/** Points that a process in control would hardly show. */
export function signals(values) {
  const c = capability(values); if (!c || values.length < 8 || !c.within) return [];
  const z = values.map((v) => (v - c.mean) / c.within), out = new Map(), hit = (i, why) => { if (!out.has(i)) out.set(i, why); };
  z.forEach((x, i) => {
    if (Math.abs(x) > 3) hit(i, 'outside the control limits');
    const last = (n) => (i >= n - 1 ? z.slice(i - n + 1, i + 1) : []);
    if (last(3).length && [1, -1].some((s) => last(3).filter((y) => y * s > 2).length >= 2 && x * s > 2)) hit(i, 'two of three points near a limit');
    if (last(9).length && [1, -1].some((s) => last(9).every((y) => y * s > 0))) hit(i, 'nine points on one side of the mean');
    const six = last(6); if (six.length && [1, -1].some((s) => six.every((y, k) => !k || (y - six[k - 1]) * s > 0))) hit(i, 'six points rising or falling');
  });
  return [...out].map(([i, why]) => ({ i, why }));
}
/** Every measured characteristic with its readings in time order. */
export function series(c, only) {
  const all = new Map();
  for (const r of [...c.all('inspection'), ...c.all('process_check')].filter(decided).sort((a, b) => (a.data.date ?? '').localeCompare(b.data.date ?? '') || a.id - b.id)) {
    const item = r.type === 'inspection' ? c.get(r.data.lot).data.item : c.get(c.get(r.data.work_order).data.bom).data.item; if (only && item !== only) continue;
    for (const t of r.data.tests ?? []) { const l = t.min !== undefined || t.max !== undefined ? readings(t.measured) : []; if (!l.length) continue;
      const key = `${item}|${t.characteristic}`, s = all.get(key) ?? { key, item, characteristic: t.characteristic, points: [] }; Object.assign(s, { min: t.min, max: t.max, spec: t.spec }); l.forEach((v) => s.points.push({ v, id: r.id })); all.set(key, s); }
  }
  return [...all.values()].map((s) => { const points = s.points.slice(-100), v = points.map((p) => p.v), k = capability(v, s.min ?? NaN, s.max ?? NaN); return { ...s, points, n: s.points.length, stats: k, signals: signals(v) }; });
}

/* ---------- gauge study ---------- */
const K1 = { 2: 0.8862, 3: 0.5908 }, K2 = { 2: 0.7071, 3: 0.5231 }, K3 = { 2: 0.7071, 3: 0.5231, 4: 0.4467, 5: 0.403, 6: 0.3742, 7: 0.3534, 8: 0.3375, 9: 0.3249, 10: 0.3146 };
/** Average and range method. rows: { who, part, t1, t2, t3 }. Returns what is wrong, or the shares of the study variation in %. */
export function gaugeStudy(rows) {
  const full = (rows ?? []).filter((r) => r.who && r.part && Number.isFinite(r.t1) && Number.isFinite(r.t2)), who = [...new Set(full.map((r) => r.who.trim()))], parts = [...new Set(full.map((r) => String(r.part).trim()))];
  if (!K2[who.length]) return { problem: 'Two or three inspectors are needed' }; if (!K3[parts.length]) return { problem: 'Two to ten parts are needed, ten are best' };
  if (full.length !== who.length * parts.length || new Set(full.map((r) => `${r.who.trim()}|${String(r.part).trim()}`)).size !== full.length) return { problem: 'Every inspector has to measure every part once per trial' };
  const third = full.filter((r) => Number.isFinite(r.t3)).length; if (third && third !== full.length) return { problem: 'The third trial has to be there for every part, or for none' };
  const n = third ? 3 : 2, val = (r) => (third ? [r.t1, r.t2, r.t3] : [r.t1, r.t2]), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, span = (l) => Math.max(...l) - Math.min(...l);
  const ev = mean(full.map((r) => span(val(r)))) * K1[n], diff = span(who.map((w) => mean(full.filter((r) => r.who.trim() === w).flatMap(val)))), av = Math.sqrt(Math.max(0, (diff * K2[who.length]) ** 2 - ev ** 2 / (parts.length * n)));
  const pv = span(parts.map((p) => mean(full.filter((r) => String(r.part).trim() === p).flatMap(val)))) * K3[parts.length], grr = Math.hypot(ev, av), tv = Math.hypot(grr, pv); if (!tv) return { problem: 'All readings are the same' };
  const share = (x) => Math.round((x / tv) * 1000) / 10; return { grr: share(grr), ev: share(ev), av: share(av), pv: share(pv), ndc: grr ? Math.floor((1.41 * pv) / grr) : undefined };
}
export const gaugeVerdict = (grr) => (grr === undefined ? undefined : grr <= 10 ? 'good' : grr <= 30 ? 'limited' : 'bad');

/* ---------- one record ---------- */
export const VIEWS = ['inspection', 'process_check', 'retest', 'certificate', 'retained_sample', 'inspection_plan', 'test_method'];
/** The amount a sample is taken from. */
const amount = (c, r) => (r.type === 'inspection' ? c.get(r.data.lot).data.qty ?? 0 : c.get(r.data.work_order).data.qty);
export function qcView(c, t, r, guards) {
  const v = standing(c, t, r, guards), d = r.data;
  if (r.type === 'test_method') return Object.assign(v, { study: d.kind === 'Gauge R&R' && d.readings?.length ? gaugeStudy(d.readings) : null });
  if (r.type === 'inspection_plan') return Object.assign(v, { uses: ids([...c.pointing(r.id, 'inspection', 'plan'), ...c.pointing(r.id, 'process_check', 'plan')].filter((x) => x.status !== 'void')).slice(-50).reverse(), charts: series(c, d.item).filter((s) => (d.characteristics ?? []).some((x) => x.characteristic === s.characteristic)) });
  if (!['inspection', 'process_check'].includes(r.type)) return v;
  const plan = d.plan && c.get(d.plan), item = r.type === 'inspection' ? c.get(d.lot).data.item : c.get(c.get(d.work_order).data.bom).data.item, lots = r.type === 'inspection' ? c.pointing(item, 'lot', 'item').flatMap((l) => c.pointing(l.id, 'inspection', 'lot')).filter((x) => x.data.stage === d.stage) : c.all('process_check').filter((x) => x.data.name === d.name && c.get(c.get(x.data.work_order).data.bom).data.item === item);
  return Object.assign(v, {
    item, plan: plan ? { ...sampleFor(plan, amount(c, r), d.severity === 'Tightened'), of: amount(c, r), sampling: plan.data.sampling, aql: plan.data.aql } : null, level: r.type === 'inspection' ? d.severity ?? null : null,
    tools: [...new Set((d.tests ?? []).map((x) => x.instrument).filter(Boolean))].map((id) => ({ id, due: c.get(id).data.cal_due, problem: v.closed ? null : instrumentProblem(c, id, d.date ?? c.today) ?? null })),
    failed: (d.tests ?? []).filter((x) => x.result === 'Fail').map((x) => ({ characteristic: x.characteristic, spec: x.spec, measured: x.measured })), retests: ids(live(c.pointing(r.id, 'retest', 'result'))), ncs: ids(live(c.pointing(r.id, 'nc', 'source'))),
    before: lots.filter((x) => x.id !== r.id && decided(x)).sort((a, b) => b.id - a.id).slice(0, 30).map((x) => x.id), charts: series(c, item).filter((s) => (d.tests ?? []).some((x) => x.characteristic === s.characteristic)),
  });
}
export const qcIds = (v) => [...['retests', 'ncs', 'before', 'uses'].flatMap((k) => v[k] ?? []), v.item, ...(v.tools ?? []).map((x) => x.id), ...(v.charts ?? []).flatMap((s) => [s.item, ...s.points.map((p) => p.id)])].filter(Boolean);

/* ---------- department home ---------- */
export function qcBoard(c, { today, brief = lite }) {
  const age = (r) => Math.round((Date.parse(today) - Date.parse(r.created_at.slice(0, 10))) / 864e5), ins = live(c.all('inspection')), checks = live(c.all('process_check')), year = addDays(today, -365), at = (r) => r.data.date ?? r.created_at.slice(0, 10);
  const open = [...ins, ...checks].filter((r) => r.status === 'draft').sort((a, b) => a.id - b.id), failed = [...ins, ...checks].filter((r) => r.status === 'rejected' && at(r) >= addDays(today, -30)), retests = c.all('retest').filter((r) => ['draft', 'review'].includes(r.status));
  const groups = new Map(); for (const i of ins.filter((x) => decided(x) && x.data.stage !== 'Re-inspection' && at(x) >= year)) { const lot = c.get(i.data.lot), who = supplierOf(c, lot), key = `${lot.data.item}|${i.data.stage}|${who}`, g = groups.get(key) ?? { item: brief(c.get(lot.data.item)), stage: i.data.stage, supplier: who && brief(c.get(who)), lots: 0, ok: 0, level: levelOf(c, lot, i.data.stage) }; g.lots++; g.ok += i.status === 'accepted'; groups.set(key, g); }
  const bad = {}; for (const r of [...ins, ...checks].filter((x) => at(x) >= year)) for (const t of r.data.tests ?? []) if (t.result === 'Fail') bad[t.characteristic] = (bad[t.characteristic] ?? 0) + 1;
  const sold = c.all('lot', 'released').filter((l) => l.data.source && c.get(l.data.source).type === 'work_order' && l.data.qty >= 0 && !live(c.pointing(l.id, 'certificate', 'lot')).length);
  const tools = c.all('equipment').filter((x) => yes(x.data.calibrate) && ['active', 'out'].includes(x.status)).map((x) => ({ ...brief(x), due: x.data.cal_due, place: x.data.location, problem: instrumentProblem(c, x.id, today) ?? null, soon: !!x.data.cal_due && x.data.cal_due <= addDays(today, 30) })).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
  return {
    loop: [{ label: 'Incoming', note: 'Deliveries to inspect', n: open.filter((r) => r.data.stage === 'Incoming').length, go: 't-inspection' }, { label: 'In process', note: 'Checks on the line', n: open.filter((r) => r.type === 'process_check').length, go: 't-process_check' }, { label: 'Final', note: 'Batches to inspect', n: open.filter((r) => ['Final', 'Re-inspection'].includes(r.data.stage)).length, go: 't-inspection' }, { label: 'Failed', note: 'In the last 30 days', n: failed.length, go: 't-inspection' }, { label: 'Investigate', note: 'Failed results open', n: retests.length, go: 't-retest' }],
    queue: open.map((r) => { const l = r.type === 'inspection' ? c.get(r.data.lot) : null; return { ...brief(r), stage: r.type === 'inspection' ? r.data.stage : r.data.kind, age: age(r), sample: r.data.sample, qty: l ? l.data.qty : c.get(r.data.work_order).data.qty, tight: r.data.severity === 'Tightened', failed: (r.data.tests ?? []).filter((t) => t.result === 'Fail').length }; }),
    failed: failed.map((r) => ({ ...brief(r), date: at(r), what: (r.data.tests ?? []).filter((t) => t.result === 'Fail').map((t) => t.characteristic).join(', ') })).reverse(), retests: retests.map((r) => ({ ...brief(r), age: age(r) })),
    series: series(c).map((s) => ({ ...s, item: brief(c.get(s.item)), points: s.points.map((p) => ({ v: p.v, id: p.id, n: c.get(p.id).number })) })).sort((a, b) => b.signals.length - a.signals.length || (a.stats?.cpk ?? 99) - (b.stats?.cpk ?? 99)),
    acceptance: [...groups.values()].sort((a, b) => a.ok / a.lots - b.ok / b.lots), failures: Object.entries(bad).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value), tools,
    samples: c.all('retained_sample', 'kept').map((s) => ({ ...brief(s), place: s.data.place, qty: s.data.qty, until: s.data.keep_until, over: past(s.data.keep_until, today) })).sort((a, b) => a.until.localeCompare(b.until)), certify: sold.map((l) => ({ ...brief(l), qty: l.data.qty })),
    studies: c.all('test_method').filter((m) => ['draft', 'review', 'approved'].includes(m.status)).map((m) => ({ ...brief(m), grr: m.data.grr, kind: m.data.kind })),
  };
}

/* ---------- printable tables ---------- */
export function qcReport(kind, c, { today, state, ref }) {
  const one = (x) => { const r = x && ref(x); return r ? `${r.number} ${r.title}` : ''; };
  if (kind === 'results') { const l = [...live(c.all('inspection')), ...live(c.all('process_check'))]; return { title: 'Inspections and checks', note: `${l.length} records on ${today}, ${l.filter((r) => r.status === 'rejected').length} rejected.`, rows: [['Record', 'Subject', 'Stage', 'Level', 'Sample', 'Defective', 'Failed', 'Date', 'Decision'], ...l.map((r) => [r.number, r.title, r.data.stage ?? r.data.kind, r.data.severity ?? '', r.data.sample ?? '', r.data.defects ?? '', (r.data.tests ?? []).filter((t) => t.result === 'Fail').map((t) => t.characteristic).join(', '), r.data.date ?? '', state(r)])] }; }
  if (kind === 'capability') { const l = series(c), f = (x) => (x === null || x === undefined ? '' : round(Math.round(x * 1000) / 1000)); return { title: 'Process capability', note: `Measured characteristics on ${today}. The last 100 readings of each.`, rows: [['Item', 'Characteristic', 'Specification', 'Readings', 'Mean', 'Cp', 'Cpk', 'Ppk', 'Signals'], ...l.map((s) => [one(s.item), s.characteristic, s.spec, s.n, f(s.stats?.mean), f(s.stats?.cp), f(s.stats?.cpk), f(s.stats?.ppk), [...new Set(s.signals.map((x) => x.why))].join(', ')])] }; }
  if (kind === 'instruments') { const l = c.all('equipment').filter((x) => yes(x.data.calibrate) && x.status !== 'retired').sort((a, b) => (a.data.cal_due ?? '').localeCompare(b.data.cal_due ?? '')); return { title: 'Measuring equipment', note: `${l.length} instruments, ${l.filter((x) => instrumentProblem(c, x.id, today)).length} not usable on ${today}.`, rows: [['Instrument', 'Name', 'Serial', 'Location', 'Every (months)', 'Calibration due', 'Status'], ...l.map((x) => [x.number, x.title, x.data.serial, x.data.location, x.data.cal_months ?? '', x.data.cal_due ?? 'never done', state(x)])] }; }
}
