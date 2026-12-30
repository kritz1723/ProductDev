// The demo server: the real engine in the browser, on a copy of the sample company. What a visitor changes stays in their own browser.
import { files, useSql } from './node.js';
import { FLOWS, PASSWORD, kit, perform, progress } from './flows.js';
import { routes } from '../server/api.js';
import { seed } from '../server/demo.js';
import { createEngine } from '../server/engine.js';
import { TYPES } from '../server/modules/index.js';
import { makePrinter } from '../server/print.js';
import { HttpError } from '../server/util.js';

const FRESH = 3 * 864e5, LIMIT = 2e6, EVERY = 'Sample: all departments';
let e, printer, stamp, who = '', run = null, redraw, timer;
const fail = (m, problems) => { throw new HttpError(422, m, problems); };

/* ---------- what stays between visits ---------- */
const idb = (mode, fn) => new Promise((ok) => { try { const q = indexedDB.open('medqms-demo', 1); q.onupgradeneeded = () => q.result.createObjectStore('state'); q.onerror = () => ok(); q.onsuccess = () => { try { const t = q.result.transaction('state', mode), r = fn(t.objectStore('state')); t.oncomplete = () => { q.result.close(); ok(r.result); }; t.onerror = t.onabort = () => ok(); } catch { ok(); } }; } catch { ok(); } });
const keepNow = () => { clearTimeout(timer); timer = 0; return idb('readwrite', (s) => s.put({ stamp, who, run, db: e.db.raw.bytes() }, 'now')); };
const keep = () => { timer ||= setTimeout(keepNow, 250); };
addEventListener('pagehide', () => { if (timer) keepNow(); });

/** The sample company as delivered. After some days it is built again here, so its dates still make sense. */
async function sample(SQL, d) {
  if (Date.now() - Date.parse(d.built) < FRESH) { const z = Uint8Array.from(atob(d.db), (c) => c.charCodeAt(0)); useSql(SQL, new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())); return createEngine('demo'); }
  document.querySelector('.boot')?.replaceChildren('Preparing the sample company for today…'); await new Promise((r) => setTimeout(r, 60)); useSql(SQL); return seed('demo');
}
function user() {
  const all = e.auth.list(), [kind, id] = who.split(':'), base = all.find((u) => u.username === 'approver');
  if (kind === 'role') { const r = e.rbac.list().find((x) => x.id === +id); if (r) return { ...base, admin: false, role_ids: [r.id], role_names: [r.name], ...e.rbac.effective([r.id]) }; }
  const u = all.find((x) => x.id === +id && x.active) ?? base; return u.role_names.includes(EVERY) ? { ...u, admin: true } : u;
}
const setWho = (id) => { who = `user:${id}`; keep(); };
/** Who can do the next step when the present person cannot. */
function next(id, actions) {
  const on = (l) => l.find((a) => !a.blocked && !/^(void|cancel|return|reject|revise|amend|obsolete|deactivate|retire|out|suspend|reopen|fail|writeoff)$/.test(a.action)); if (on(actions)) return null;
  for (const u of e.auth.list().filter((x) => x.active).sort((a, b) => a.id - b.id)) { let a; try { a = on(e.view(u, id).actions); } catch { continue; } if (a) return { user: u.id, name: u.name, label: a.label }; } return null;
}
const steps = () => { const f = FLOWS.find((x) => x.id === run.id), p = progress(e, TYPES, f, run.since), names = Object.fromEntries(e.auth.list().map((u) => [u.username, u])); return { flow: f, steps: p.map((s) => ({ ...s, who: names[s.by], rec: s.record && e.get(s.record) })), at: p.findIndex((s) => !s.done) }; };

