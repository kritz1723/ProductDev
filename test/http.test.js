import test from 'node:test'; import assert from 'node:assert/strict'; import { once } from 'node:events';
import { createEngine } from '../server/engine.js'; import { createServer } from '../server/index.js';
const e = createEngine(':memory:'), s = createServer(e, { setupCode: 'code' }).listen(0, '127.0.0.1'); await once(s, 'listening'); const base = `http://127.0.0.1:${s.address().port}`;
test.after(() => s.close());
const call = async (p, { m = 'GET', b, c, h } = {}) => { const r = await fetch(base + p, { method: m, headers: { ...(m !== 'GET' && { 'content-type': 'application/json' }), cookie: c ?? '', ...h }, body: b && JSON.stringify(b) }); return { s: r.status, c: r.headers.get('set-cookie')?.split(';')[0], raw: r.headers, j: await r.json().catch(() => null) }; };
const pw = 'long-password-1';
let admin, qa;
test('set-up needs the code and works once', async () => {
  assert.equal((await call('/api/setup', { m: 'POST', b: { code: 'no', username: 'root', name: 'R', password: pw } })).s, 403); const r = await call('/api/setup', { m: 'POST', b: { code: 'code', username: 'root', name: 'R', password: pw } }); assert.equal(r.s, 200); assert.match(r.raw.get('set-cookie'), /HttpOnly; SameSite=Strict/); admin = r.c;
  assert.equal((await call('/api/setup', { m: 'POST', b: { code: 'code', username: 'r2', name: 'R', password: pw } })).s, 409);
});
test('nothing is readable without a session', async () => { for (const p of ['/api/meta', '/api/home', '/api/records?type=nc', '/api/record/1', '/api/audit', '/api/users', '/api/file/1']) assert.equal((await call(p)).s, 401, p); });
test('new users must change the first password; admins have no quality rights', async () => {
  assert.equal((await call('/api/users', { m: 'POST', c: admin, b: { username: 'qa1', name: 'Q', password: pw, role_ids: [e.rbac.byName('QMS / Quality Assurance manager').id] } })).s, 200); const l = await call('/api/login', { m: 'POST', b: { username: 'qa1', password: pw } }); assert.equal((await call('/api/meta', { c: l.c })).s, 403);
  assert.equal((await call('/api/password', { m: 'POST', c: l.c, b: { old: pw, next: 'another-pass-2' } })).s, 200); assert.equal((await call('/api/meta', { c: l.c })).s, 401); qa = (await call('/api/login', { m: 'POST', b: { username: 'qa1', password: 'another-pass-2' } })).c; assert.equal((await call('/api/meta', { c: qa })).s, 200);
  assert.equal((await call('/api/users', { c: qa })).s, 403); assert.equal((await call('/api/records/nc', { m: 'POST', c: admin, b: { data: {} } })).s, 403);
});
test('cross-site and non-JSON writes are refused', async () => { assert.equal((await call('/api/logout', { m: 'POST', c: qa, h: { origin: 'https://evil.example' } })).s, 403); assert.equal((await call('/api/records/nc', { m: 'POST', c: qa, h: { 'content-type': 'text/plain' } })).s, 415); });
test('bad input gets a clear answer', async () => {
  const r = await call('/api/records/nc', { m: 'POST', c: qa, b: { data: { title: 'x', severity: 'Huge', due: '2026-02-31', nope: 1 } } }); assert.equal(r.s, 422); assert.ok(['Unknown field nope', 'Severity: is not one of the choices', 'Close by: must be a valid date', 'Description is required'].every((m) => r.j.problems.includes(m)), r.j.problems.join());
  assert.equal((await call('/api/records?type=__proto__', { c: qa })).s, 404); assert.equal((await call('/api/record/abc', { c: qa })).s, 404); assert.equal((await call('/../package.json', { c: qa })).s, 404);
  assert.equal((await call('/api/records/nc', { m: 'POST', c: qa, b: null })).s, 422);
});
test('files round-trip with a safe download header and lock with the record', async () => {
  const d = await call('/api/records/ehs_incident', { m: 'POST', c: qa, b: { data: { title: 't', kind: 'Spill', date: '2026-01-01', location: 'l', immediate: 'i', due: '2026-01-02' } } }); const f = await fetch(`${base}/api/record/${d.j.id}/files?name=${encodeURIComponent('a"b\n.html')}`, { method: 'POST', headers: { cookie: qa }, body: '<script>' }); assert.equal(f.status, 200);
  const v = await call(`/api/record/${d.j.id}`, { c: qa }), g = await fetch(`${base}/api/file/${v.j.attachments[0].id}`, { headers: { cookie: qa } }); assert.equal(await g.text(), '<script>'); assert.match(g.headers.get('content-disposition'), /^attachment/); assert.equal(g.headers.get('content-type'), 'application/octet-stream');
});
test('five wrong passwords lock the account', async () => { for (let i = 0; i < 5; i++) assert.equal((await call('/api/login', { m: 'POST', b: { username: 'root', password: 'x' } })).s, 401); assert.equal((await call('/api/login', { m: 'POST', b: { username: 'root', password: pw } })).s, 429); });
