// Serves the app from a snapshot instead of the real server. New pages, documents, roles and defaults live in this tab only.
import { samplingPlan, capability } from './shared/sampling.js';
import { effective } from './shared/access.js';
import { checkBlocks } from './shared/sheet.js';
import { recordPdf, recordSheets, registerRows, reportRows, tablePdf } from './shared/export.js';
import { csv, xlsx, zip } from './shared/zip.js';
import { problem } from './shared/settings.js';
import { FILE, MANY, designBoard, designDerive, designReport, parseMany, projectView } from './modules/design/logic.js';
import { VIEWS, caseRecords, qmsBoard, qmsReport, qmsView } from './modules/qms/logic.js';
import { derive as qmsDerive, guards as qmsGuards } from './modules/qms/rules.js';
import { VIEWS as PROD, batchRecords, prodBoard, prodIds, prodReport, prodView } from './modules/production/logic.js';
import { derive as prodDerive, guards as prodGuards } from './modules/production/rules.js';
import { VIEWS as LAB, qcBoard, qcIds, qcReport, qcView } from './modules/qc/logic.js';
import { derive as qcDerive, guards as qcGuards } from './modules/qc/rules.js';
import { VIEWS as WORKSHOP, equipmentRecords, mntBoard, mntIds, mntReport, mntView } from './modules/maintenance/logic.js';
import { derive as mntDerive, guards as mntGuards } from './modules/maintenance/rules.js';
import { VIEWS as BUYING, purBoard, purIds, purReport, purView, supplierRecords } from './modules/purchase/logic.js';
import { derive as purDerive, guards as purGuards } from './modules/purchase/rules.js';
import { VIEWS as SHELVES, lotRecords, storesBoard, storesIds, storesReport, storesView } from './modules/stores/logic.js';
import { derive as storesDerive, guards as storesGuards } from './modules/stores/rules.js';
const D = {}, copies = {}; let as = '', ME, TYPES, MODS, fonts, nextId = 900000;
const fail = (m, problems, x = {}) => { throw Object.assign(new Error(m), { problems, ...x }); };
const notHere = () => fail('This step works in the installed system.', ['There it runs its checks and records your signature. In this demo you can create records of design, quality, production, quality control, maintenance, purchase and stores, pages and documents, change the design, edit roles and download files.']);
const me = () => ME, V = (t) => me().can[t]?.includes('V');
const setMe = () => { const base = D['/api/meta'].me; if (!as) { ME = { ...base, admin: true }; return; } const r = D['/api/roles'].find((x) => String(x.id) === as); ME = { ...base, admin: false, role_names: [r.name], ...effective([r], Object.values(TYPES), MODS, Object.keys(D['/api/meta'].caps)) }; };
const canCreate = (t) => !t.system && (me().can[t.id]?.includes('C') || (!!t.open && me().caps.includes('raise')));
const brief = (r) => ({ id: r.id, type: r.type, number: r.number, rev: r.rev, title: r.title, status: r.status });
const find = (id) => D[`/api/record/${id}`]?.record;
const every = () => Object.entries(D).filter(([k]) => k.startsWith('/api/record/')).map(([, v]) => v.record);
const links = (r, field) => (field ? [].concat(r.data[field] ?? []) : Object.values(TYPES[r.type].sections).flat().flatMap((f) => (f.type === 'ref' ? [].concat(r.data[f.key] ?? []) : f.type === 'table' ? f.cols.filter((c) => c.type === 'ref').flatMap((c) => (r.data[f.key] ?? []).flatMap((x) => x[c.key] ?? [])) : [])));
const store = { get: find, all: (type, status) => every().filter((r) => r.type === type && (!status || r.status === status)).sort((a, b) => a.id - b.id), pointing: (id, type, field) => store.all(type).filter((r) => links(r, field).includes(id)).sort((a, b) => a.id - b.id),
  current: (id) => { const r = find(id); return r && every().filter((x) => x.number === r.number && ['approved', 'active'].includes(x.status)).sort((a, b) => b.rev - a.rev)[0]; },
  issued: (id) => Object.entries((D[`/api/record/${id}`]?.issued ?? []).reduce((o, m) => { o[m.item.id] = (o[m.item.id] ?? 0) + m.qty; return o; }, {})).map(([item, qty]) => ({ item: +item, qty })),
  moves: (id) => (D[`/api/record/${id}`]?.moves ?? []).slice().reverse() };
