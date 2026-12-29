import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { traceForward, traceBack } from '../server/reports.js'; import { today, addDays } from '../server/util.js'; import { TYPES } from '../server/modules/index.js'; import { routes } from '../server/api.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'qms-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today();
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment }), last = (t) => e.all(t).at(-1);
const refuses = (fn, re) => assert.throws(fn, (x) => { const m = [x.message, ...(x.problems ?? [])].join(' | '); assert.match(m, re); return true; });
const lot = (n) => e.all('lot').find((l) => l.data.lot_no === n), order = (n) => e.all('work_order').find((w) => w.data.lot_no === n), pump = e.all('item').find((i) => i.data.code === 'FS-100');

test('one finished lot traces back to suppliers and forward to the customer', () => {
  const l = lot('FS100-26-001'), back = traceBack(e, l.id); assert.equal(new Set(back.parts.map((p) => e.get(p.lot).data.item)).size, 4); assert.ok(back.parts.every((p) => p.supplier));
  assert.deepEqual(traceForward(e, back.parts[0].lot).shipments.map((s) => [e.get(s.customer).title, s.qty]), [['City General Hospital', 40]]);
});
test('ledger equals stock on every lot and nothing is negative', () => { for (const l of e.all('lot')) { const q = e.db.get('SELECT sum(qty) q FROM moves WHERE lot_id=?', l.id).q; assert.ok(Math.abs(q - l.data.qty) < 1e-6 && q >= 0); } });
test('consequences crossed departments', () => {
  assert.equal(lot('GRN-0004-1').status, 'hold'); assert.equal(e.all('vigilance')[0].data.complaint, e.all('complaint')[0].id);
  assert.ok(e.all('capa').some((c) => c.title.startsWith('7.4.1'))); assert.equal(e.all('sales_order')[0].status, 'fulfilled');
});
test('order is refused without market authorisation', () => refuses(() => go(last('sales_order'), 'accept'), /no valid market authorisation for Japan/));
test('author cannot approve, whatever the role', () => { const d = e.create(A, 'document', { title: 'X', code: 'X-1', level: 'Procedure (SOP)', department: 'qa', purpose: 'p', change_summary: 'c', review_by: addDays(T, 9) }); go(d, 'submit', A); refuses(() => go(d, 'approve', A), /did not write/); refuses(() => e.transition(B, d.id, 'approve', { password: 'wrong' }), /Password is wrong/); assert.equal(go(d, 'approve').status, 'approved'); refuses(() => e.update(A, d.id, { title: 'Y' }), /cannot be changed/); });
test('revision replaces the old one only when approved', () => { const d = e.all('document').find((x) => x.data.code === 'X-1'), r = go(d, 'revise', A); assert.equal(e.get(d.id).status, 'approved'); go(r, 'submit', A); go(r, 'approve'); assert.equal(e.get(d.id).status, 'superseded'); refuses(() => go(d, 'revise', A), /not possible/); });
test('a new revision can follow a voided one', () => { const d = last('document'), r = go(d, 'revise', A); refuses(() => go(d, 'revise', A), /already exists/); go(r, 'void', A); assert.equal(go(d, 'revise', A).rev, r.rev + 1); });
test('unapproved supplier cannot be ordered from', () => refuses(() => e.create(A, 'purchase_order', { supplier: last('supplier').id, due: T, lines: [{ item: pump.id, qty: 1, spec: 's' }], requirements: 'r', c_change: 'Yes' }), /cannot be used here/));
test('receipt cannot exceed the order; bill cannot exceed the receipt', () => {
  const s = e.all('supplier')[0], m = e.all('item')[0], po = e.create(A, 'purchase_order', { supplier: s.id, due: T, lines: [{ item: m.id, qty: 10, price: 5, spec: 's' }], requirements: 'r', c_change: 'Yes' }); go(po, 'issue');
  const g = (qty) => e.create(A, 'grn', { po: po.id, date: T, delivery_note: 'd', condition: 'Good', certificate: 'Yes', lines: [{ item: m.id, qty, supplier_lot: 'x', location: 'l' }] });
  refuses(() => go(g(11), 'post', A), /11 received against 10/); go(g(6), 'post', A);
  const bill = e.create(A, 'supplier_bill', { supplier: s.id, bill_no: 'Z1', po: po.id, date: T, due: T, currency: 'INR', lines: [{ item: m.id, qty: 10, price: 6 }] }); refuses(() => go(bill, 'approve'), /billed 10 but received 6.*above the order price/);
});
test('quarantined and failed product cannot be issued, shipped or released', () => {
  const q = lot('FS100-26-002'), so = e.all('sales_order')[1], ds = (l, qty, serials) => e.create(A, 'dispatch', { order: so.id, date: T, lines: [{ lot: l.id, qty, serials }], consignee: 'c', carrier: 'c', packaging: 'Pass', transport: 't' });
  refuses(() => go(ds(q, 1), 'post', A), /not released/); refuses(() => go(ds(lot('FS100-26-001'), 9), 'post', A), /only 8 on hand/); refuses(() => go(ds(lot('FS100-26-001'), 2, 'one'), 'post', A), /1 serial numbers for 2/);
  assert.equal(lot('FS100-26-001').data.qty, 8); refuses(() => go(order('FS100-26-002'), 'batch_release'), /Final inspection is not accepted/);
});
test('rejected final inspection, rework, re-inspection and release', () => {
  const l = lot('FS100-26-002'), ins = e.pointing(l.id, 'inspection', 'lot')[0], wo = order('FS100-26-002');
  const flow = e.all('equipment').find((x) => x.data.serial === 'FA-01'), fill = (i, bad) => e.update(U.inspector, i.id, { date: T, defects: 0, tests: i.data.tests.map((t) => ({ ...t, instrument: flow.id, measured: t.min === undefined ? 'ok' : bad ? '99' : '1', result: 'Pass' })) });
  fill(ins, true); refuses(() => go(ins, 'accept', U.inspector), /failed: reject/); go(ins, 'reject', U.inspector);
  const nc = last('nc'); assert.equal(lot('FS100-26-002').status, 'hold'); refuses(() => go(wo, 'batch_release'), /still open/);
  e.update(A, nc.id, { evaluation: 'e', disposition: 'Rework', justification: 'j', capa_needed: 'No' }); go(nc, 'dispose'); e.update(A, nc.id, { closure: 'c' }); refuses(() => go(nc, 'close'), /Rework is not completed/);
  const rw = e.create(A, 'rework', { nc: nc.id, lot: l.id, qty: 40, instruction: 'i', adverse: 'none' }); go(rw, 'approve'); e.update(A, rw.id, { operator: e.all('employee')[0].id, date: T, result: 'ok' }); go(rw, 'complete', A);
  refuses(() => go(nc, 'close'), /Re-inspection/); const re = last('inspection'); assert.equal(re.data.stage, 'Re-inspection'); fill(re); go(re, 'accept', U.inspector); go(nc, 'close');
  assert.equal(lot('FS100-26-002').status, 'quarantine'); go(wo, 'batch_release'); assert.equal(lot('FS100-26-002').status, 'released');
});
test('scrap removes stock and closes the lot', () => { const l = lot('GRN-0004-1'), nc = e.all('nc')[0]; e.update(A, nc.id, { closure: 'returned' }); go(nc, 'close'); const x = e.get(l.id); assert.equal(x.data.qty, 0); assert.equal(x.status, 'rejected'); });
test('untrained operator and lapsed calibration stop a batch', () => {
  const bom = e.all('bom')[0], wo = e.create(A, 'work_order', { bom: bom.id, qty: 1, lot_no: 'T-1', due: T }); go(wo, 'release'); const w = e.get(wo.id); assert.equal(w.data.operations.length, 3);
  refuses(() => go(wo, 'start', A), /Line clearance.*No material/); const m = e.create(A, 'material_issue', { work_order: wo.id, direction: 'Issue', lines: [{ lot: lot('GRN-0001-1').id, qty: 1 }] }); go(m, 'post', A);
  const lc = e.create(A, 'line_clearance', { work_order: wo.id, area: 'a', c_previous: 'Yes', c_clean: 'Yes', c_documents: 'Yes', c_materials: 'Yes', date: T }); go(lc, 'complete', A); go(wo, 'start', A);
  const td = e.all('equipment').find((x) => x.data.serial === 'TD-01'), eng = e.all('employee').find((x) => x.title === 'Lena Engineer');
  e.update(A, wo.id, { made: T, good: 1, scrap: 0, labels: 'Yes', operations: w.data.operations.map((o) => ({ ...o, operator: eng.id, equipment: td.id, date: addDays(T, 400), result: 'Pass' })) });
  refuses(() => go(wo, 'complete', A), /not trained for Pump assembly.*out of calibration.*Control board: 0 issued/); refuses(() => e.create(A, 'work_order', { bom: bom.id, qty: 1, lot_no: 't-1', due: T }), /already used/);
});
test('instrument failure opens an NC and removes the instrument', () => { const q = e.all('equipment').find((x) => x.data.serial === 'DC-02'); const c = e.create(A, 'calibration', { equipment: q.id, date: T, by: 'l', certificate: 'c', standard: 's', place: 'Outside lab', points: [[10, 10], [50, 51], [100, 100]].map(([nominal, found]) => ({ nominal, found, tol: 0.03 })), usable: 'No', impact: 'i' }); go(c, 'complete', A); assert.equal(e.get(q.id).status, 'out'); assert.equal(last('nc').data.origin, 'Calibration'); });
test('recall lists every consignee, blocks stock and must reconcile', () => {
  const l = lot('GRN-0002-1'), r = e.create(A, 'recall', { title: 'R', kind: 'Recall / removal', lots: [l.id], hazard: 'h', instructions: 'i' }), f = e.runTool(A, r.id, 'consignees'); assert.deepEqual(f.data.consignees.map((x) => x.qty), [40]);
  go(r, 'start'); assert.equal(e.get(l.id).status, 'hold'); e.update(A, r.id, { authority: 'a', effectiveness: 'e' }); refuses(() => go(r, 'close'), /not been notified.*40 units not accounted/);
});
test('design gate lists what is missing', () => { const p = last('design_project'); refuses(() => go(p, 'to_outputs'), /has no design input.*Risk analysis has not started.*Inputs design review/); });
test('failed step saves nothing', () => { const n = e.db.get('SELECT count(*) n FROM audit').n, s = e.db.get('SELECT count(*) n FROM signatures').n; assert.throws(() => go(last('sales_order'), 'accept')); assert.deepEqual([e.db.get('SELECT count(*) n FROM audit').n, e.db.get('SELECT count(*) n FROM signatures').n], [n, s]); });
test('stale edits are refused', () => { const r = last('requisition'); e.update(A, r.id, { notes: 'a' }, r.version); refuses(() => e.update(B, r.id, { notes: 'b' }, r.version), /Someone else changed/); });
test('closed records stay locked and regulated tables are append-only', () => {
  for (const t of ['audit', 'signatures', 'moves']) for (const q of [`DELETE FROM ${t}`, `UPDATE ${t} SET at='x'`]) assert.throws(() => e.db.raw.exec(q), /append-only/); assert.throws(() => e.db.raw.exec('DELETE FROM records'), /cannot be deleted/);
});
test('department limits and restricted records', () => {
  const O = U.operator; refuses(() => e.create(O, 'supplier', {}), /cannot create/); refuses(() => e.list(O, { type: 'health' }), /restricted/);
  const h = e.create(A, 'health', { title: 'Secret check', employee: e.all('employee')[0].id, date: T, fit: 'Fit', gowning: 'Pass' }); refuses(() => e.view(O, h.id), /not found/); assert.equal(e.search(O, 'Secret check').length, 0);
  assert.ok(!e.view(O, e.all('employee')[0].id).linked.some((x) => x.type === 'health')); refuses(() => e.create(O, 'action_item', { title: 'x', owner: O.id, due: T, source: h.id }), /record not found/);
  refuses(() => go(e.all('nc').find((x) => x.status === 'evaluation'), 'dispose', O), /role does not allow/);
});
test('every step offered to a user is one the server accepts or explains', () => { for (const t of Object.keys(TYPES)) for (const r of e.all(t)) for (const a of e.view(B, r.id).actions) assert.ok(TYPES[t].flow.transitions.some((x) => x.action === a.action)); });
test('every screen opens for every user', () => {
  const open = (user, path, query = {}) => { const r = routes.find((x) => x.method === 'GET' && x.re.test(path)); return r.fn({ e, user, query, params: r.re.exec(path).groups ?? {} }); };
  for (const u of Object.values(U)) { for (const p of ['/api/meta', '/api/home', '/api/clauses', '/api/skills', '/api/risks']) if (p !== '/api/skills' || e.canRead(u, 'employee')) assert.ok(open(u, p)); for (const { id, type } of e.db.all('SELECT id, type FROM records')) if (e.canRead(u, type)) assert.ok(open(u, `/api/record/${id}`)); }
  assert.ok(!open(B, '/api/home').work.due.some((r) => r.type === 'audit' && r.status === 'reported'));
});
test('audit chain is intact and shows tampering', () => { assert.equal(e.verifyAudit().ok, true); e.db.raw.exec("DROP TRIGGER audit_no_update; UPDATE audit SET user_name='x' WHERE id=50"); assert.deepEqual([e.verifyAudit().ok, e.verifyAudit().brokenAt], [false, 50]); });
