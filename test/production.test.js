import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { MODULES } from '../server/modules/index.js'; import { routes } from '../server/api.js'; import { makePrinter } from '../server/print.js'; import { today, addDays } from '../server/util.js';
import { batchRecords, oee, takt } from '../modules/production/logic.js'; import { gaugeStudy, judge, severity, signals } from '../modules/qc/logic.js'; import { samplingPlan } from '../shared/sampling.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'qms-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today();
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment }), put = (r, d, u = A) => e.update(u, r.id, d);
const refuses = (fn, re) => assert.throws(fn, (x) => { assert.match([x.message, ...(x.problems ?? [])].join(' | '), re); return true; });
const call = (path, user = B, query = {}) => { for (const r of routes) { const m = r.method === 'GET' && r.re.exec(path); if (m) return r.fn({ e, user, params: m.groups ?? {}, query }); } throw new Error(`no route ${path}`); };
const order = (n) => e.all('work_order').find((w) => w.data.lot_no === n), lot = (n) => e.all('lot').find((l) => l.data.lot_no === n), check = (n) => e.pointing(order(n).id, 'process_check', 'work_order');

test('every function sits in one group', () => { for (const k of ['production', 'qc']) { const m = MODULES.find((x) => x.key === k); assert.deepEqual(Object.values(m.stages).flat().sort(), Object.keys(m.types).sort()); } });
test('sampling level switches as ISO 2859-1 asks', () => {
  const r = (s) => severity([...s].map((x) => x === '+')); assert.equal(r('+-+++'), 'Normal'); assert.equal(r('-+++-'), 'Tightened'); assert.equal(r('-++++-'), 'Normal'); assert.equal(r('--+++++'), 'Normal'); assert.equal(r('--++++'), 'Tightened'); assert.equal(r('-------'), 'Stop'); assert.equal(r('-------+++++'), 'Stop');
  const n = samplingPlan(1000, '1.0'), t = samplingPlan(1000, '1.0', true); assert.deepEqual([n.sample, n.accept, t.sample, t.accept], [80, 2, 80, 1]);
});
test('gauge study gives the published AIAG result', () => {
  const D = { A: [[.29, .41, .64], [-.56, -.68, -.58], [1.34, 1.17, 1.27], [.47, .5, .64], [-.8, -.92, -.84], [.02, -.11, -.21], [.59, .75, .66], [-.31, -.2, -.17], [2.26, 1.99, 2.01], [-1.36, -1.25, -1.31]], B: [[.08, .25, .07], [-.47, -1.22, -.68], [1.19, .94, 1.34], [.01, 1.03, .2], [-.56, -1.2, -1.28], [-.2, .22, .06], [.47, .55, .83], [-.63, .08, -.34], [1.8, 2.12, 2.19], [-1.68, -1.62, -1.5]], C: [[.04, -.11, -.15], [-1.38, -1.13, -.96], [.88, 1.09, .67], [.14, .2, .11], [-1.46, -1.07, -1.45], [-.29, -.67, -.49], [.02, .01, .21], [-.46, -.56, -.49], [1.77, 1.45, 1.87], [-1.49, -1.77, -2.16]] };
  const s = gaugeStudy(Object.entries(D).flatMap(([who, l]) => l.map(([t1, t2, t3], i) => ({ who, part: String(i + 1), t1, t2, t3 })))); assert.ok(Math.abs(s.grr - 26.68) < 0.1, `${s.grr}`); assert.equal(s.ndc, 5); assert.ok(gaugeStudy([]).problem);
});
test('OEE, takt time and control chart signals', () => {
  const x = oee({ planned_min: 480, ideal_s: 60, good: 330, scrap: 6, stops: [{ reason: 'Planned break', minutes: 30 }, { reason: 'Breakdown', minutes: 45 }] }); assert.deepEqual([x.availability, x.performance, x.quality, x.oee], [90, 83, 98.2, 73.3]);
  assert.deepEqual(takt({ minutes: 450, demand: 300, work_s: 240 }), { seconds: 90, people: 3 }); assert.deepEqual(signals([1, 2, 1, 2, 1, 2, 1, 2, 1, 2]), []); assert.ok(signals([1, 2, 1, 2, 1, 2, 1, 2, 1, 9]).some((s) => s.i === 9 && /outside/.test(s.why)));
  const t = [{ min: 1, max: 2, measured: '1.5 2.1', result: 'Pass' }, { min: 1, max: 2, measured: '1 2' }, { min: 1, measured: 'looks fine', result: 'Pass' }]; judge(t); assert.deepEqual(t.map((y) => y.result), ['Fail', 'Pass', 'Pass']);
});
test('a batch cannot start or finish early, and says why', () => {
  refuses(() => go(order('FS100-26-004'), 'start', A), /Line clearance/); refuses(() => go(order('FS100-26-003'), 'complete', A), /Step 20|required/);
  const w = order('FS100-26-003'), ops = structuredClone(w.data.operations); ops[0].value = 1.5; assert.equal(put(w, { operations: ops }).data.operations[0].result, 'Fail'); ops[0].value = 1.2; ops[0].result = 'Pass'; assert.equal(put(w, { operations: ops }).data.operations[0].result, 'Pass');
});
test('a failed result stands until a measurement error is proven', () => {
  const c = check('FS100-26-003')[0], f = e.pointing(c.id, 'retest', 'result')[0]; refuses(() => go(c, 'accept'), /Gap.*failed/); refuses(() => go(c, 'void'), /investigation has to prove/);
  put(f, { c_instrument: 'Yes', c_sample: 'Yes', c_method: 'Yes', c_person: 'Yes', c_record: 'Yes', cause: 'x', outcome: 'Measurement error proven', evidence: 'x' }); refuses(() => go(f, 'submit', A), /no measurement error is shown/);
  put(f, { c_method: 'No', cause: 'Gauge held at an angle' }); go(f, 'submit', A); go(f, 'approve'); go(c, 'void'); const l = check('FS100-26-003'); assert.equal(l.length, 2); assert.equal(l[1].status, 'draft'); assert.equal(l[1].data.tests[0].measured, undefined);
  put(l[1], { date: T, defects: 0, tests: l[1].data.tests.map((t) => ({ ...t, measured: t.max ? '0.34' : 'ok', result: 'Pass' })) }); go(l[1], 'reject'); assert.equal(e.pointing(l[1].id, 'nc', 'source').length, 1); assert.ok(call(`/api/record/${order('FS100-26-003').id}`).prod.release.some((x) => !x.ok && x.label === 'In-process checks accepted'));
});
test('labels have to add up, and somebody else checks them', () => {
  const l = e.pointing(order('FS100-26-003').id, 'label_control', 'work_order')[0]; put(l, { used: 58, spoiled: 3, returned: 1, destroyed: 'Yes', first: 'Pass' }); assert.equal(e.get(l.id).data.difference, 2); refuses(() => go(l, 'submit', A), /2 labels are not accounted for/);
  put(l, { reason: 'Two stuck to the liner' }); go(l, 'submit', A); refuses(() => go(l, 'verify', A), /./); assert.equal(go(l, 'verify').status, 'completed');
});
test('release needs the final inspection; the page shows the same list as the rule', () => {
  const w = order('FS100-26-002'), p = call(`/api/record/${w.id}`).prod; assert.deepEqual(p.release.filter((x) => !x.ok).map((x) => x.label), ['Final inspection accepted']); refuses(() => go(w, 'batch_release'), /Final inspection is not accepted/);
  const i = e.pointing(lot('FS100-26-002').id, 'inspection', 'lot')[0]; put(i, { date: T, defects: 0, tests: i.data.tests.map((t) => ({ ...t, measured: t.max !== undefined ? '1 2' : 'ok', result: 'Pass' })) }); go(i, 'accept'); assert.equal(e.get(lot('FS100-26-002').id).status, 'quarantine'); go(w, 'batch_release'); assert.equal(lot('FS100-26-002').status, 'released');
});
test('certificates and retained samples', () => {
  const l = lot('FS100-25-012'), had = l.data.qty, s = e.create(A, 'retained_sample', { lot: l.id, qty: 2, place: 'Shelf', taken: T, keep_until: addDays(T, 900), storage: 'dry' }); go(s, 'keep', A); assert.equal(lot('FS100-25-012').data.qty, had - 2);
  const big = e.create(A, 'retained_sample', { lot: l.id, qty: 999, place: 'Shelf', taken: T, keep_until: addDays(T, 900), storage: 'dry' }); refuses(() => go(big, 'keep', A), /on hand/);
  const c = e.create(A, 'certificate', { lot: l.id, qty: 5, statement: 's' }); e.runTool(A, c.id, 'results'); assert.match(e.get(c.id).data.results[0].found, /to .*10 readings/); assert.equal(go(c, 'issue').status, 'issued');
  assert.throws(() => { const q = e.create(A, 'certificate', { lot: lot('GRN-0004-1').id, qty: 1, statement: 's' }); e.runTool(A, q.id, 'results'); go(q, 'issue'); });
});
test('a gauge above 30 % cannot pass', () => { const bad = ['a', 'b'].flatMap((who, k) => [1, 2, 3, 4, 5].map((p) => ({ who, part: String(p), t1: p * 0.1 + k, t2: p * 0.1 - k }))), t = e.create(A, 'test_method', { title: 'x', kind: 'Gauge R&R', criteria: 'c', readings: bad, result: 'r', outcome: 'Pass' }); refuses(() => go(t, 'submit', A), /cannot pass/); });
test('boards, lists and the batch record; rights are kept', () => {
  const p = call('/api/production'), q = call('/api/qc'); assert.equal(p.loop.length, 5); assert.ok(p.lines[0].oee > 0 && p.plan.short.length); assert.ok(q.series.length >= 4 && q.tools.length);
  const poor = e.auth.list().find((u) => !e.canRead(u, 'inspection')); if (poor) assert.throws(() => call('/api/qc', poor), (x) => x.status === 403);
  const print = makePrinter(e), w = order('FS100-26-001'), ids = batchRecords(e, w.id); assert.equal(new Set(ids).size, ids.length); for (const t of ['work_order', 'line_clearance', 'material_issue', 'process_check', 'label_control', 'inspection']) assert.ok(ids.some((x) => e.get(x).type === t), t);
  for (const id of ['prod_orders', 'prod_yield', `batch_${w.id}`, 'qc_results', 'qc_capability', 'qc_instruments']) for (const format of ['pdf', 'xlsx', 'csv']) assert.ok(print.report(B, id, { format }).data.length > 100, id + format);
  assert.equal(Buffer.from(print.report(B, `batch_${w.id}`, { format: 'zip' }).data.subarray(0, 2)).toString(), 'PK'); refuses(() => print.report(B, 'prod_yield', { format: 'zip' }), /Unknown file format/); refuses(() => print.report(B, `batch_${lot('FS100-26-001').id}`, {}), /Unknown report/);
  const v = e.auth.list().find((x) => x.username === 'viewer'); if (v) refuses(() => print.report(v, `batch_${w.id}`, {}), /role does not allow|not found/);
});
