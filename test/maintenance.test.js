import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { today, addDays, addMonths } from '../server/util.js'; import { routes } from '../server/api.js'; import { makePrinter } from '../server/print.js';
import { intervalAdvice, judgePoints, stillOut } from '../modules/maintenance/logic.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'mnt-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today();
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment }), last = (t) => e.all(t).at(-1), eq = (s) => e.all('equipment').find((x) => x.data.serial === s);
const refuses = (fn, re) => assert.throws(fn, (x) => { const m = [x.message, ...(x.problems ?? [])].join(' | '); assert.match(m, re); return true; });
const call = (path, user = B) => { for (const r of routes) { const m = r.method === 'GET' && r.re.exec(path); if (m) return r.fn({ e, user, params: m.groups ?? {}, query: {} }); } };
const HAND = { by: 'x', work: 'w', requalify: 'No', c_clean: 'Yes', c_test: 'Yes' }, orders = (q) => e.pointing(q.id, 'maintenance_order', 'equipment').filter((o) => o.status === 'draft');

test('points are judged against the tolerance, exactly at the limit is inside', () => {
  const d = { points: [{ nominal: 10, tol: 0.03, found: 10.03, u: 0.01 }, { nominal: 50, tol: 0.03, found: 49.96, left: 50.01 }] }; judgePoints(d);
  assert.deepEqual(d.points.map((p) => [p.error, p.result]), [[0.03, 'Pass'], [-0.04, 'Fail']]); assert.deepEqual([d.outcome, d.share, d.ratio], ['Fail', 133.3, 3]); assert.equal(stillOut(d).length, 0);
  delete d.points[1].found; judgePoints(d); assert.equal(d.outcome, undefined); assert.equal(d.points[1].result, undefined);
});
test('interval advice: keep, extend, shorten, and shorten on drift', () => {
  const l = (...s) => s.map((share, i) => ({ date: addMonths('2023-01-10', i * 12), share, outcome: share > 100 ? 'Fail' : 'Pass' }));
  assert.equal(intervalAdvice(l(10, 20), 12).advised, 12); assert.equal(intervalAdvice(l(10, 20, 15), 12).advised, 18); assert.equal(intervalAdvice(l(10, 20, 120), 12).advised, 6); assert.equal(intervalAdvice(l(10, 50, 90), 12).advised, 6); assert.equal(intervalAdvice(l(60, 61, 60), 12).advised, 12); assert.equal(intervalAdvice(l(5, 5, 5), 36).advised, 36);
});
test('an approved plan opens its orders, and each completed service opens the next', () => {
  const q = eq('AB-01'), p = e.create(A, 'maintenance_plan', { title: 'Bench care', equipment: [q.id], months: 2, start: T, tasks: [{ task: 'Check the lamp', limit: 'Bright' }] }); go(p, 'submit', A); go(p, 'approve');
  const o = orders(q).find((x) => x.data.plan); assert.deepEqual([o.data.due, o.data.tasks.length, e.get(q.id).data.pm_due], [T, 1, T]);
  e.update(A, o.id, { ...HAND, done: T }); refuses(() => go(o, 'complete', A), /Check the lamp: no result/); e.update(A, o.id, { tasks: [{ ...o.data.tasks[0], result: 'Pass' }] }); go(o, 'complete', A);
  const next = orders(q).filter((x) => x.data.plan); assert.deepEqual(next.map((x) => x.data.due), [addMonths(T, 2)]); assert.equal(e.get(q.id).data.pm_due, addMonths(T, 2));
  const r = go(p, 'revise', A); e.update(A, r.id, { tasks: [{ task: 'Check the lamp', limit: 'Bright' }, { task: 'Clean', limit: 'No dust' }] }); go(r, 'submit', A); go(r, 'approve'); assert.deepEqual(orders(q).filter((x) => x.data.plan).map((x) => [x.id, x.data.tasks.length]), [[next[0].id, 2]]);
  go(next[0], 'void', A); assert.equal(orders(q).filter((x) => x.data.plan)[0].data.due, addMonths(addMonths(T, 2), 2)); go(r, 'obsolete'); assert.equal(orders(q).filter((x) => x.data.plan).length, 0); assert.equal(e.get(q.id).data.pm_due, undefined);
});
test('a failed check before use stops the equipment until it is repaired', () => {
  const q = eq('LP-01'), o = orders(q).find((x) => x.data.kind === 'Breakdown'); assert.equal(q.status, 'out'); assert.equal(o.data.stopped, 'Yes'); refuses(() => go(q, 'activate'), /is not completed/);
  e.update(A, o.id, { ...HAND, done: T }); refuses(() => go(o, 'complete', A), /Downtime.*Cause/); e.update(A, o.id, { downtime: 1, cause: 'Wear', c_clean: 'No' }); refuses(() => go(o, 'complete', A), /clean the area/); e.update(A, o.id, { c_clean: 'Yes' }); go(o, 'complete', A); assert.equal(go(q, 'activate').status, 'active');
});
test('after a repair that needs it, only a calibration or qualification lifts the hold', () => {
  const q = eq('AC-01'), o = e.create(A, 'maintenance_order', { title: 'New motor', equipment: q.id, kind: 'Modification', due: T, ...HAND, done: T, requalify: 'Yes' }); go(o, 'complete', A); assert.equal(e.get(q.id).status, 'out'); refuses(() => go(q, 'activate'), /Repaired in MNT/);
  const k = e.create(A, 'qualification', { equipment: q.id, reason: 'Repaired', date: T, use: 'u', conclusion: 'c', tests: [{ stage: 'Operation (OQ)', test: 'Pressure', criterion: '6 bar', result: 'Fail' }] }); refuses(() => go(k, 'submit', A), /Pressure: failed/);
  e.update(A, k.id, { tests: [{ stage: 'Operation (OQ)', test: 'Pressure', criterion: '6 bar', result: 'Pass' }] }); go(k, 'submit', A); go(k, 'approve'); assert.equal(go(q, 'activate').status, 'active');
});
test('calibration needs its procedure, valid standards, and values that support "usable"', () => {
  const q = eq('DC-02'), base = { equipment: q.id, date: T, place: 'Own lab', by: 'l', standard: 's', usable: 'Yes' }, c = e.create(A, 'calibration', base); e.runTool(A, c.id, 'points');
  assert.deepEqual(e.get(c.id).data.points.map((p) => [p.nominal, p.tol, p.found]), [[10, 0.03, undefined], [50, 0.03, undefined], [100, 0.03, undefined]]); refuses(() => go(c, 'complete', A), /Name the standards.*as-found value is missing/);
  const pts = (...f) => [10, 50, 100].map((nominal, i) => ({ nominal, tol: 0.03, found: f[i] })); e.update(A, c.id, { standards: [q.id], points: pts(10, 50, 100) }); refuses(() => go(c, 'complete', A), /its own standard/);
  e.update(A, c.id, { standards: [eq('GB-01').id], points: pts(10, 50, 100).slice(1) }); refuses(() => go(c, 'complete', A), /10 ±0.03 from CPL-\d+ is missing/); e.update(A, c.id, { points: pts(10, 50, 100.1) }); refuses(() => go(c, 'complete', A), /still outside.*done at once/);
  e.update(A, c.id, { points: pts(10, 50, 100.01), new_months: 9 }); refuses(() => go(c, 'complete', A), /why the interval/); e.update(A, c.id, { new_why: 'It drifts' }); go(c, 'complete', A); assert.deepEqual([e.get(q.id).data.cal_months, e.get(q.id).data.cal_due], [9, addMonths(T, 9)]);
});
test('an out-of-tolerance instrument: earlier results are found, decided, and the lots follow', () => {
  const o = e.all('oot')[0], lot = e.all('lot').find((l) => l.data.lot_no === 'FS100-25-012'); assert.equal(o.data.uses.length, 1); assert.equal(o.data.uses[0].lot, lot.id); assert.match(o.data.uses[0].note, /only 0.04 inside the limit, the error was 0.07/); assert.equal(lot.status, 'released');
  const nc = e.pointing(o.data.calibration, 'nc', 'source')[0]; e.update(A, nc.id, { evaluation: 'e', category: 'Other', disposition: 'Use as is (concession)', justification: 'j', capa_needed: 'No' });
  const v = call(`/api/record/${o.id}`); assert.equal(v.mnt.waiting, 1); refuses(() => go(o, 'submit', A), /Conclusion/); e.update(A, o.id, { conclusion: 'c' }); refuses(() => go(o, 'submit', A), /no decision/);
  e.update(A, o.id, { uses: [{ ...o.data.uses[0], verdict: 'Inspect again', reason: 'Close to the limit' }] }); e.runTool(A, o.id, 'find'); assert.equal(e.get(o.id).data.uses[0].verdict, 'Inspect again');
  go(o, 'submit', A); refuses(() => go(eq('TD-02'), 'retire'), /not decided yet/); go(o, 'approve'); assert.equal(e.get(lot.id).status, 'quarantine'); const i = last('inspection'); assert.deepEqual([i.data.lot, i.data.stage], [lot.id, 'Re-inspection']);
});
test('"Affected" puts the lot on hold with its own nonconformity, and closing waits for the assessment', () => {
  const q = eq('FA-01'), c = e.create(A, 'calibration', { equipment: q.id, date: T, place: 'Outside lab', by: 'l', certificate: 'c', standard: 's', points: [{ nominal: 100, tol: 1, found: 108 }], usable: 'No', impact: 'Taken out' }); go(c, 'complete', A); const o = last('oot'), nc = last('nc'); assert.equal(e.get(q.id).status, 'out'); assert.equal(e.get(q.id).data.cal_due, undefined); assert.equal(o.data.from, addDays(T, -40)); assert.ok(o.data.uses.length > 0);
  e.update(A, nc.id, { evaluation: 'e', disposition: 'No product affected', justification: 'j', capa_needed: 'No' }); const use = o.data.uses.find((u) => u.lot && e.get(u.lot).status === 'released' && e.get(u.lot).data.qty > 0);
  go(nc, 'dispose'); e.update(A, nc.id, { closure: 'c' }); refuses(() => go(nc, 'close'), /not assessed yet/);
  e.update(A, o.id, { conclusion: 'c', uses: o.data.uses.map((u) => ({ ...u, verdict: u === use ? 'Affected' : 'Not affected', reason: 'r' })) }); go(o, 'submit', A); go(o, 'approve'); assert.equal(e.get(use.lot).status, 'hold'); assert.equal(last('nc').data.lot, use.lot);
});
test('a wrong reference standard puts the instruments calibrated with it on hold', () => {
  const q = eq('TT-01'), td = eq('TD-01'), c = e.create(A, 'calibration', { equipment: q.id, date: T, place: 'Outside lab', by: 'l', certificate: 'c', standard: 's', points: [{ nominal: 2, tol: 0.02, found: 2.1, left: 2 }], usable: 'Yes', impact: 'Adjusted' }); go(c, 'complete', A);
  const o = last('oot'); assert.ok(o.data.uses.every((u) => e.get(u.record).type === 'calibration')); assert.ok(o.data.uses.some((u) => e.get(u.record).data.equipment === td.id));
  e.update(A, o.id, { conclusion: 'c', uses: o.data.uses.map((u) => ({ ...u, verdict: e.get(u.record).data.equipment === td.id ? 'Affected' : 'Not affected', reason: 'r' })) }); go(o, 'submit', A); go(o, 'approve'); assert.equal(e.get(td.id).status, 'out'); assert.equal(e.get(eq('TD-02').id).status, 'active'); refuses(() => go(td, 'activate'), /wrong standard/);
});
test('a breakdown in the shift log opens one repair order', () => {
  const q = eq('AB-01'), n = () => orders(q).filter((o) => o.data.kind === 'Breakdown').length; assert.equal(n(), 1); go(orders(q).find((o) => o.data.kind === 'Breakdown'), 'void', A);
  const s = () => { const l = e.create(A, 'shift_log', { ...Object.fromEntries(['line', 'shift', 'date', 'lead', 'planned_min', 'ideal_s', 'good', 'scrap'].map((k) => [k, e.all('shift_log')[0].data[k]])), stops: [{ reason: 'Breakdown', minutes: 10, equipment: q.id, note: 'Lamp out' }] }); go(l, 'complete', A); }; s(); s(); assert.equal(n(), 1); assert.equal(orders(q).find((o) => o.data.kind === 'Breakdown').title, 'Lamp out');
});
test('overdue maintenance stops equipment only where it is asked for', () => {
  const q = e.create(A, 'equipment', { name: 'Press', serial: 'P-1', kind: 'Production', location: 'l', calibrate: 'No', pm_stop: 'Yes', product_effect: 'x' }), p = e.create(A, 'maintenance_plan', { title: 'Press care', equipment: [q.id], months: 1, start: addDays(T, -1), tasks: [{ task: 'a', limit: 'b' }] }); go(p, 'submit', A); go(p, 'approve'); go(q, 'activate'); assert.match(call(`/api/record/${q.id}`).mnt.problem, /overdue for maintenance/);
  go(q, 'retire'); assert.equal(orders(q).length, 0);
});
test('department home, reports and equipment file respect the role', async () => {
  const b = call('/api/maintenance'); assert.equal(b.loop.length, 5); assert.ok(b.reliability.length); refuses(() => call('/api/maintenance', { ...B, roles: {}, caps: [], can: {}, admin: false }), /does not include/);
  const pr = makePrinter(e); for (const k of ['mnt_due', 'mnt_reliability']) assert.ok(pr.report(B, k, { format: 'csv' }).data.length > 100); const f = pr.report(B, `equipment_${eq('TD-02').id}`, { format: 'zip' }); assert.equal(f.type, 'application/zip'); assert.ok(f.data.length > 5000); refuses(() => pr.report(B, `equipment_${e.all('nc')[0].id}`, {}), /Unknown report/);
});
