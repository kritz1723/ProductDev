import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { TYPES, MODULES } from '../server/modules/index.js'; import { CLAUSES } from '../server/clauses.js'; import { routes } from '../server/api.js'; import { makePrinter } from '../server/print.js'; import { addDays, today } from '../server/util.js';
import { caseRecords, lastDay, qmsReport, recurrence, reportAdvice, signals } from '../modules/qms/logic.js'; import { QUESTIONS } from '../modules/qms/questions.js'; import { EIGHT, LAYOUT, actionScore, luck, needed, pareto } from '../modules/qms/capa.js'; import { layoutOf } from '../shared/layout.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'qms-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today();
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment });
const refuses = (fn, re) => assert.throws(fn, (x) => { assert.match([x.message, ...(x.problems ?? [])].join(' | '), re); return true; });
const call = (path, user = B) => { for (const r of routes) { const m = r.method === 'GET' && r.re.exec(path); if (m) return r.fn({ e, user, params: m.groups ?? {}, query: {} }); } throw new Error(`no route ${path}`); };
const live = (r, u = B) => call(`/api/record/${r.id}`, u).qms;
const doc = (code, more = {}) => { const d = e.create(A, 'document', { title: `Doc ${code}`, code, level: 'Work instruction', department: 'production', purpose: 'p', change_summary: 'c', review_by: addDays(T, 20), ...more }); go(d, 'submit', A); return d; };
const nc = (over = {}) => go(e.create(A, 'nc', { title: 'n', origin: 'In-process', category: 'Material', severity: 'Minor', description: 'd', containment: 'c', due: addDays(T, 9), ...over }), 'raise', A);