const ctxOf = () => ({ ...store, today: day0(), user: me(), has: () => false, deptsOf: () => ({}) });
const day0 = () => new Date().toISOString().slice(0, 10), live = (t) => t && (['page', 'document'].includes(t.id) || ['rnd', 'qa', 'production', 'qc', 'maintenance', 'purchase', 'stores'].includes(t.dept));
function make(t, input) { const data = check(t, structuredClone(input)), at = new Date().toISOString(), n = Math.max(0, ...D[`list:${t.id}`].rows.map((r) => +r.number.split('-')[1])) + 1; return put(t, { id: ++nextId, type: t.id, number: `${t.prefix}-${String(n).padStart(4, '0')}`, rev: 1, title: titled(t, data), status: t.flow.initial, data, created_by: me().id, updated_by: me().id, created_at: at, updated_at: at, version: 1 }); }
function designOf(v) { const d = projectView(store, v.record, day0()), add = (id) => { v.refs[id] = brief(find(id)); }; for (const l of [...Object.values(d), ...d.trace.flatMap((t) => [t.needs, t.outputs, t.verifications, t.validations, t.risks, t.testing])]) if (Array.isArray(l)) l.forEach((x) => typeof x === 'number' && add(x)); [...d.stale, ...d.retest].forEach((x) => { add(x.from); add(x.to); }); if (!V('risk')) d.heat = []; if (!V('design_task')) d.plan.tasks = []; v.design = d; }
const qmsBase = () => ({ today: day0(), clauses: Object.fromEntries(D['/api/clauses'].map((c) => [c.clause, c.label])) });
function qmsOf(v) {
  const t = TYPES[v.record.type]; if (!VIEWS.includes(t.id)) return; const add = (id) => { if (find(id)) v.refs[id] = brief(find(id)); };
  const q = v.qms = qmsView(ctxOf(), t, v.record, qmsGuards); if (!V('training')) q.readers = [];
  q.readers?.forEach((x) => { add(x.id); add(x.employee); }); for (const k of ['extensions', 'capas', 'copies', 'reviews', 'audits']) q[k]?.forEach(add); q.similar?.forEach((x) => add(x.id)); q.repeat?.ids.forEach(add); q.signal?.ids.forEach(add); q.signal?.capas.forEach(add);
}
function floorOf(v) {
  const t = TYPES[v.record.type], add = (id) => { if (find(id)) v.refs[id] = brief(find(id)); };
  if (PROD.includes(t.id)) { v.prod = prodView(ctxOf(), t, v.record, prodGuards); prodIds(v.prod).forEach(add); } else if (LAB.includes(t.id)) { v.qc = qcView(ctxOf(), t, v.record, qcGuards); qcIds(v.qc).forEach(add); } else if (WORKSHOP.includes(t.id)) { v.mnt = mntView(ctxOf(), t, v.record, mntGuards); mntIds(v.mnt).forEach(add); } else if (BUYING.includes(t.id)) { v.pur = purView(ctxOf(), t, v.record, purGuards); purIds(v.pur).forEach(add); } else if (SHELVES.includes(t.id)) { v.stores = storesView(ctxOf(), t, v.record, storesGuards); storesIds(v.stores).forEach(add); }
}
function check(t, data) {
  const problems = []; for (const f of Object.values(t.sections).flat()) { const v = data[f.key]; if (f.type === 'blocks' && v?.length) { const c = checkBlocks(v); problems.push(...c.problems); data[f.key] = c.blocks; } if (f.req && (v === undefined || v === null || v === '')) problems.push(`${f.label} is required`); if (v === null || v === '') delete data[f.key]; const num = (g, x, at) => { if (g.type === 'number' && x !== undefined && x !== '' && (Number.isNaN(+x) || +x < g.min || +x > g.max)) problems.push(`${at}${g.label} must be ${g.min ?? 0} to ${g.max ?? 'any number'}`); }; num(f, v ?? undefined, ''); if (f.type === 'table') (v ?? []).forEach((r, i) => f.cols.forEach((c) => { if (c.req && !c.sys && (r[c.key] ?? '') === '') problems.push(`${f.label} row ${i + 1}: ${c.label} is required`); num(c, r[c.key] ?? undefined, `${f.label} row ${i + 1}: `); })); }
  designDerive[t.id]?.(data); for (const d of [qmsDerive, prodDerive, qcDerive, mntDerive, purDerive, storesDerive]) d[t.id]?.(data, ctxOf());
  if (problems.length) fail('Please correct the record.', problems); return data;
}
function put(t, rec, old) {
  const list = D[`list:${t.id}`], refs = {}; for (const f of Object.values(t.sections).flat()) if (f.type === 'ref') for (const id of [].concat(rec.data[f.key] ?? [])) if (find(id)) refs[id] = brief(find(id)); Object.assign(list.refs, refs);
  if (!old) { list.rows.unshift(rec); list.counts[rec.status] = (list.counts[rec.status] ?? 0) + 1; for (const id of Object.keys(refs)) D[`/api/record/${id}`].linked.unshift(brief(rec)); }
  D[`/api/record/${rec.id}`] = { ...(old ?? { linked: [], signatures: [], attachments: [], audit: [], createdBy: D['/api/meta'].me.name }), record: rec, refs, revisions: [brief(rec)], editable: Object.keys(t.sections), actions: t.flow.transitions.filter((x) => x.from.includes(rec.status)).map((x) => ({ action: x.action, label: x.label, sign: x.sign, comment: !!x.comment, blocked: x.independent ? 'Someone who did not write this record must sign it.' : null })), canPrint: true, canExport: true };
  D[`/api/record/${rec.id}`].audit.unshift({ id: ++nextId, at: rec.updated_at, user_name: me().name, action: old ? 'edited' : 'created', detail: {} }); return structuredClone(rec);
}
const nameOf = (r) => (['lot', 'work_order'].includes(r?.type) ? r.data.lot_no : r?.title);
const titled = (t, data) => (t.titleT ?? '{title}').replace(/\{(\w+)\}/g, (_, k) => (Object.values(t.sections).flat().find((f) => f.key === k)?.type === 'ref' ? nameOf(find(data[k])) : data[k]) ?? '');
function ruleOk(t, by) { return by.some((r) => (r === 'member' ? me().can[t.id]?.includes('E') : r === 'manager' ? me().can[t.id]?.includes('A') : r.startsWith('*') ? Object.keys(me().roles).length : !!me().roles[r.split(':')[0]])); }
function view(id) {
  const v = D[`/api/record/${id}`]; if (!v || (as && !V(v.record.type))) fail('Record not found.'); const o = structuredClone(v), t = TYPES[v.record.type]; if (o.design || t.id === 'design_project') designOf(o); qmsOf(o); floorOf(o); const c = me().can[t.id] ?? ''; o.canPrint = c.includes('P'); o.canExport = c.includes('X');
  if (as) { if (!c.includes('E')) o.editable = []; o.actions = o.actions.filter((a) => ruleOk(t, t.flow.transitions.find((x) => x.action === a.action).by)); o.linked = o.linked.filter((x) => V(x.type)); } return o;
}
function meta() { const m = structuredClone(D['/api/meta']); m.me = me(); if (as) m.modules = m.modules.map((x) => ({ ...x, types: x.types.filter((t) => V(t.id) || canCreate(t)).map((t) => ({ ...t, canCreate: !!canCreate(t) })) })).filter((x) => x.types.length); return m; }
function list(q) { const l = D[`list:${q.type}`]; if (!V(q.type)) return { rows: [], total: 0, counts: {}, refs: {}, canCreate: true }; const s = (q.q || '').toLowerCase(), st = q.states?.split(',') ?? (q.status ? [q.status] : null), rows = l.rows.filter((r) => `${r.number} ${r.title}`.toLowerCase().includes(s) && (!st || st.includes(r.status))), o = +q.offset || 0; return structuredClone({ ...l, rows: rows.slice(o, o + (+q.limit || 100)), total: rows.length }); }
const saveRole = (id, b) => { const all = D['/api/roles']; if (!b.name?.trim()) fail('Give the role a name of up to 80 characters.'); if (all.some((r) => String(r.id) !== String(id) && r.name.toLowerCase() === b.name.trim().toLowerCase())) fail('A role with this name exists.'); let r = all.find((x) => String(x.id) === String(id)); if (!r) all.push((r = { id: ++nextId, users: [] })); Object.assign(r, structuredClone(b)); setMe(); return r; };
window.PREVIEW = {
  async load() { if (D['/api/meta']) return; for (const { k, v } of await (await fetch('data.json')).json()) D[k] = v; MODS = D['/api/meta'].modules.map((m) => m.key); TYPES = Object.fromEntries(D['/api/meta'].modules.flatMap((m) => m.types.map((t) => [t.id, { ...t, dept: m.key }]))); setMe(); },
  /** Lets the viewer look through the eyes of a role. */
  top(reload) { const s = document.createElement('select'), l = document.createElement('label'); l.className = 'viewas'; s.setAttribute('aria-label', 'See the system as a role'); s.append(new Option('See as: everything', ''), ...D['/api/roles'].filter((r) => r.active && !r.name.startsWith('Sample')).map((r) => new Option(`See as: ${r.name}`, r.id))); s.value = as; s.onchange = () => { as = s.value; setMe(); location.hash = 'home'; reload(); }; l.append(s); return l; },
  async api(path, method, body) {
    const u = new URL(path, 'http://x'), p = u.pathname, q = Object.fromEntries(u.searchParams); let m;
    if (p === '/api/tools/capability') return capability(body.values, body.lsl ?? NaN, body.usl ?? NaN);
    if (method === 'PUT' && p === '/api/settings') { const bad = Object.entries(body).map(([k, v]) => problem(k, v)).filter(Boolean); if (bad.length) fail('Please correct the defaults.', bad); return Object.assign(D['/api/meta'].settings, body); }
    if (method !== 'GET' && (m = /^\/api\/roles(?:\/(\d+))?$/.exec(p))) return saveRole(m[1], body);
    if (method === 'POST' && (m = /^\/api\/records\/(\w+)$/.exec(p)) && live(TYPES[m[1]])) return make(TYPES[m[1]], body.data);
    if (method === 'POST' && (m = /^\/api\/design\/(\d+)\/many\/(\w+)$/.exec(p))) { const t = TYPES[m[2]], id = +m[1], ids = (n) => every().find((r) => r.data.project === id && r.number.toLowerCase() === n.toLowerCase())?.id, { rows, problems } = parseMany(t, MANY[m[2]], body.cells, { find: ids, users: D['/api/meta'].users }); if (problems.length) fail('Please correct the table. Nothing was saved.', problems); rows.forEach((r) => check(t, structuredClone(r = { ...r, project: id }))); return rows.map((r) => make(t, { ...r, project: id }).number); }
    if (p === '/api/qms') return structuredClone(qmsBoard(store, { ...qmsBase(), levels: TYPES.document.sections.Document.find((f) => f.key === 'level').options, kind: (r) => TYPES[r.type].flow.states[r.status].kind }));
    if (p === '/api/production') return structuredClone(prodBoard(ctxOf(), { today: day0(), types: TYPES, guards: prodGuards })); if (p === '/api/qc') return structuredClone(qcBoard(ctxOf(), { today: day0() }));
    if (p === '/api/maintenance') return structuredClone(mntBoard(ctxOf(), { today: day0() }));
    if (p === '/api/purchase') return structuredClone(purBoard(ctxOf(), { today: day0() })); if (p === '/api/stores') return structuredClone(storesBoard(ctxOf(), { today: day0() }));
    if (p === '/api/design') return structuredClone(designBoard(store, day0()));
    if (method === 'PUT' && (m = /^\/api\/record\/(\d+)$/.exec(p)) && live(TYPES[find(m[1])?.type])) { const r = find(m[1]), t = TYPES[r.type]; r.data = check(t, { ...r.data, ...structuredClone(body.data) }); r.title = titled(t, r.data); r.updated_at = new Date().toISOString(); const row = D[`list:${t.id}`].rows.find((x) => x.id === r.id); Object.assign(row, structuredClone(r)); return put(t, r, D[`/api/record/${r.id}`]); }
    if (method !== 'GET') notHere();
    if (p === '/api/meta') return meta(); if ((m = /^\/api\/record\/(\d+)$/.exec(p))) return view(m[1]);
    if (p === '/api/records') return list(q); if (p === '/api/tools/aql') return samplingPlan(q.lot, q.aql, !!q.tight) ?? fail('Enter a lot size and an AQL.');
    if (p === '/api/search') return Object.entries(D).filter(([k]) => k.startsWith('list:') && V(k.slice(5))).flatMap(([, v]) => v.rows).filter((r) => `${r.number} ${r.title}`.toLowerCase().includes(q.q.toLowerCase())).slice(0, 25);
    if (p === '/api/audit' && q.before) return [];
    const v = D[p]; if (!v) fail('Not part of this preview.'); const o = structuredClone(v);
    if (p === '/api/home') { for (const l of Object.values(D).filter((x) => x.rows && live(TYPES[x.rows[0]?.type]))) { const t = l.rows[0].type; o.counts[TYPES[t].dept][t] = { total: l.rows.length, open: l.rows.filter((r) => TYPES[t].flow.states[r.status].kind === 'open').length }; } if (as) { o.kpis = o.kpis.filter((k) => V(k.type)); o.work.sign = o.work.sign.filter((r) => me().can[r.type]?.includes('A')); o.work.mine = []; o.work.due = o.work.due.filter((r) => me().can[r.type]?.includes('E')); if (!V('nc')) o.nc = null; if (!V('complaint')) o.complaints = null; } }
    return o;
  },
  async file(kind, id, o) {
    fonts ??= await Promise.all(['Regular', 'SemiBold'].map(async (n) => new Uint8Array(await (await fetch(`fonts/Inter-${n}.ttf`)).arrayBuffer()))); const assets = { regular: fonts[0], bold: fonts[1] }, M = D['/api/meta'], settings = M.settings, users = Object.fromEntries(M.users.map((u) => [u.id, u])), base = { ...o, by: me().name, at: new Date().toISOString() }, ctx = (refs) => ({ refs, users, settings, stateLabel: (r) => TYPES[r.type].flow.states[r.status].label }), clean = (s) => s.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 100); let data, name;
    try {
      const job = kind === 'report' && /^(trace|risks|file)_(\d+)$/.exec(id);
      if (job) {
        const p = find(job[2]), d = projectView(store, p, day0()), tab = (k) => designReport(k, p, d, { ref: find, state: (r) => TYPES[r.type].flow.states[r.status].label, typeName: (t) => TYPES[t].name, data: (x) => find(x)?.data }), t = tab(job[1]), sheets = (l) => xlsx(l.map((x) => ({ name: x.title.split(':')[0], head: true, filter: true, rows: x.rows })));
        name = `${clean(t.title)} ${base.at.slice(0, 10)}`;
        if (o.format === 'zip') { const files = [{ name: 'Index.pdf', data: tablePdf(assets, t, ctx({}), { ...base, landscape: true }) }, { name: 'Matrices.xlsx', data: sheets(['file', 'trace', 'risks'].map(tab)) }]; for (const [type, l] of [['design_project', [p.id]], ...FILE.map(([x, k]) => [x, d[k]])]) for (const x of l) { const v = view(x), r = v.record; files.push({ name: `${clean(TYPES[type].name)}/${clean(`${r.number} r${r.rev} ${r.title}`).slice(0, 90)}.pdf`, data: recordPdf(assets, TYPES[type], v, ctx(v.refs), base) }); } data = zip(files); }
        else data = o.format === 'pdf' ? tablePdf(assets, t, ctx({}), base) : o.format === 'csv' ? csv(t.rows) : sheets([t]);
      } else if (kind === 'report' && /^(qms|case|prod|batch|qc|mnt|equipment|pur|supplier|stores|item|lot)_/.test(id)) {
        const own = /^(?:case|batch|equipment|supplier|item|lot)_(\d+)$/.exec(id), [report, records] = { qms: [qmsReport], case: [qmsReport, caseRecords], prod: [prodReport], batch: [prodReport, batchRecords], qc: [qcReport], mnt: [mntReport], equipment: [mntReport, equipmentRecords], pur: [purReport], supplier: [purReport, supplierRecords], stores: [storesReport], item: [storesReport], lot: [storesReport, lotRecords] }[id.split('_')[0]], t = report(own ? id.split('_')[0] : id.slice(id.indexOf('_') + 1), ctxOf(), { ...qmsBase(), since: (r) => D[`/api/record/${r.id}`].signatures.filter((x) => x.to_status === 'approved').at(-1)?.at, state: (r) => TYPES[r.type].flow.states[r.status].label, dept: (k) => M.modules.find((m) => m.key === k)?.name ?? '', user: (x) => users[x]?.name ?? '', typeName: (k) => TYPES[k].name, ref: find }, +own?.[1]), sheet = () => xlsx([{ name: t.title.split(':')[0], head: true, filter: true, rows: t.rows }]);
        name = `${clean(t.title)} ${base.at.slice(0, 10)}`;
        data = o.format === 'pdf' ? tablePdf(assets, t, ctx({}), base) : o.format === 'csv' ? csv(t.rows) : o.format === 'xlsx' ? sheet() : zip([{ name: 'Index.pdf', data: tablePdf(assets, t, ctx({}), { ...base, landscape: true }) }, { name: 'Index.xlsx', data: sheet() }, ...records(ctxOf(), +own[1]).map((x) => { const v = view(x), r = v.record; return { name: `${clean(TYPES[r.type].name)}/${clean(`${r.number} r${r.rev} ${r.title}`).slice(0, 90)}.pdf`, data: recordPdf(assets, TYPES[r.type], v, ctx(v.refs), base) }; })]);
      } else if (kind === 'record') { const v = view(id), r = v.record, t = TYPES[r.type]; if (o.format !== 'xlsx' && settings.copies) base.copy = copies[id] = (copies[id] ?? 0) + 1; name = clean(`${r.data.code ? `${r.data.code} ` : ''}${r.number} r${r.rev} ${r.title}`); const pdf = () => recordPdf(assets, t, v, ctx(v.refs), base), book = () => xlsx(recordSheets(t, r, ctx(v.refs))); data = o.format === 'pdf' ? pdf() : o.format === 'xlsx' ? book() : zip([{ name: `${name}.pdf`, data: pdf() }, { name: `${name}.xlsx`, data: book() }]); }
      else { let tab; if (kind === 'register') { const l = list({ type: id, status: o.status, q: o.q, limit: 5000 }), t = TYPES[id]; tab = { title: t.name, note: t.desc, rows: registerRows(t, l.rows, ctx(l.refs), o.format === 'pdf' ? 'shown' : o.columns) }; } else tab = reportRows(id, D[`/api/${id}`], meta().allModules.map((m) => ({ ...m }))); name = `${clean(tab.title)} ${base.at.slice(0, 10)}`; data = o.format === 'pdf' ? tablePdf(assets, tab, ctx({}), base) : o.format === 'csv' ? csv(tab.rows) : xlsx([{ name: tab.title, head: true, filter: true, rows: tab.rows }]); }
    } catch (x) { if (x.chars) fail('This text uses a script the built-in PDF font does not have.', [x.message, 'Download it as Excel instead.']); throw x; }
    return { name: `${name}.${o.format}`, blob: new Blob([data], { type: { pdf: 'application/pdf', csv: 'text/csv', zip: 'application/zip', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }[o.format] }) };
  },
  async save(filename, blob) {
    if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) fail('Downloads are not available in this view.', ['Open the preview on claude.ai while signed in.']); try { await d.save({ filename, data: blob }); } catch (x) { fail(x?.code === 'declined' ? 'The download was cancelled.' : x?.message || 'The file could not be saved here.'); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  },
};
