import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createEngine } from './engine.js';
import { routes } from './api.js';
import { HttpError } from './util.js';
import { makePrinter } from './print.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const STATIC = { '/': 'public/index.html' };
for (const f of ['app.js', 'ui.js', 'editor.js', 'admin.js', 'style.css', 'fonts/inter.woff2', 'fonts/inter-ext.woff2']) STATIC[`/${f}`] = `public/${f}`;
for (const f of ['sheet', 'zip', 'pdf', 'export', 'settings', 'access', 'layout', 'calc', 'checks', 'sampling']) STATIC[`/shared/${f}.js`] = `shared/${f}.js`;
// Only the browser half of a department module is served.
for (const f of ['design/logic', 'design/screen', 'qms/logic', 'qms/capa', 'qms/screen', 'production/logic', 'production/screen', 'qc/logic', 'qc/screen', 'maintenance/logic', 'maintenance/screen', 'purchase/logic', 'purchase/screen', 'stores/logic', 'stores/screen', 'regulatory/sets', 'regulatory/logic', 'regulatory/screen']) STATIC[`/modules/${f}.js`] = `modules/${f}.js`;
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };
const JSON_LIMIT = 4e6, FILE_LIMIT = 25e6;

const readBody = (req, limit) => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on('data', (d) => { n += d.length; if (n > limit) { no(new HttpError(413, 'Too large.')); req.resume(); req.removeAllListeners('data'); } else parts.push(d); });
  req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
});

export function createServer(e, { secure = false, setupCode } = {}) {
  const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`;
  const printer = makePrinter(e);
  return http.createServer(async (req, res) => {
    const send = (status, body, h = {}) => { res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(body ?? null)); };
    try {
      const url = new URL(req.url, 'http://x'), path = url.pathname;
      if (req.method === 'GET' && Object.hasOwn(STATIC, path)) { const f = STATIC[path]; res.writeHead(200, { ...HEADERS, 'Content-Type': MIME[extname(f)], 'Cache-Control': 'no-cache' }); return res.end(await readFile(join(ROOT, f))); }
      if (!path.startsWith('/api/')) throw new HttpError(404, 'Not found.');
      if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new HttpError(403, 'Cross-site request refused.');
      const token = /(?:^|;\s*)sid=([0-9a-f]{64})/.exec(req.headers.cookie ?? '')?.[1], user = e.auth.session(token);
      const upload = req.method === 'POST' && /^\/api\/record\/(\d+)\/files$/.exec(path);
      if (upload) { if (!user || user.must_change) throw new HttpError(401, 'Please sign in.'); e.attach(user, upload[1], url.searchParams.get('name'), await readBody(req, FILE_LIMIT)); return send(200, { ok: true }); }
      let body = {};
      if (req.method !== 'GET') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
        try { body = JSON.parse(String(await readBody(req, JSON_LIMIT)) || '{}') ?? {}; } catch (x) { if (x instanceof HttpError) throw x; throw new HttpError(400, 'Invalid JSON.'); }
      }
      const key = `${req.method} ${path}`;
      if (key === 'GET /api/session') return send(200, { user, setup: !e.auth.hasUsers() });
      if (key === 'POST /api/setup') {
        if (e.auth.hasUsers()) throw new HttpError(409, 'Already set up.');
        if (!setupCode || body.code !== setupCode) throw new HttpError(403, 'Wrong setup code. It is printed in the server window.');
        e.auth.create(null, { ...body, admin: true, role_ids: [] }, false);
        return send(200, { ok: true }, { 'Set-Cookie': cookie(e.auth.login(body.username, body.password), 43200) });
      }
      if (key === 'POST /api/login') return send(200, { ok: true }, { 'Set-Cookie': cookie(e.auth.login(body.username, body.password), 43200) });
      if (key === 'POST /api/logout') { e.auth.logout(token); return send(200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
      if (!user) throw new HttpError(401, 'Please sign in.');
      if (key === 'POST /api/password') { e.auth.changePassword(user, body.old, body.next); return send(200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
      if (user.must_change) throw new HttpError(403, 'Change your password first.');
      const file = req.method === 'GET' && /^\/api\/file\/(\d+)$/.exec(path);
      if (file) { const a = e.attachment(user, file[1]); res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'Cache-Control': 'no-store' }); return res.end(a.content); }
      const print = req.method === 'POST' && /^\/api\/print\/(record|register|report)\/(\w+)$/.exec(path);
      if (print) { const f = printer[print[1]](user, print[2], body); res.writeHead(200, { ...HEADERS, 'Content-Type': f.type, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'no-store' }); return res.end(f.data); }
      for (const r of routes) { const m = r.method === req.method && r.re.exec(path); if (m) return send(200, r.fn({ e, user, params: m.groups ?? {}, query: Object.fromEntries(url.searchParams), body })); }
      throw new HttpError(404, 'Not found.');
    } catch (x) {
      if (!(x instanceof HttpError)) console.error(x);
      if (!res.headersSent) send(x.status ?? 500, { error: x instanceof HttpError ? x.message : 'Something went wrong on the server. Nothing was saved.', problems: x.problems });
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = createEngine(process.env.DB_PATH ?? 'data/qms.db'), port = Number(process.env.PORT ?? 3000), host = process.env.HOST ?? '127.0.0.1';
  const setupCode = e.auth.hasUsers() ? undefined : randomBytes(4).toString('hex');
  createServer(e, { secure: process.env.SECURE_COOKIE === '1', setupCode }).listen(port, host, () => { console.log(`Running at http://${host}:${port}`); if (setupCode) console.log(`First start. Setup code: ${setupCode}`); });
}