test('every function sits in one group and every clause has an audit question', () => { const m = MODULES.find((x) => x.key === 'qa'); assert.equal(Object.values(m.stages).flat().length, Object.keys(m.types).length); assert.deepEqual(Object.keys(QUESTIONS).sort(), Object.keys(CLAUSES).sort()); });
test('reporting time limits, calendar and work days', () => {
  assert.equal(lastDay('European Union', 'threat', '2026-03-02'), '2026-03-04'); assert.equal(lastDay('European Union', 'death', '2026-03-02'), '2026-03-12'); assert.equal(lastDay('European Union', 'recur', '2026-03-02'), '2026-03-17');
  assert.equal(lastDay('United States', 'serious', '2026-03-02'), '2026-04-01'); assert.equal(lastDay('United States', 'threat', '2026-03-05'), '2026-03-12'); assert.equal(lastDay('Canada', 'recur', '2026-03-02'), '2026-04-01'); assert.equal(lastDay('India', 'death', '2026-03-02'), '2026-03-17'); assert.equal(lastDay('Japan', 'death', '2026-03-02'), undefined);
});
test('reportability answers', () => { assert.equal(reportAdvice({}), 'open'); assert.equal(reportAdvice({ q_device: 'No' }), 'no'); assert.equal(reportAdvice({ q_device: 'Yes', q_recur: 'Yes' }), 'report'); assert.equal(reportAdvice({ q_device: 'Yes', q_serious: 'No' }), 'open'); assert.equal(reportAdvice({ q_device: 'Yes', q_serious: 'No', q_recur: 'No' }), 'no'); });
test('printed copies are called back when the document is replaced or withdrawn', () => {
  const d = doc('WI-90'); go(d, 'approve'); const c = go(e.create(A, 'controlled_copy', { document: d.id, place: 'Line 2', copies: 3 }), 'issue', A), v2 = go(d, 'revise', A);
  assert.equal(e.get(c.id).status, 'issued'); go(v2, 'submit', A); go(v2, 'approve'); assert.equal(e.get(c.id).status, 'recall'); assert.ok(call('/api/qms').recall.some((x) => x.id === c.id));
  refuses(() => go(c, 'give_back', A), /is required/); e.update(A, c.id, { returned: T, how: 'Destroyed' }); go(c, 'give_back', A); assert.equal(e.get(c.id).status, 'returned');
  const c2 = go(e.create(A, 'controlled_copy', { document: v2.id, place: 'Line 3', copies: 1 }), 'issue', A); go(v2, 'obsolete'); assert.equal(e.get(c2.id).status, 'recall');
});
test('a periodic review moves the review date or opens a change', () => {
  const d = doc('WI-91'); go(d, 'approve'); const rev = (o) => e.create(A, 'document_review', { document: d.id, checked: 'all', ...o });
  refuses(() => go(rev({ outcome: 'Still valid' }), 'complete', A), /next review date/); refuses(() => go(rev({ outcome: 'Still valid', next: T }), 'complete', A), /future/); refuses(() => go(rev({ outcome: 'Needs a change' }), 'complete', A), /what has to change/);
  go(rev({ outcome: 'Still valid', next: addDays(T, 400) }), 'complete', A); assert.equal(e.get(d.id).data.review_by, addDays(T, 400));
  go(rev({ outcome: 'Needs a change', reason: 'New torque' }), 'complete', A); const cr = e.all('change_request').at(-1); assert.deepEqual(cr.data.affects, [d.id]); assert.equal(cr.data.reason, 'New torque'); assert.equal(live(d).reviews.filter((x) => e.get(x).status === 'completed').length, 2);
});
test('a document waits for its change control', () => { const cr = e.create(A, 'change_request', { title: 'c', kind: 'Document', reason: 'r', due: addDays(T, 9) }), d = doc('WI-92', { change: cr.id }); refuses(() => go(d, 'approve'), /is not approved yet/); e.update(A, cr.id, { i_qms: 'x', i_product: 'x', i_regulatory: 'x', i_validation: 'x' }); go(cr, 'approve'); assert.equal(go(d, 'approve').status, 'approved'); });
test('training on a document shows who has read it', () => { const d = doc('WI-93', { train: ['production'] }); go(d, 'approve'); const q = live(d); assert.ok(q.readers.length > 0); assert.equal(q.readers.length, e.pointing(d.id, 'training', 'document').length); });
test('more time needs a later date and someone who does not own the work', () => {
  const k = e.create(A, 'capa', { title: 'k', kind: 'Corrective', statement: 's', risk: 'Low', owner: B.id, due: addDays(T, 5) }), ask = (due) => e.create(A, 'extension', { record: k.id, due, reason: 'r', risk: 'r' });
  refuses(() => go(ask(addDays(T, 5)), 'submit', A), /has to be later/); const x = ask(addDays(T, 50)); go(x, 'submit', A); refuses(() => go(x, 'approve', A), /did not write/); refuses(() => go(x, 'approve', B), /owner cannot grant/);
  e.update(A, k.id, { owner: A.id }); go(x, 'approve', B); assert.equal(e.get(k.id).data.due, addDays(T, 50)); assert.ok(live(k).extensions.includes(x.id));
});
test('three of a kind make a signal, until a CAPA covers it', () => {
  const before = signals(e, T).find((s) => s.category === 'Material'); const l = [nc(), nc(), nc()], s = signals(e, T).find((x) => x.type === 'nc' && x.category === 'Material'); assert.equal(s.ids.length, 3 + (before?.ids.length ?? 0)); assert.equal(s.capas.length, 0);
  assert.equal(signals(e, addDays(T, 120)).length, 0); const k = e.create(A, 'capa', { title: 'trend', kind: 'Corrective', sources: l.map((x) => x.id), statement: 's', risk: 'Low', owner: A.id, due: addDays(T, 5) }); assert.deepEqual(signals(e, T).find((x) => x.category === 'Material').capas, [k.id]); assert.equal(live(l[0]).signal.category, 'Material'); assert.equal(live(l[0]).similar.length, s.ids.length - 1);
});
test('repeats are counted only after the last action', () => {
  const r = nc({ category: 'Software' }), base = { data: { sources: [r.id], actions: [{ done: addDays(T, -10) }, { done: addDays(T, -5) }] } }; assert.equal(recurrence(e, base).since, addDays(T, -5)); assert.equal(recurrence(e, base).ids.length, 0); const n = nc({ category: 'Software' }); nc({ category: 'Cosmetic' }); assert.deepEqual(recurrence(e, base).ids, [n.id]);
  assert.equal(recurrence(e, { data: { sources: [r.id], actions: [{ done: T }, {}] } }).since, null);
});
test('delivered product needs a decision for the field', () => { const n = nc(); e.update(A, n.id, { evaluation: 'e', disposition: 'No product affected', justification: 'j', capa_needed: 'No', delivered: 'Yes' }); refuses(() => go(n, 'dispose'), /action in the field/); assert.match(live(n).next[0].problems[0], /action in the field/); e.update(A, n.id, { field_action: 'None needed: cosmetic' }); assert.deepEqual(live(n).next[0].problems, []); go(n, 'dispose'); });
test('CAPA causes need a verdict', () => { const k = go(e.create(A, 'capa', { title: 'k2', kind: 'Corrective', statement: 's', risk: 'Low', owner: A.id, due: addDays(T, 5) }), 'open'); e.update(A, k.id, { whys: [{ why: 'w', because: 'b' }], root_cause: 'x', extent: 'x', causes: [{ m: 'Man', cause: 'c', verdict: 'Ruled out' }] }); refuses(() => go(k, 'plan', A), /Root cause/); });
test('an audit programme opens its audits once', () => {
  const p = e.create(A, 'audit_program', { year: 2031, criteria: 'c' }); e.runTool(A, p.id, 'suggest'); const rows = e.get(p.id).data.rows; assert.ok(rows.length > 10); assert.ok(rows.every((r) => r.planned.startsWith('2031') && r.clauses && r.why)); assert.equal(new Set(rows.map((r) => r.department)).size, rows.length);
  e.runTool(A, p.id, 'suggest'); assert.equal(e.get(p.id).data.rows.length, rows.length, 'a second run adds nothing');
  refuses(() => go(p, 'submit', A), /choose a lead auditor/); const two = (lead, clauses = '7.4.1, 7.4.3') => e.update(A, p.id, { rows: [{ department: 'purchase', clauses, planned: '2031-02-03', lead }, { department: 'stores', clauses: '7.5.11', planned: '2031-03-03', lead: U.auditor.id }] });
  two(A.id); refuses(() => go(p, 'submit', A), /belongs to the audited/); two(U.auditor.id, '9.9'); refuses(() => go(p, 'submit', A), /clause 9\.9 is not known/); two(U.auditor.id); go(p, 'submit', A); go(p, 'approve');
  const made = e.pointing(p.id, 'audit', 'programme'); assert.equal(made.length, 2); assert.deepEqual(made[0].data.clauses, ['7.4.1', '7.4.3']); const n = e.all('audit').length, r2 = go(p, 'revise', A); go(r2, 'submit', A); go(r2, 'approve'); assert.equal(e.all('audit').length, n);
});
test('an audit checklist comes from the clauses and has to be answered', () => {
  const a = e.create(A, 'audit', { title: 'x', kind: 'Internal', department: 'purchase', clauses: ['7.4.1', '8.4'], planned: T, lead: U.auditor.id, scope: 's' }); e.runTool(A, a.id, 'checklist'); const n = e.get(a.id).data.checklist.length; assert.equal(n, QUESTIONS['7.4.1'].length + 1); e.runTool(A, a.id, 'checklist'); assert.equal(e.get(a.id).data.checklist.length, n);
  go(a, 'start'); e.update(U.auditor, a.id, { done: T, summary: 's' }); refuses(() => go(a, 'report', U.auditor), /has no result/);
  const list = e.get(a.id).data.checklist.map((q, i) => ({ ...q, result: i ? 'Conforms' : 'Does not conform' })); e.update(U.auditor, a.id, { checklist: list }); refuses(() => go(a, 'report', U.auditor), /write a major or minor finding/); e.update(U.auditor, a.id, { findings: [{ clause: '7.4.1', grade: 'Major', finding: 'f' }] }); go(a, 'report', U.auditor); assert.equal(live(a).capas.length, 1);
});
test('the answers cannot be overruled without the regulatory manager, and the report gets its deadline', () => {
  const eu = e.all('customer').find((c) => c.status === 'active' && c.data.market === 'European Union') ?? e.all('customer')[0], put = (o) => e.create(A, 'complaint', { summary: 's', received: T, customer: eu.id, description: 'd', harm: 'Serious injury', due: addDays(T, 9), valid: 'Yes', q_device: 'Yes', q_serious: 'Yes', q_recur: 'Yes', report_reason: 'r', investigate: 'Yes', ...o });
  refuses(() => go(put({ reportable: 'No' }), 'assess', U.auditor), /regulatory manager/); refuses(() => go(put({ reportable: 'No', harm: 'None' }), 'assess', U.auditor), /answers point to a report/);
  const c = put({ reportable: 'Yes' }); go(c, 'assess', U.auditor); assert.equal(e.pointing(c.id, 'vigilance', 'complaint')[0].data.deadline, lastDay(eu.data.market, 'serious', T)); assert.equal(live(c).market, eu.data.market);
});
test('process risks are scored and high ones justified', () => { const r = e.create(A, 'process_risk', { title: 'r', department: 'qa', cause: 'c', effect: 'e', severity: 5, probability: 4, control: 'c', owner: A.id, r_severity: 5, r_probability: 2, review_by: addDays(T, 90) }); assert.equal(r.data.score, 20); assert.equal(r.data.r_score, 10); refuses(() => go(r, 'submit', A), /why it is accepted/); e.update(A, r.id, { r_probability: 1 }); go(r, 'submit', A); });
test('the case file follows a case but not everything on the lot', () => { const k = e.all('capa').find((x) => x.data.sources?.length > 1), l = caseRecords(e, k.id); assert.equal(l[0], k.id); for (const s of k.data.sources) assert.ok(l.includes(s)); assert.ok(l.length < 40); assert.equal(new Set(l).size, l.length); });
test('a review does not move the date a document became effective', () => {
  const d = doc('WI-94'); go(d, 'approve'); const list = () => qmsReport('documents', e, { today: T, state: String, dept: String, user: String, ref: e.get, clauses: CLAUSES, since: (x) => e.db.get("SELECT max(at) at FROM signatures WHERE record_id=? AND to_status='approved'", x.id)?.at }).rows.find((x) => x[0] === 'WI-94')[6], at = e.db.get("SELECT at FROM signatures WHERE record_id=? AND to_status='approved'", d.id).at;
  e.db.run("UPDATE records SET updated_at='2099-01-01T00:00:00Z' WHERE id=?", d.id); assert.equal(list(), at.slice(0, 10));
});
test('QMS lists and the case file print, and rights are kept', () => {
  const pr = makePrinter(e), k = e.all('capa').find((x) => x.data.sources?.length > 1); for (const id of ['qms_documents', 'qms_capas', 'qms_audits', `case_${k.id}`]) for (const format of ['pdf', 'xlsx', 'csv']) assert.ok(pr.report(B, id, { format }).data.length > 100, id + format);
  assert.equal(Buffer.from(pr.report(B, `case_${k.id}`, { format: 'zip' }).data.subarray(0, 2)).toString(), 'PK'); refuses(() => pr.report(B, 'qms_capas', { format: 'zip' }), /Unknown file format/); refuses(() => pr.report(B, `case_${e.all('policy')[0].id}`, {}), /Unknown report/);
  const role = e.rbac.save(null, 0, { name: 'Only capa', description: '', grants: { 't:capa': 'V' }, caps: [] }); assert.ok(role); const u = e.auth.create(null, { username: 'viewer', name: 'View Er', password: PASSWORD, roles: ['Only capa'], role_names: ['Only capa'], role_ids: [role.id] });
  const v = e.auth.list().find((x) => x.username === 'viewer') ?? u; refuses(() => pr.report(v, `case_${k.id}`, {}), /role does not allow|not found/); refuses(() => call('/api/qms', v), /does not include/);
  const o = call(`/api/record/${k.id}`, v); for (const s of k.data.sources) assert.equal(o.refs[s].title, 'Restricted');
});