window.PREVIEW = {
  password: PASSWORD, flows: FLOWS,
  async load() {
    if (e) return;
    try {
      const [SQL, d, old] = await Promise.all([globalThis.initSqlJs(), fetch('company.json').then((r) => r.json()), idb('readonly', (s) => s.get('now'))]); stamp = d.stamp;
      if (old?.stamp === stamp) { try { useSql(SQL, old.db); e = createEngine('demo'); who = old.who; run = old.run; } catch { e = null; } }
      e ??= await sample(SQL, d); printer = makePrinter(e); this.again = async () => { run = null; who = ''; e = await sample(SQL, d); printer = makePrinter(e); await keepNow(); };
    } catch (x) { document.querySelector('.boot')?.replaceChildren('The demo could not start in this browser. Please try a current version of Chrome, Edge, Firefox or Safari.'); throw x; }
  },
  async api(path, method = 'GET', body) {
    const u = new URL(path, 'http://x'), me = user();
    for (const r of routes) {
      const m = r.method === method && r.re.exec(u.pathname); if (!m) continue;
      let out; try { out = r.fn({ e, user: me, params: m.groups ?? {}, query: Object.fromEntries(u.searchParams), body: structuredClone(body ?? {}) }); } catch (x) { if (!(x instanceof HttpError)) { console.error(x); fail('Something went wrong. Nothing was saved.'); } throw x; } finally { if (method !== 'GET') keep(); }
      out = JSON.parse(JSON.stringify(out ?? null)); if (method === 'GET' && out?.record && out.actions) out.next = next(out.record.id, out.actions); return out;
    }
    throw new HttpError(404, 'Not found.');
  },
  async file(kind, id, options) {
    if (!files['Inter-Regular.ttf']) await Promise.all(['Regular', 'SemiBold'].map(async (n) => { files[`Inter-${n}.ttf`] = new Uint8Array(await (await fetch(`fonts/Inter-${n}.ttf`)).arrayBuffer()); }));
    const f = printer[kind](user(), id, options); keep(); return { name: f.name, blob: new Blob([f.data], { type: f.type }) };
  },
  async attach(id, f) { if (f.size > LIMIT) fail('In this demo a file can have up to 2 MB.'); e.attach(user(), id, f.name, new Uint8Array(await f.arrayBuffer())); keep(); },
  attachment: (id) => new Blob([e.attachment(user(), id).content]),
  async save(filename, blob) {
    if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) fail('Downloads are not available in this view.', ['Open the preview on claude.ai while signed in.']); try { await d.save({ filename, data: blob }); } catch (x) { fail(x?.code === 'declined' ? 'The download was cancelled.' : x?.message || 'The file could not be saved here.'); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },

  /* ---------- people ---------- */
  who: () => who || `user:${user().id}`,
  people: () => ({ users: e.auth.list().filter((u) => u.active).sort((a, b) => a.id - b.id), roles: e.rbac.list().filter((r) => r.active && r.name !== EVERY) }),
  onSwitch: (fn) => { redraw = fn; },
  async be(id) { if (`${id}` === this.who()) return; if (`${id}`.startsWith('role:')) { who = id; keep(); } else setWho(`${id}`.replace('user:', '')); await redraw(); },

  /* ---------- guided workflows ---------- */
  run: () => (run ? steps() : null),
  begin(id) { run = { id, since: e.db.get('SELECT max(id) n FROM records').n }; keep(); },
  end() { run = null; keep(); },
  /** The next step with sample data, done by its person. */
  step() { const { steps: l, at } = steps(), r = perform(e, l[at], run.since); keep(); return { record: e.get(r.id), user: l[at].who.id }; },
  /** Sample data for the next step, for someone who wants to save it themselves. */
  draft() {
    const { steps: l, at } = steps(), s = l[at], x = kit(e, run.since), old = s.data ? {} : s.rec.data; if (!s.data && !s.fill) return null;
    const data = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(s.data ? s.data(x) : s.fill(x, s.rec)))).filter(([k, v]) => old[k] === undefined || Array.isArray(v) && !old.date && !old.made)), refs = {}, add = (v) => { for (const id of [].concat(v ?? [])) { const r = e.get(id); if (r) refs[id] = { id: r.id, type: r.type, number: r.number, rev: r.rev, title: r.title, status: r.status }; } };
    if (!Object.keys(data).length) return null; const type = s.type ?? s.rec.type;
    for (const f of Object.values(TYPES[type].fields)) { if (f.type === 'ref') add(data[f.key]); if (f.type === 'table') for (const c of f.cols) if (c.type === 'ref') (data[f.key] ?? []).forEach((row) => add(row[c.key])); }
    return { type, data, refs, edit: s.data ? undefined : s.record };
  },
};
