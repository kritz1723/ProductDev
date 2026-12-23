import test from 'node:test'; import assert from 'node:assert/strict'; import { once } from 'node:events';
import { seed } from '../server/demo.js'; import { createServer } from '../server/index.js'; import { makePrinter } from '../server/print.js'; import { STARTER_ROLES } from '../server/rbac.js';
const e = seed(':memory:'), pr = makePrinter(e), user = (n) => e.auth.list().find((u) => u.username === n), A = () => user('author'), B = () => user('approver'), O = () => user('operator'), X = () => user('auditor'), admin = () => user('admin');
const no = (fn, re) => assert.throws(fn, (x) => re.test([x.message, ...(x.problems ?? [])].join(' ')) || assert.fail(x.message)), sheet = (cells) => ({ t: 'sheet', name: 'T', head: true, cols: cells[0].map(() => ({ w: 100, f: '' })), cells });
const role = (name, grants, caps = []) => e.rbac.save(null, 0, { name, grants, caps }).id, person = (username, ...ids) => { e.auth.create(null, { username, name: username, password: 'long-password-1', role_ids: ids }, false); return user(username); };
test('every record and register prints and exports', () => {
  for (const { id } of e.db.all('SELECT id FROM records')) { const f = pr.record(A(), id, { links: true, files: true, history: true }); assert.equal(Buffer.from(f.data.subarray(0, 5)).toString(), '%PDF-'); assert.equal(Buffer.from(pr.record(A(), id, { format: 'xlsx' }).data.subarray(0, 2)).toString(), 'PK'); }
  for (const t of ['nc', 'document', 'supplier', 'page']) for (const format of ['pdf', 'xlsx', 'csv']) assert.ok(pr.register(A(), t, { format, columns: 'all' }).data.length > 120);
  for (const r of ['clauses', 'skills']) assert.ok(pr.report(A(), r).data.length > 900); assert.ok(pr.report(admin(), 'roles').data.length > 900); no(() => pr.report(A(), 'roles'), /does not allow/);
});
test('prints are logged with a copy number', () => { const d = e.all('document')[0], n = () => e.db.all("SELECT detail FROM audit WHERE record_id=? AND action='printed'", d.id).map((r) => JSON.parse(r.detail).copy); const before = n().length; pr.record(A(), d.id); pr.record(A(), d.id); assert.deepEqual(n().slice(-2), [before + 1, before + 2]); });
test('scripts the PDF font lacks are refused, not dropped', () => { const p = e.create(A(), 'page', { title: 'हिन्दी' }); no(() => pr.record(A(), p.id), /script.*browser/); assert.ok(pr.record(A(), p.id, { format: 'xlsx' }).data.length); });
test('print and export are separate rights', () => {
  const d = e.all('document')[0], see = person('see1', role('See', { qa: 'V' })), prt = person('prt1', role('Prt', { qa: 'VP' })); no(() => pr.record(see, d.id), /printing/); no(() => pr.register(see, 'document', { format: 'csv' }), /downloading/); assert.ok(pr.record(prt, d.id).data.length); no(() => pr.record(prt, d.id, { format: 'xlsx' }), /downloading/); no(() => pr.record(prt, d.id, { format: 'zip' }), /downloading/); no(() => pr.register(prt, 'supplier'), /printing/); no(() => pr.record(prt, e.all('supplier')[0].id), /not found/);
});
test('function-level grants override the department, and roles add up', () => {
  const only = role('Only pages', { qa: 'V', 't:page': 'VCE', 't:capa': '' }), u = person('pg1', only); assert.ok(e.create(u, 'page', { title: 'Mine' })); no(() => e.create(u, 'document', {}), /cannot create/); assert.equal(e.canRead(u, 'capa'), false); no(() => e.list(u, { type: 'capa' }), /restricted/);
  const two = person('pg2', only, role('Approver only', { qa: 'VA' })); assert.equal(two.can.page, 'VCEA'); assert.equal(two.can.document, 'VA'); assert.equal(two.can.capa, 'VA'); no(() => e.create(two, 'capa', {}), /cannot create/);
  assert.equal(person('hr1', role('HR reader', { hr: 'V' })).can.health, undefined); no(() => role('Bad', { qa: 'E' }), /needs View/); no(() => role('Bad', { nope: 'V' }), /Unknown/);
});
test('role changes act at once, are logged, and nobody changes their own access', () => {
  const id = role('Shift', { stores: 'VCE' }), u = person('sh1', id); assert.ok(u.can.lot.includes('E')); e.rbac.save(admin(), id, { name: 'Shift', grants: { stores: 'V' }, caps: [] }); assert.equal(user('sh1').can.lot, 'V'); assert.match(e.db.get("SELECT detail FROM audit WHERE action='role changed' ORDER BY id DESC").detail, /sh1/);
  e.auth.create(null, { username: 'admin2', name: 'Second', password: 'long-password-1', admin: true, role_ids: [] }, false); no(() => e.auth.update(admin(), admin().id, { role_ids: [id] }), /Another administrator/); assert.ok(STARTER_ROLES.every((r) => !(r.name === 'External auditor' && Object.values(r.grants).some((g) => /[CEA]/.test(g)))));
});
test('pages keep formulas, reject broken content and feed documents', () => {
  const p = e.create(A(), 'page', { title: 'Calc', content: [sheet([['a', 'b'], ['2', '=A2*3']])] }); assert.equal(p.data.content[0].cells[1][1], '=A2*3'); no(() => e.create(A(), 'page', { title: 'x', content: [sheet([['a'], ['b', 'c']])] }), /not a valid table/); no(() => e.create(A(), 'page', { title: 'x', content: [{ t: 'html', x: '<b>' }] }), /unknown kind/);
  const d = e.create(A(), 'document', { title: 'From page', code: 'WI-99', level: 'Work instruction', department: 'qa', purpose: 'p', change_summary: 'c', review_by: '2030-01-01', sources: [p.id], content: p.data.content }); assert.ok(e.view(A(), p.id).linked.some((x) => x.id === d.id)); const t = e.create(A(), 'document', { ...d.data, code: 'WI-98', content: null }); assert.ok(e.runTool(A(), t.id, 'template').data.content.some((b) => b.t === 'h'));
  e.transition(A(), p.id, 'finalise', { password: 'demo-password-1' }); const r2 = e.transition(A(), p.id, 'revise', { comment: 'more' }); e.transition(A(), r2.id, 'finalise', { password: 'demo-password-1' }); assert.equal(e.get(p.id).status, 'superseded');
});
test('design defaults are checked, logged and used', () => {
  no(() => e.settings.set(admin(), { brand: '#ffee00', density: 'huge', nope: 1, ncDays: 0 }), /darker.*Spacing.*Unknown setting nope.*whole number/); e.settings.set(admin(), { company: 'Acme', ncDays: 12, paper: 'Letter' }); assert.equal(e.settings.get().ncDays, 12); assert.ok(e.db.get("SELECT 1 x FROM audit WHERE action='defaults changed' AND detail LIKE '%Acme%'"));
  assert.ok(Buffer.from(pr.record(A(), e.all('document')[0].id).data).includes('/MediaBox [0 0 612 792]')); no(() => e.settings.set(admin(), { theme: 'constructor' }), /choose one/);
});
test('files come over HTTP only to people allowed to have them', async () => {
  const s = createServer(e).listen(0, '127.0.0.1'); await once(s, 'listening'); const base = `http://127.0.0.1:${s.address().port}`, post = (p, b, cookie = '') => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(b) }); const id = e.all('document')[0].id;
  try {
    assert.equal((await post(`/api/print/record/${id}`, {})).status, 401); const c = (await post('/api/login', { username: 'author', password: 'demo-password-1' })).headers.get('set-cookie').split(';')[0], r = await post(`/api/print/record/${id}`, { format: 'zip' }, c); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/zip'); assert.match(r.headers.get('content-disposition'), /\.zip$/);
    assert.equal((await post(`/api/print/out/${id}`, {}, c)).status, 404); const op = (await post('/api/login', { username: 'operator', password: 'demo-password-1' })).headers.get('set-cookie').split(';')[0]; for (const [p, m] of [['/api/settings', 'PUT'], ['/api/roles', 'GET'], ['/api/audit', 'GET']]) assert.equal((await fetch(base + p, { method: m, headers: { cookie: op, 'content-type': 'application/json' }, body: m === 'PUT' ? '{}' : undefined })).status, 403, p);
    for (const p of ['/ui.js', '/shared/sheet.js', '/fonts/inter.woff2']) assert.equal((await fetch(base + p)).status, 200, p); for (const p of ['/shared/../package.json', '/server/db.js', '/constructor']) assert.equal((await fetch(base + p)).status, 404, p);
  } finally { s.close(); }
});
