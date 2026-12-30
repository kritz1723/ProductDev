// Builds the demo: the real screens, engine and rules with a sample company, as plain files for any web host.
// It has no server. What a visitor changes stays in their own browser.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { randomBytes, scryptSync } from './node.js';
import { PASSWORD, seed } from '../server/demo.js';
import { meta } from '../server/modules/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'demo', 'dist'), tmp = mkdtempSync(join(tmpdir(), 'demo-')), db = join(tmp, 'demo.db');
const e = seed(db), schema = e.db.all('SELECT sql FROM sqlite_master ORDER BY name');
// The browser has no scrypt, so the sample passwords are stored the way demo/node.js checks them.
for (const { id } of e.auth.list()) { const s = randomBytes(16); e.db.run('UPDATE users SET pass=? WHERE id=?', `${s.toString('hex')}:${scryptSync(PASSWORD, s, 64).toString('hex')}`, id); }
e.db.raw.exec('PRAGMA journal_mode=DELETE; VACUUM'); e.db.raw.close();
const company = { built: new Date().toISOString(), stamp: createHash('sha256').update(JSON.stringify([meta(), schema])).digest('hex').slice(0, 16), db: gzipSync(readFileSync(db), { level: 9 }).toString('base64') };
rmSync(tmp, { recursive: true, force: true });

rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const copy = (from, to) => cpSync(join(root, from), join(out, to), { recursive: true });
for (const f of ['app.js', 'ui.js', 'editor.js', 'admin.js', 'style.css', 'fonts']) copy(`public/${f}`, f);
for (const f of ['shared', 'modules', 'server/modules']) copy(f, f);
for (const f of ['api', 'auth', 'clauses', 'db', 'demo', 'dsl', 'engine', 'rbac', 'reports', 'rules', 'settings', 'print', 'util']) copy(`server/${f}.js`, `server/${f}.js`);
for (const f of ['preview.js', 'guide.js', 'flows.js', 'node.js', 'vendor']) copy(`demo/${f}`, `demo/${f}`);
copy('server/fonts', 'fonts'); copy('demo/index.html', 'index.html');
// Browsers have no "node:" modules: point those imports at the stand-ins.
for (const f of readdirSync(out, { recursive: true }).filter((x) => /^(server|modules)\b.*\.js$/.test(x))) { const p = join(out, f), s = readFileSync(p, 'utf8'), t = s.replace(/from 'node:[\w/]+'/g, `from '${relative(dirname(p), join(out, 'demo/node.js')).replaceAll('\\', '/')}'`); if (t !== s) writeFileSync(p, t); }
writeFileSync(join(out, 'company.json'), JSON.stringify(company, null, 1));
console.log(`Demo built in ${out}`);
