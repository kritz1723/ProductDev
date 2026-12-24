import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { TYPES, MODULES } from '../server/modules/index.js'; import { routes } from '../server/api.js'; import { makePrinter } from '../server/print.js'; import { today } from '../server/util.js';
import { designBoard, designDerive, designStatus, parseMany, MANY, riskLevel, sampleSize, toleranceStack } from '../modules/design/logic.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'dsn-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today();
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment }), named = (s) => e.all('design_project').find((p) => p.title.includes(s));
const refuses = (fn, re) => assert.throws(fn, (x) => { assert.match([x.message, ...(x.problems ?? [])].join(' | '), re); return true; });
const call = (method, path, user, body) => { for (const r of routes) { const m = r.method === method && r.re.exec(path); if (m) return r.fn({ e, user, params: m.groups ?? {}, query: {}, body }); } throw new Error(`no route ${path}`); };
const bat = named('battery'), first = e.all('design_project')[0];

test('the department has its name and every function has a stage', () => { const m = [].concat(MODULES).find((x) => x.key === 'rnd'); assert.equal(m.name, 'Design and Development'); assert.ok(Object.values(TYPES).filter((t) => t.dept === 'rnd' || t.module === 'rnd').every((t) => t.stage)); });
test('sample size agrees with published success-run values', () => { assert.equal(sampleSize(0.95, 0.9), 29); assert.equal(sampleSize(0.95, 0.95), 59); assert.equal(sampleSize(0.95, 0.99), 299); assert.equal(sampleSize(0.9, 0.9), 22); assert.equal(sampleSize(0.95, 0.9, 1), 46); assert.equal(sampleSize(0.95, 0.95, 1), 93); assert.equal(sampleSize(1, 0.9), null); assert.equal(sampleSize(0.95, 0.9, 1.5), null); });
test('tolerance stack: worst case and RSS', () => { const s = toleranceStack([{ nominal: 10, tol: 0.3 }, { nominal: -4, tol: 0.4 }]); assert.equal(s.nominal, 6); assert.ok(Math.abs(s.worst - 0.7) < 1e-9 && Math.abs(s.rss - 0.5) < 1e-9); assert.equal(toleranceStack([{ nominal: 1, tol: -1 }]), null); });
test('risk levels, RPN and concept scores are calculated', () => {
  assert.deepEqual([riskLevel(5, 2), riskLevel(5, 1), riskLevel(2, 2), riskLevel(0, 2)], ['High', 'Medium', 'Low', '']);
  const f = { rows: [{ s: 8, o: 4, d: 5, s2: 8, o2: 1, d2: 2 }, { s: 3, o: 3, d: 3 }] }; designDerive.fmea(f); assert.deepEqual([f.rows[0].rpn, f.rows[0].rpn2, f.top], [160, 16, 27]);
  const c = { name_a: 'x', name_b: 'y', criteria: [{ weight: 3, a: 5, b: 1 }, { weight: 1, a: 1 }] }; designDerive.concept(c); assert.deepEqual([c.total_a, c.total_b], [4, undefined]);
});
test('the finished project has complete coverage and a closed gate history', () => { const d = designStatus(e, first.id); assert.equal(first.status, 'closed'); for (const [n, of] of Object.values(d.cover)) { assert.ok(of > 0); assert.equal(n, of); } });
test('a protocol is locked before testing and needs an independent approver', () => {
  const v = e.create(A, 'verification', { project: bat.id, title: 'Shock', inputs: [e.all('design_input').find((i) => i.data.project === bat.id).id], outputs: [e.all('design_output').find((i) => i.data.project === bat.id).id], method: 'm', criteria: 'none broken', sample: 5, rationale: 'r', interface: 'Not applicable' });
  refuses(() => e.update(A, v.id, { result: 'done' }), /cannot be changed/); go(v, 'submit_protocol', A); refuses(() => go(v, 'approve_protocol', A), /did not write|independent|someone else|role/i); go(v, 'approve_protocol');
  refuses(() => e.update(A, v.id, { criteria: 'softer' }), /cannot be changed/); refuses(() => go(v, 'submit', A), /required|needed|missing|complete/i);
  const n = e.all('design_issue').length; e.update(A, v.id, { date: T, result: 'two broken', outcome: 'Fail' }); go(v, 'submit', A); go(v, 'verify'); const i = e.all('design_issue').at(-1);
  assert.equal(e.all('design_issue').length, n + 1); assert.equal(i.data.source, v.id); assert.ok(designStatus(e, bat.id).gate('verification').some((x) => x.includes(i.number)));
  refuses(() => go(bat, 'to_validation'), /issue/); e.update(A, i.id, { cause: 'c', fix: 'f', evidence: [v.id] }); go(i, 'fix', A); refuses(() => go(i, 'close'), /failed, so it does not prove/);
});
test('gates ask for the risk plan and the software file', () => {
  const g = designStatus(e, bat.id).gate('verification').join(' | '); assert.match(g, /Software file must be approved/); assert.match(g, /no passed verification/);
  const p = e.create(A, 'design_project', { ...named('gateway').data, title: 'Empty' }); assert.match(designStatus(e, p.id).gate('planning').join(), /Risk management plan must be approved/);
});
test('FMEA rows above the limit need an action', () => { const f = e.create(A, 'fmea', { title: 'x', project: bat.id, kind: 'Design', rows: [{ item: 'i', mode: 'm', effect: 'e', cause: 'c', s: 9, o: 4, d: 4 }] }); assert.equal(f.data.rows[0].rpn, 144); refuses(() => go(f, 'submit', A), /RPN 144/); });
test('a link to a replaced revision is reported', () => { const i = e.all('design_input').find((x) => x.data.project === bat.id && x.status === 'approved'), r = go(i, 'revise', A); go(r, 'submit', A); go(r, 'approve'); assert.ok(designStatus(e, bat.id).stale.some((s) => s.to === i.id)); });
test('many records: all or nothing, with clear problems', () => {
  const url = `/api/design/${bat.id}/many/design_input`, un = e.all('user_need').find((x) => x.data.project === bat.id).number, L = ['title', 'kind', 'criteria', 'needs'].map((k) => TYPES.design_input.fields[k].label), n = () => e.all('design_input').length, before = n();
  refuses(() => call('POST', url, A, { cells: [L, ['Weight', 'Performance', 'Below 400 g', un], ['Bad', 'Nonsense', 'x', 'UN-9999']] }), /Row 3.*Nonsense.*UN-9999 is not in this project/); assert.equal(n(), before);
  const made = call('POST', url, A, { cells: [L, ['Weight', 'performance', 'Below 400 g', un], ['', '', '', ''], ['Colour', 'Functional', 'Grey', un]] }); assert.equal(made.length, 2); assert.equal(n(), before + 2);
  refuses(() => call('POST', url, U.auditor, { cells: [L] }), /cannot create|not found/i); refuses(() => call('POST', `/api/design/${bat.id}/many/capa`, A, { cells: [] }), /not found/i);
  const other = e.all('user_need').find((x) => x.data.project === first.id).number; refuses(() => call('POST', url, A, { cells: [L, ['a', 'Performance', 'b', other]] }), /not in this project/);
  assert.ok(parseMany(TYPES.risk, MANY.risk, [['What'], ['x']], { find: () => 0, users: [] }).problems.some((p) => p.includes('not known')));
});
test('the board shows running projects and is closed to other roles', () => {
  const b = designBoard(e, T); assert.ok(b.projects.some((p) => p.id === bat.id && p.blockers.length)); assert.ok(!b.projects.some((p) => p.id === first.id)); assert.ok(call('GET', '/api/design', B).projects.length);
  const none = { ...U.operator, can: {}, roles: {}, caps: [] }; if (!e.canRead(U.operator, 'design_project')) refuses(() => call('GET', '/api/design', U.operator), /does not include/); else refuses(() => call('GET', '/api/design', none), /does not include/);
});
test('matrix, risk register and the whole design file download, and are logged', () => {
  const pr = makePrinter(e), text = (x) => Buffer.from(x.data).subarray(0, 4).toString('latin1');
  for (const k of ['trace', 'risks', 'file']) { assert.equal(text(pr.report(B, `${k}_${first.id}`, { format: 'pdf' })), '%PDF'); assert.match(Buffer.from(pr.report(B, `${k}_${first.id}`, { format: 'csv' }).data).toString(), new RegExp(first.data.title.slice(0, 1) + '|[A-Z]+-0001')); }
  const n = e.db.get('SELECT count(*) n FROM audit').n, z = pr.report(B, `file_${first.id}`, { format: 'zip' }); assert.equal(text(z).slice(0, 2), 'PK'); assert.ok(z.data.length > 50000); assert.ok(e.db.get('SELECT count(*) n FROM audit').n > n);
  refuses(() => pr.report(B, `trace_${bat.id}`, { format: 'zip' }), /Unknown file format/); refuses(() => pr.report(B, `trace_${e.all('risk')[0].id}`, { format: 'pdf' }), /Unknown report/);
});