/* ---------- 8D ---------- */
const eight = (o = {}) => e.create(A, 'capa', { title: '8d', method: '8D', kind: 'Corrective', statement: 's', risk: 'Low', owner: A.id, due: addDays(T, 5), ...o });
test('the 8D form holds every CAPA field once, D0 to D8', () => {
  const t = TYPES.capa, keys = EIGHT.flatMap((x) => x.keys); assert.deepEqual([...keys].sort(), Object.keys(t.fields).sort()); assert.ok(EIGHT.every((x) => x.must.every((k) => x.keys.includes(k)))); assert.ok(LAYOUT.only.every((k) => t.fields[k]));
  assert.deepEqual(layoutOf(t, { method: '8D' }).map(([k]) => k.slice(0, 2)), ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']);
  const short = layoutOf(t, {}); assert.ok(!short.flatMap(([, f]) => f).some((f) => f.key === 'team')); assert.ok(layoutOf(t, { team: [{ who: 1 }] }).flatMap(([, f]) => f).some((f) => f.key === 'team'), 'filled fields are never hidden'); assert.deepEqual(layoutOf(TYPES.nc, {}), Object.entries(TYPES.nc.sections));
});
test('an 8D cannot skip a discipline, a short CAPA can', () => {
  const k = eight(); refuses(() => go(k, 'open'), /D1: name the team/); e.update(A, k.id, { team: [{ who: A.id, role: 'Leader' }] }); go(k, 'open');
  e.update(A, k.id, { whys: [{ why: 'w', because: 'b' }], root_cause: 'x', extent: 'x' }); refuses(() => go(k, 'plan', A), /D2.*D3.*D4.*D5/); assert.equal(live(k).next[0].problems.length, 6);
  const rest = { isnot: [{ ask: 'What', is: 'x' }], containment: [{ action: 'a', who: A.id }], escape_cause: 'e', proof: 'p', options: [{ action: 'a', effect: 5, sure: 4, ease: 2 }], choice: 'c' }; e.update(A, k.id, rest); assert.equal(e.get(k.id).data.options[0].score, 4.2); refuses(() => go(k, 'plan', A), /mark at least one/); e.update(A, k.id, { options: [{ action: 'a', chosen: 'Yes' }] }); go(k, 'plan', A);
  e.update(A, k.id, { actions: [{ action: 'a', who: A.id, due: T, done: T, evidence: 'e' }], adverse: 'a', criteria: 'c', check_on: T, before_bad: 8, before_n: 200 }); refuses(() => go(k, 'implemented', A), /D7/); e.update(A, k.id, { prevent: [{ where: 'Suppliers', action: 'x' }] }); go(k, 'implemented', A);
  e.update(A, k.id, { result: 'r', effective: 'Yes', after_bad: 10, after_n: 200 }); refuses(() => go(k, 'close'), /D8.*did not go down/); e.update(A, k.id, { after_bad: 1, after_n: 250, lessons: 'l' }); assert.ok(e.get(k.id).data.luck < 5); go(k, 'close'); assert.equal(e.get(k.id).status, 'closed');
  const s = eight({ method: undefined }); go(s, 'open'); e.update(A, s.id, { whys: [{ why: 'w', because: 'b' }], root_cause: 'x', extent: 'x' }); go(s, 'plan', A);
});
test('CAPA tool calculations', () => {
  assert.ok(Math.abs(luck(3, 4, 1, 4) - 17 / 70) < 1e-9, "Fisher's tea table"); assert.ok(Math.abs(luck(10, 10, 0, 10) - 1 / 184756) < 1e-12); assert.equal(luck(0, 10, 0, 10), 1); assert.equal(luck(5, 4, 0, 4), null); assert.equal(luck(1, 4, 0, undefined), null);
  const p = pareto([{ label: 'a', value: 5 }, { label: 'b', value: 80 }, { label: 'c', value: 15 }, { label: 'd', value: 0 }]); assert.deepEqual(p.map((x) => [x.label, x.vital]), [['b', true], ['c', false], ['a', false]]); assert.equal(p[2].sum, 1);
  assert.equal(needed({}), 'open'); assert.equal(needed({ harm: 'Yes' }), 'capa'); const no = { harm: 'No', failed: 'No', major: 'No', often: 'No', wide: 'No' }; assert.equal(needed(no), 'correct'); assert.equal(needed({ ...no, often: 'Yes' }), 'look'); assert.equal(needed({ ...no, often: 'Yes', wide: 'Yes' }), 'capa'); assert.equal(actionScore({ effect: 5, sure: 5, ease: 5 }), 5); assert.equal(actionScore({ effect: 5 }), undefined);
});
