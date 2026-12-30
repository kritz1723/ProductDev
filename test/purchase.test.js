import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { today, addDays, addMonths } from '../server/util.js'; import { routes } from '../server/api.js'; import { makePrinter } from '../server/print.js';
import { compare, judgeAnswers, questionsFor } from '../modules/purchase/logic.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'pur-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today();
const NOBODY = { ...B, roles: {}, caps: [], can: {}, admin: false };
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment }), last = (t) => e.all(t).at(-1), sup = (n) => e.all('supplier').find((s) => s.title.startsWith(n)), item = (code) => e.all('item').find((i) => i.data.code === code);
const refuses = (fn, re) => assert.throws(fn, (x) => { const m = [x.message, ...(x.problems ?? [])].join(' | '); assert.match(m, re); return true; });
const call = (path, user = B) => { for (const r of routes) { const m = r.method === 'GET' && r.re.exec(path); if (m) return r.fn({ e, user, params: m.groups ?? {}, query: {} }); } };
const po = (s, i, qty = 5, x = {}) => e.create(A, 'purchase_order', { supplier: s.id, due: T, lines: [{ item: i.id, qty, price: 5, spec: 's' }], requirements: 'r', c_change: 'Yes', ...x });

test('offers are ranked by price, supplier score and time; a partial offer gets no points', () => {
  const o = (supplier, price, lead, items = [1, 2]) => items.map((item) => ({ supplier, item, qty: 10, price, lead })), l = compare({ offers: [...o(1, 10, 10), ...o(2, 8, 20), ...o(3, 1, 1, [1])], w_price: 50, w_quality: 30, w_delivery: 20 }, (s) => ({ 1: 90, 2: 70 })[s]);
  assert.deepEqual(l.map((x) => [x.supplier, x.total, x.points]), [[1, 200, 87], [2, 160, 81], [3, 10, undefined]]);
});
test('answers give a score only when all are given, and questions follow the kind of supplier', () => {
  const d = { questions: [{ answer: 'Meets' }, { answer: 'Partly' }, { answer: 'Not applicable' }, {}] }; judgeAnswers(d); assert.equal(d.score, undefined); d.questions[3].answer = 'Does not meet'; judgeAnswers(d); assert.equal(d.score, 50);
  const q = (kind, criticality) => questionsFor({ kind, criticality }).map((x) => x.topic); assert.ok(q('Sterilization', 'Critical').includes('Sterilization')); assert.ok(!q('Component', 'Minor').includes('Sub-suppliers')); assert.ok(q('Component', 'Critical').includes('Access'));
});
test('a new supplier: assessment fills the file, approval stays separate, orders only for the named items', () => {
  const s = sup('NewSeal'), a = last('supplier_assessment'); refuses(() => go(e.get(e.update(A, s.id, { method: 'Questionnaire', score: 90, agreement: 'Yes', next_eval: addDays(T, 90) }).id), 'approve'), /is not finished/);
  e.update(A, a.id, { result: 'Suitable' }); refuses(() => go(a, 'submit', A), /no answer/); e.update(A, a.id, { questions: e.get(a.id).data.questions.map((q) => ({ ...q, answer: q.answer ?? 'Meets', evidence: q.evidence ?? 'Seen' })) }); go(a, 'submit', A); go(a, 'approve');
  const f = e.get(s.id); assert.equal(f.status, 'draft'); assert.equal(f.data.score, e.get(a.id).data.score); assert.deepEqual(f.data.items, [item('PKG-300').id]); assert.equal(f.data.next_eval, addMonths(addDays(T, -3), 24)); assert.equal(go(s, 'approve').status, 'approved');
  go(po(s, item('PKG-300')), 'issue'); refuses(() => go(po(s, item('CMP-110')), 'issue'), /not approved for .*Stepper motor/);
});
test('an expired certificate or an undecided supplier change stops an order', () => {
  const s = sup('BondTech'); e.makeCtx(A).patch(s.id, { cert_expiry: addDays(T, -1) }, 'test'); refuses(() => go(po(s, item('CNS-050')), 'issue'), /certificate of BondTech Supplies expired/); e.makeCtx(A).patch(s.id, { cert_expiry: addDays(T, 100) }, 'test');
  const c = sup('Circuit'), pcb = item('CMP-120'), n = last('supplier_change'), far = { due: addDays(T, 60) }; assert.equal(go(po(c, pcb), 'issue').status, 'issued'); refuses(() => go(po(c, pcb, 5, far), 'issue'), /New solder paste is not decided/);
  const says = { q_spec: 'No', q_safety: 'No', q_validation: 'Yes', q_regulatory: 'No', decision: 'Accept', reason: 'Same result expected' }; e.update(A, n.id, says); refuses(() => go(n, 'submit', A), /name the evidence.*after our own change/);
  e.update(A, n.id, { decision: 'Accept after our own change', evidence: 'Samples ordered' }); go(n, 'submit', A); go(n, 'approve'); const cr = last('change_request'); assert.equal(cr.data.kind, 'Supplier'); assert.ok(cr.data.affects.includes(pcb.id)); refuses(() => go(po(c, pcb, 5, far), 'issue'), /CR-\d+ .* is not closed/);
});
test('the comparison drafts the order of the chosen supplier', () => {
  const q = last('quote_comparison'), s = sup('PlastiForm'); e.update(A, q.id, { w_price: 50, chosen: sup('Circuit').id, reason: 'r' }); refuses(() => go(q, 'submit', A), /110 %.*made no offer/);
  e.update(A, q.id, { w_price: 40, chosen: s.id }); go(q, 'submit', A); go(q, 'approve'); const p = last('purchase_order'); assert.deepEqual([p.status, p.data.supplier, p.data.lines[0].qty, p.data.lines[0].price, p.data.comparison, p.data.due], ['draft', s.id, 400, 38, q.id, addDays(T, 10)]); assert.match(p.data.requirements, /lot number/);
});
test('an issued order: change goes back through approval, never under what was received', () => {
  const m = item('CMP-110'), p = go(po(sup('Precision'), m, 10), 'issue'); e.update(A, p.id, { confirmed: addDays(T, 3) }); refuses(() => e.update(A, p.id, { due: addDays(T, 9) }), /cannot be changed/);
  go(e.create(A, 'grn', { po: p.id, date: T, delivery_note: 'd', condition: 'Good', certificate: 'Yes', lines: [{ item: m.id, qty: 6, supplier_lot: 'x', location: 'l' }] }), 'post', A);
  const d = go(p, 'amend'); assert.deepEqual([d.status, d.data.amended, d.data.confirmed], ['draft', 1, undefined]); e.update(A, p.id, { lines: [{ ...p.data.lines[0], qty: 5 }] }); refuses(() => go(p, 'issue'), /6 already received, the order says 5/); e.update(A, p.id, { lines: [{ ...p.data.lines[0], qty: 8 }] }); assert.equal(go(p, 'issue').status, 'issued');
});
test('a lot that goes back asks the supplier for the cause, and only a proven action closes it', () => {
  const s = last('scar'); assert.equal(s.data.supplier, sup('PlastiForm').id); assert.ok(s.data.nc && s.data.lot); e.update(A, s.id, { answered: T, contained: 'c', cause: 'Worn mould', action: 'New insert', action_date: T }); go(s, 'answer', A); e.update(A, s.id, { proof: 'Next lot', effective: 'No' }); refuses(() => go(s, 'close'), /did not work/); assert.equal(go(s, 'return').status, 'sent');
});
test('re-evaluation counts from its date and moves the supplier', () => {
  const s = sup('Circuit'), x = e.create(A, 'supplier_eval', { supplier: s.id, period: 'p', from: addDays(T, 1), service: 50, decision: 'Suspend', next_eval: addDays(T, 90) }); e.runTool(A, x.id, 'score'); assert.equal(e.get(x.id).data.quality, undefined); e.update(A, x.id, { from: null }); e.runTool(A, x.id, 'score'); const d = e.get(x.id).data; assert.equal(d.quality, 100); assert.equal(d.comments.split('\n').length, 1); e.runTool(A, x.id, 'score'); assert.equal(e.get(x.id).data.comments, d.comments);
  go(x, 'submit', A); go(x, 'approve'); assert.equal(e.get(s.id).status, 'suspended'); assert.match(call(`/api/record/${s.id}`).pur.stop[0], /not an approved supplier/);
});
test('department home, reports and supplier file respect the role', () => {
  const b = call('/api/purchase'); assert.equal(b.loop.length, 5); assert.ok(b.orders.some((o) => o.late)); assert.ok(b.reorder.some((x) => x.order.lines[0].spec)); refuses(() => call('/api/purchase', NOBODY), /does not include/);
  const pr = makePrinter(e); for (const n of ['pur_approved', 'pur_orders', 'pur_performance', `supplier_${sup('PlastiForm').id}`]) for (const format of ['pdf', 'xlsx', 'csv']) assert.ok(pr.report(B, n, { format }).data.length > 100); assert.ok(pr.report(B, `supplier_${sup('PlastiForm').id}`, { format: 'zip' }).data.length > 5000);
  refuses(() => pr.report(B, `supplier_${item('CMP-110').id}`, {}), /Unknown report/); refuses(() => pr.report(NOBODY, 'pur_orders', { format: 'csv' }), /does not allow/);
});
