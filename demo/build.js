// Builds the demo: the real screens with a snapshot of the sample company, as plain files for any web host.
// It has no server and no database. What a visitor changes stays in their own browser tab.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes } from '../server/api.js';
import { seed } from '../server/demo.js';
import { createEngine } from '../server/engine.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'demo', 'dist'), tmp = mkdtempSync(join(tmpdir(), 'demo-')), db = join(tmp, 'demo.db');
seed(db);
const e = createEngine(db), user = e.auth.list().find((x) => x.username === 'approver'), admin = { ...user, admin: true }, data = [];
const call = (path, query = {}, as = user) => { for (const r of routes) { const m = r.method === 'GET' && r.re.exec(path); if (m) return r.fn({ e, user: as, params: m.groups ?? {}, query }); } throw new Error(`No route ${path}`); };
const keep = (k, v) => data.push(JSON.stringify({ k, v }));
for (const p of ['/api/meta', '/api/home', '/api/clauses', '/api/skills', '/api/risks', '/api/audit/verify']) keep(p, call(p));
for (const p of ['/api/roles', '/api/users']) keep(p, call(p, {}, admin));
keep('/api/audit', call('/api/audit').slice(0, 120));
for (const t of call('/api/meta').modules.flatMap((m) => m.types)) keep(`list:${t.id}`, call('/api/records', { type: t.id, limit: 500 }));
for (const { id } of e.db.all('SELECT id FROM records')) { const v = call(`/api/record/${id}`); keep(`/api/record/${id}`, { ...v, qms: undefined, prod: undefined, qc: undefined, mnt: undefined, pur: undefined, stores: undefined, audit: v.audit.slice(0, 8).map((a) => ({ ...a, detail: a.detail.data ? {} : a.detail })) }); }
rmSync(tmp, { recursive: true, force: true });

rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const copy = (from, to) => cpSync(join(root, from), join(out, to), { recursive: true });
for (const f of ['app.js', 'ui.js', 'editor.js', 'admin.js', 'style.css', 'fonts']) copy(`public/${f}`, f);
copy('shared', 'shared'); copy('server/fonts', 'fonts');
for (const f of ['design/logic.js', 'design/screen.js', 'qms/logic.js', 'qms/capa.js', 'qms/screen.js', 'qms/rules.js', 'qms/questions.js', ...['production', 'qc', 'maintenance', 'purchase', 'stores'].flatMap((d) => ['logic.js', 'rules.js', 'screen.js'].map((f) => `${d}/${f}`))]) copy(`modules/${f}`, `modules/${f}`);
for (const f of ['index.html', 'preview.js']) copy(`demo/${f}`, f);
writeFileSync(join(out, 'data.json'), `[\n${data.join(',\n')}\n]`);
console.log(`Demo built in ${out}`);
