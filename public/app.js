import { S, $, PRE, api, applyLook, badge, bars, btn, card, day, dept, dialog, errBox, fieldsOf, fmt, go, h, heading, icon, iconBtn, isoLocal, nice, crumbs, reveal, optLab, optVal, outputDialog, recLink, renderBlocks, tabset, toast, when } from './ui.js';
import { blocksInput } from './editor.js';
import { capaTools, canSeeBoard, qmsHome, qmsTabs, qmsTools } from './modules/qms/screen.js';
import { canSeeFloor, prodHome, prodTabs, prodTools } from './modules/production/screen.js';
import { canSeeBuying, purHome, purTabs, purTools } from './modules/purchase/screen.js';
import { canSeeReg, regHome, regTabs, regTools } from './modules/regulatory/screen.js';
import { canSeeStores, storesHome, storesTabs, storesTools } from './modules/stores/screen.js';
import { canSeeWorkshop, mntHome, mntTabs, mntTools } from './modules/maintenance/screen.js';
import { canSeeLab, controlChart, qcHome, qcTabs, qcTools } from './modules/qc/screen.js';
import { signals } from './modules/qc/logic.js';
import { canSeeDesign, designHome, designTools, manyPage, projectTabs, riskMatrix } from './modules/design/screen.js';
import { designPage, rolePage, rolesPage, usersPage } from './admin.js';
import { layoutOf } from './shared/layout.js';
import { toBlocks } from './shared/sheet.js';
let M, T, USERS;

/* ---------- value display ---------- */
function show(f, v, refs) {
  if (nice(v)) return h('span', { cls: 'soft' }, '–');
  if (f.type === 'ref') return h('span', {}, [].concat(v).map((id, i) => [i ? h('br') : null, refs[id] ? recLink(refs[id]) : `#${id}`]));
  if (f.type === 'user') return USERS[v]?.name ?? `User ${v}`;
  if (f.type === 'select' || f.type === 'multi') return [].concat(v).map((x) => optLab(f.options.find((o) => optVal(o) === x) ?? x)).join(', ');
  if (f.type === 'number') return fmt(v);
  if (f.type === 'date') return h('span', { cls: 'nw' }, day(v));
  if (f.type === 'blocks') return renderBlocks(v);
  if (f.type === 'table') return h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, f.cols.map((c) => h('th', { cls: c.type === 'number' ? 'num' : '' }, c.label)))), h('tbody', {}, v.map((r) => h('tr', {}, f.cols.map((c) => h('td', { cls: c.type === 'number' ? 'num' : '' }, c.options && r[c.key] === 'Fail' ? h('span', { cls: 'st bad' }, 'Fail') : show(c, r[c.key], refs))))))));
  return String(v);
}

/* ---------- inputs ---------- */
let uid = 0;
function picker(f, get, set, refs) {
  const box = h('div', { cls: 'pick' }), id = `p${++uid}`;
  const draw = () => {
    S.dirty ||= box.childNodes.length > 0;
    const vals = [].concat(get() ?? []), drop = h('div', { cls: 'drop hide' });
    const find = async (q) => {
      let rows = [];
      try { if (f.target === '*') rows = q.length > 1 ? await api(`/api/search?q=${encodeURIComponent(q)}`) : []; else for (const t of [].concat(f.target)) if (T[t]) rows.push(...(await api(`/api/records?type=${t}&limit=20&q=${encodeURIComponent(q)}${f.states ? `&states=${f.states}` : ''}`)).rows); } catch (e) { toast(e.message); }
      rows = rows.filter((r) => !vals.includes(r.id));
      drop.replaceChildren(...(rows.length ? rows.map((r) => h('button', { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => { refs[r.id] = r; set(f.many ? [...vals, r.id] : r.id); draw(); } }, `${r.number} ${r.title} `, badge(r.type, r.status))) : [h('p', { cls: 'soft small', style: 'padding:10px;margin:0' }, f.target === '*' ? 'Type a number or title' : `Nothing to choose${f.states ? ` (must be ${f.states.map((s) => T[[].concat(f.target)[0]]?.flow.states[s]?.label.toLowerCase() ?? s).join(' or ')})` : ''}`)]));
      drop.classList.remove('hide');
    };
    let t; const input = (f.many || !vals.length) && h('input', { id, placeholder: 'Search…', autocomplete: 'off', 'aria-label': f.label, onfocus: () => find(input.value), oninput: () => { clearTimeout(t); t = setTimeout(() => find(input.value), 180); }, onblur: () => setTimeout(() => { if (!drop.contains(document.activeElement)) drop.classList.add('hide'); }, 150) });
    box.replaceChildren(...vals.map((v) => h('span', { cls: 'sel' }, refs[v] ? `${refs[v].number} ${refs[v].title}` : `#${v}`, h('button', { type: 'button', 'aria-label': 'Remove', onclick: () => { set(f.many ? vals.filter((x) => x !== v) : null); draw(); } }, '×'))), ...(input ? [input, drop] : []));
  };
  draw(); box.dataset.key = f.key; box.redraw = draw; return box;
}
function input(f, data, refs) {
  const get = () => data[f.key], set = (v) => { data[f.key] = v; S.dirty = true; }, a = { id: `f${++uid}`, 'aria-label': f.label, onchange: (e) => set(e.target.value) };
  switch (f.type) {
    case 'area': return h('textarea', { ...a, value: get() ?? '' });
    case 'number': return h('input', { ...a, type: 'number', step: 'any', min: f.min, max: f.max, value: get() ?? '' });
    case 'date': return h('input', { ...a, type: 'date', value: get() ?? '' });
    case 'select': return h('select', a, h('option', { value: '' }, ''), f.options.map((o) => h('option', { value: optVal(o), selected: optVal(o) === get() }, optLab(o))));
    case 'user': return h('select', { ...a, onchange: (e) => set(e.target.value ? +e.target.value : null) }, h('option', { value: '' }, ''), M.users.filter((u) => u.active || u.id === get()).map((u) => h('option', { value: u.id, selected: u.id === get() }, u.name)));
    case 'multi': return h('div', { cls: 'opts' }, f.options.map((o) => h('label', {}, h('input', { type: 'checkbox', checked: (get() ?? []).includes(optVal(o)), onchange: (e) => set(e.target.checked ? [...(get() ?? []), optVal(o)] : (get() ?? []).filter((x) => x !== optVal(o))) }), optLab(o))));
    case 'ref': return picker(f, get, set, refs);
    case 'blocks': { const el = blocksInput(f, data, (rec) => { if ([].concat(data.sources ?? []).includes(rec.id)) return; refs[rec.id] = rec; data.sources = [...(data.sources ?? []), rec.id]; el.closest('form')?.querySelector('[data-key=sources]')?.redraw(); }); return el; }
    case 'table': {
      const fixed = f.cols.some((c) => c.copied), box = h('div', {}), draw = () => {
        const rows = data[f.key] ??= [];
        box.replaceChildren(h('div', { cls: !rows.length ? 'hide' : f.cols.length > 7 && !f.cols.some((c) => c.type === 'ref') ? 'scroll' : '' }, h('table', { cls: 'rows' }, h('thead', {}, h('tr', {}, f.cols.map((c) => h('th', { cls: c.req ? 'reqd' : '' }, c.label)), fixed ? null : h('th'))), h('tbody', {}, rows.map((r, i) => h('tr', {}, f.cols.map((c) => h('td', { cls: c.sys || c.type === 'number' ? 'n' : ['text', 'area', 'ref'].includes(c.type) ? 'w' : '' }, c.sys ? h('span', { cls: 'soft' }, c.type === 'ref' ? (refs[r[c.key]]?.title ?? '–') : r[c.key] === undefined ? (c.copied ? '–' : 'On save') : fmt(r[c.key])) : input(c, r, refs))), fixed ? null : h('td', {}, h('button', { type: 'button', cls: 'link', 'aria-label': `Remove row ${i + 1}`, onclick: () => { rows.splice(i, 1); S.dirty = true; draw(); } }, 'Remove'))))))), fixed ? h('p', { cls: 'soft small' }, rows.length ? 'The rows come from another record.' : 'The rows are filled in by the system.') : h('button', { type: 'button', onclick: () => { rows.push({}); draw(); } }, 'Add row'));
      }; draw(); return box;
    }
    default: return h('input', { ...a, value: get() ?? '' });
  }
}
const isWide = (f) => ['area', 'table', 'blocks'].includes(f.type) || (f.type === 'multi' && f.options.length > 6);
const formSection = (name, fields, data, refs, needs = []) => h('section', { cls: 'cardbox' }, h('h2', { cls: 'sect' }, name), h('div', { cls: 'form' }, fields.filter((f) => !f.sys).map((f) => h('div', { cls: isWide(f) ? 'wide' : '' }, h('span', { cls: `lab ${f.req ? 'reqd' : ''}` }, f.label, !f.req && needs.includes(f.key) ? h('span', { cls: 'soft', style: 'font-weight:400' }, ' (needed for the next step)') : null), input(f, data, refs)))));

/** One form, one tab per section. problems from the server lead back to the tab they belong to. */
const formTabs = (secs, data, refs, needs, open) => {
  const box = tabset(secs.map(([k, fs]) => ({ label: k, body: formSection(k, fs, data, refs, needs) }))); if (open) box.show(open);
  box.wrong = (x) => { box.flag(secs.filter(([, fs]) => x.problems?.some((p) => fs.some((f) => p.startsWith(f.label)))).map(([k]) => k)); const lab = [...box.querySelectorAll('.form > div > .lab')].find((l) => x.problems?.some((p) => p.startsWith(l.firstChild.textContent))); if (lab) reveal(lab); }; return box;
};
/** The form of a record over the sections that can be edited. Another form chosen in it, such as 8D, redraws it. */
function recordForm(t, sections, data, refs, needs, open) {
  const by = t.layout?.by, box = h('div'), secs = () => layoutOf(t, data).map(([k, fs]) => [k, fs.filter((f) => sections.includes(f.section) && !f.sys)]).filter(([, fs]) => fs.length); let at, form;
  const draw = (label) => { at = by && data[by]; form = formTabs(secs(), data, refs, needs, label); box.replaceChildren(form); };
  if (by) box.addEventListener('change', () => { if (data[by] !== at) draw(secs().find(([, fs]) => fs.some((f) => f.key === by))?.[0]); });
  draw(open); box.wrong = (x) => form.wrong(x); return box;
}
const saveNote = (n) => (n > 1 ? h('span', { cls: 'small soft tabnote' }, 'Saves all tabs together.') : null);

/* ---------- pages ---------- */
const FLOW = [['marketing', 'Market need'], ['rnd', 'Design'], ['regulatory', 'Approve'], ['purchase', 'Buy'], ['stores', 'Store'], ['production', 'Make'], ['qc', 'Check'], ['service', 'Support'], ['qa', 'Improve']];
async function home() {
  const d = await api('/api/home'), openIn = (k) => Object.values(d.counts[k] ?? {}).reduce((n, x) => n + x.open, 0);
  const late = new Set(d.work.due.filter((r) => /^(Overdue|Lapsed)/.test(r.why)).map((r) => T[r.type]?.dept));
  const work = (title, rows, none) => card([title, h('span', { cls: 'count' }, rows.length)], rows.length ? h('ul', { cls: 'list' }, rows.map((r) => h('li', {}, recLink(r, 't'), h('span', { cls: 'small soft' }, /^(Overdue|Lapsed)/.test(r.why) ? h('span', { cls: 'st bad' }, r.why) : r.why, r.date ? ` ${day(r.date)}` : '')))) : h('p', { cls: 'soft' }, none));
  const off = d.kpis.filter((k) => k.ok === false).length, stops = FLOW.filter(([k]) => dept(k));
  return [
    h('section', { cls: 'flow' }, h('h1', {}, !d.kpis.length ? `Welcome, ${M.me.name}` : off ? `${off} of ${d.kpis.length} quality indicators need attention` : 'All quality indicators are on target'), h('p', {}, stops.length ? 'Every stage hands its records to the next. An orange stop has overdue or lapsed work.' : 'You manage users, roles and defaults. Quality records need a role.'),
      stops.length ? h('div', { cls: 'line' }, stops.map(([k, l]) => h('a', { cls: `stop ${late.has(k) ? 'hot' : ''}`, href: `#d-${k}` }, h('strong', {}, l), h('span', {}, `${openIn(k)} open`)))) : null),
    tabset([{ label: 'My work', body: h('div', { cls: 'cols' }, work('Waiting for your signature', d.work.sign, 'Nothing to sign.'), work('Assigned to you', d.work.mine, 'Nothing assigned.'), work('Overdue and coming up', d.work.due, 'Nothing overdue.')) },
    d.kpis.length ? { label: 'Quality indicators', count: off, body: h('div', { cls: 'kpis' }, d.kpis.map((k) => h('a', { href: `#t-${k.type}` }, h('span', {}, k.label), h('b', {}, k.value === null ? '–' : `${fmt(k.value)}${k.unit}`), h('span', { cls: k.ok === null ? 'soft' : k.ok ? 'okay' : 'off' }, k.ok === null ? 'No data yet' : `${k.ok ? '✓ On target' : '✕ Off target'} (${k.target}${k.unit})`)))) } : null,
    d.nc || d.complaints ? { label: 'Trends', body: h('div', { cls: 'cols two' }, d.nc ? card('Nonconformities by category', d.nc.length ? bars(d.nc, 'Nonconformities', true) : h('p', { cls: 'soft' }, 'None recorded.')) : null, d.complaints ? card('Complaints received per month', bars(d.complaints, 'Complaints')) : null) } : null].filter(Boolean), 'home'),
  ];
}
async function department(k) {
  const m = dept(k); if (!m) throw new Error('Unknown department.');
  const counts = (await api('/api/home')).counts[k] ?? {}, board = k === 'qa' && canSeeBoard() ? qmsHome : k === 'rnd' && canSeeDesign() ? designHome : k === 'production' && canSeeFloor() ? prodHome : k === 'qc' && canSeeLab() ? qcHome : k === 'maintenance' && canSeeWorkshop() ? mntHome : k === 'purchase' && canSeeBuying() ? purHome : k === 'stores' && canSeeStores() ? storesHome : k === 'regulatory' && canSeeReg() ? regHome : null, stages = [...new Set(m.types.map((t) => t.stage))];
  const cards = (stage) => h('div', { cls: 'funcs' }, m.types.filter((t) => t.stage === stage).map((t) => h('a', { cls: 'func', href: `#t-${t.id}` }, h('strong', {}, t.name), h('p', {}, t.desc), h('div', { cls: 'row' }, h('span', { cls: 'small grow' }, `${counts[t.id]?.total ?? 0} ${counts[t.id]?.total === 1 ? 'record' : 'records'}, ${counts[t.id]?.open ?? 0} open`), t.restricted ? h('span', { cls: 'tag' }, 'Confidential') : null, h('span', { cls: 'tag', title: 'ISO 13485 clauses' }, t.clauses.join(', ') || 'Business')))));
  const tabs = board ? [...await board(), { label: 'Functions', body: stages.map((x) => h('section', { cls: 'part' }, x ? h('h2', {}, x) : null, cards(x))) }] : stages.map((x) => ({ label: x ?? 'Functions', body: cards(x) }));
  return [h('p', { cls: 'crumb' }, m.group), heading(m.name, m.purpose, k === 'qa' && T.page?.canCreate ? btn('plus', 'New page', () => go('new-page')) : null, k === 'qa' && T.document?.canCreate ? btn('plus', 'New document', () => go('new-document'), 'main') : null, k === 'rnd' && T.design_change?.canCreate ? btn('plus', 'New design change', () => go('new-design_change')) : null, k === 'rnd' && T.design_project?.canCreate ? btn('plus', 'New project', () => go('new-design_project'), 'main') : null, k === 'production' && T.work_order?.canCreate ? btn('plus', 'New work order', () => go('new-work_order'), 'main') : null, k === 'qc' && T.inspection_plan?.canCreate ? btn('plus', 'New inspection plan', () => go('new-inspection_plan'), 'main') : null, k === 'maintenance' && T.maintenance_order?.canCreate ? btn('plus', 'New maintenance order', () => go('new-maintenance_order'), 'main') : null, k === 'purchase' && T.purchase_order?.canCreate ? btn('plus', 'New purchase order', () => go('new-purchase_order'), 'main') : null, k === 'stores' && T.grn?.canCreate ? btn('plus', 'New goods receipt', () => go('new-grn'), 'main') : null, k === 'regulatory' && T.submission?.canCreate ? btn('plus', 'New submission', () => go('new-submission'), 'main') : null), tabset(tabs, `d-${k}`)];
}
const view = {};
/** The steps of a function: who does them, what is signed and what has to be filled in first. */
function workflow(t) {
  const label = (k) => t.flow.states[k].label, name = (k) => M.allModules.find((m) => m.key === k)?.name ?? k, field = (k) => fieldsOf(t).find((f) => f.key === k)?.label ?? k;
  const who = (x) => [...new Set(x.by.map((b) => { const [d, l] = b.split(':'); return b === 'member' ? 'People who may edit' : b === 'manager' ? 'Approvers' : d === '*' ? (l === 'manager' ? 'Any manager' : 'Any department') : `${name(d)} ${l === 'manager' ? 'manager' : 'staff'}`; }))].join(', ');
  return h('div', {}, h('ol', { cls: 'steps' }, Object.values(t.flow.states).filter((x) => !['off', 'bad'].includes(x.kind)).map((x) => h('li', { cls: 'was' }, x.label))),
    t.flow.transitions.length ? h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Step', 'From', 'To', 'Who', 'Signature', 'Needed first'].map((x) => h('th', {}, x)))), h('tbody', {}, t.flow.transitions.map((x) => h('tr', {}, h('td', { cls: 't' }, x.label), h('td', {}, x.from.map(label).join(', ')), h('td', {}, label(x.to)), h('td', {}, who(x), x.independent ? h('div', { cls: 'small soft' }, 'Not the author') : null), h('td', {}, x.sign || '–'), h('td', { cls: 't small' }, [...x.needs.map(field), ...(x.comment ? ['Reason'] : [])].join(', ') || '–')))))) : h('p', { cls: 'soft' }, 'The system moves these records. Nobody does a step here by hand.'));
}
async function listing(id) {
  const t = T[id]; if (!t) throw new Error('Unknown record type, or you have no access.');
  const s = view[id] ??= { q: '', status: '', board: M.settings.listView === 'board', flow: false, page: 0 }, box = h('div', { cls: 'cardbox' }), size = 500, cols = fieldsOf(t).filter((f) => f.l && !['table', 'area', 'blocks'].includes(f.type));
  const load = async () => {
    if (s.flow) return box.replaceChildren(workflow(t));
    const d = await api(`/api/records?type=${id}&limit=${size}&offset=${s.board ? 0 : s.page * size}&status=${s.status}&q=${encodeURIComponent(s.q)}`), all = Object.values(d.counts).reduce((a, b) => a + b, 0), states = Object.entries(t.flow.states);
    const chips = [h('button', { cls: `chip ${s.status ? '' : 'on'}`, onclick: () => { s.status = ''; s.page = 0; load(); } }, `All ${all}`), ...states.filter(([k]) => d.counts[k]).map(([k, x]) => h('button', { cls: `chip ${s.status === k ? 'on' : ''}`, onclick: () => { s.status = k; s.page = 0; load(); } }, `${x.label} ${d.counts[k]}`))];
    box.replaceChildren(...[h('div', { cls: 'filters' }, chips),
      !d.rows.length ? h('p', { cls: 'soft' }, all ? 'Nothing matches.' : `No ${t.name.toLowerCase()} records yet.${d.canCreate ? ' Create the first one with the button above.' : ''}`)
        : s.board ? h('div', { cls: 'board' }, states.filter(([k, x]) => x.kind !== 'off' || d.counts[k]).map(([k, x]) => { const rs = d.rows.filter((r) => r.status === k); return h('section', {}, h('strong', {}, `${x.label} (${rs.length})`), rs.map((r) => h('a', { cls: 'card', href: `#r-${r.id}` }, h('strong', {}, r.title), h('div', { cls: 'small soft' }, r.number, t.due && r.data[t.due] ? `, due ${day(r.data[t.due])}` : '')))); }))
        : [h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Number'), h('th', {}, 'Title'), h('th', {}, 'Status'), cols.map((c) => h('th', { cls: c.type === 'number' ? 'num' : '' }, c.label)))), h('tbody', {}, d.rows.map((r) => h('tr', { cls: 'go', onclick: (e) => { if (!e.target.closest('a')) go(`r-${r.id}`); } }, h('td', { cls: 'nw' }, h('a', { href: `#r-${r.id}` }, `${r.number}${r.rev > 1 ? ` r${r.rev}` : ''}`)), h('td', { cls: 't' }, r.title), h('td', {}, badge(id, r.status)), cols.map((c) => h('td', { cls: c.type === 'number' ? 'num' : '' }, show(c, r.data[c.key], d.refs)))))))),
          d.total > size ? h('div', { cls: 'row', style: 'margin-top:12px' }, h('button', { disabled: !s.page, onclick: () => { s.page--; load(); } }, 'Previous 500'), h('span', { cls: 'soft' }, `Records ${s.page * size + 1}–${Math.min(d.total, (s.page + 1) * size)} of ${d.total}`), h('button', { disabled: (s.page + 1) * size >= d.total, onclick: () => { s.page++; load(); } }, 'Next 500')) : null]].flat().filter(Boolean));
  };
  await load(); let tm;
  const may = (a) => M.me.can[id]?.includes(a);
  return [crumbs(t), heading(t.name, [t.desc, ' ', t.clauses.length ? h('span', { cls: 'tag' }, `ISO 13485: ${t.clauses.join(', ')}`) : null],
    may('P') || may('X') ? btn('print', 'Print or download', () => outputDialog({ kind: 'register', id, title: t.name, print: may('P'), download: may('X'), base: { status: s.status, q: s.q }, landscape: cols.length > 3 })) : null, t.canCreate ? btn('plus', `New ${/^[A-Z]{2}/.test(t.name) ? t.name : t.name[0].toLowerCase() + t.name.slice(1)}`, () => go(`new-${id}`), 'main') : null),
    h('div', { cls: 'filters' }, h('input', { type: 'search', placeholder: 'Filter by number or title', 'aria-label': 'Filter', value: s.q, oninput: (e) => { clearTimeout(tm); tm = setTimeout(() => { s.q = e.target.value; s.page = 0; load(); }, 200); } }), h('div', { cls: 'seg inline' }, [['Table', false], ['Board', true], ['Workflow']].map(([l, v]) => h('label', {}, h('input', { type: 'radio', name: 'lv', checked: v === undefined ? s.flow : !s.flow && s.board === v, onchange: () => { s.flow = v === undefined; if (!s.flow) s.board = v; load(); } }), h('span', {}, l))))), box];
}
async function creating(id) {
  const t = T[id]; if (!t?.canCreate) throw new Error('You cannot create this record.');
  const init = S.draft?.type === id ? S.draft : { data: {}, refs: {} }; S.draft = null;
  const e = t.flow.states[t.flow.initial].edit, secs = Object.entries(t.sections).filter(([k]) => e === '*' || e.includes(k)), names = secs.map(([k]) => k), err = h('div');
  const today = isoLocal(new Date()).slice(0, 10), plus = (n, months) => { const d = new Date(`${today}T00:00:00Z`); if (months) d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }, q = M.settings;
  // Time limits come from the company defaults and can be changed on the record.
  const limit = { nc: ['due', plus(q.ncDays)], capa: ['due', plus(q.capaDays)], complaint: ['due', plus(q.complaintDays)], document: ['review_by', plus(q.reviewMonths, true)] }[id]; if (limit) init.data[limit[0]] ??= limit[1];
  for (const f of secs.flatMap(([, x]) => x)) if (f.type === 'date' && f.req && ['date', 'received', 'reported', 'detected'].includes(f.key)) init.data[f.key] ??= today;
  if (id === 'capa') init.data.method ??= '8D';
  const box = recordForm(t, names, init.data, init.refs);
  return [crumbs(t, true), heading(`New ${/^[A-Z]{2}/.test(t.name) ? t.name : t.name[0].toLowerCase() + t.name.slice(1)}`, t.desc), err,
    h('form', { onsubmit: async (ev) => { ev.preventDefault(); try { const r = await api(`/api/records/${id}`, 'POST', { data: init.data }); S.dirty = false; toast(`${r.number} saved`); go(`r-${r.id}`); } catch (x) { err.replaceChildren(errBox(x)); box.wrong(x); scrollTo(0, 0); } } }, box, h('div', { cls: 'row' }, h('button', { cls: 'main' }, 'Save'), h('button', { type: 'button', onclick: () => { S.dirty = false; go(`t-${id}`); } }, 'Cancel'), saveNote(secs.length)))];
}
async function record(id) {
  const v = await api(`/api/record/${id}`), r = v.record, t = T[r.type]; Object.assign($('main').dataset, { dept: t.dept, type: r.type });
  const edit = v.editable.filter((s) => t.sections[s]?.some((f) => !f.sys)), needs = t.flow.transitions.filter((x) => x.from.includes(r.status) && !/^(void|cancel|return|reject|revise)$/.test(x.action)).flatMap((x) => x.needs);
  const act = async (fn, msg) => { try { const x = await fn(); S.dirty = false; toast(msg); go(`r-${x?.id ?? r.id}`); return x; } catch (e) { err.replaceChildren(errBox(e)); wrong?.(e); scrollTo(0, 0); } }, err = h('div'), body = h('div'); let wrong, shown;
  const doStep = (a) => {
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'sigpw', value: PRE?.password }), cm = h('textarea', { required: a.comment, id: 'sigcm' });
    dialog(a.label, h('div', { cls: 'form' }, h('p', { cls: 'wide' }, `${r.number} rev ${r.rev}: ${r.title}`), h('div', { cls: 'wide' }, h('label', { for: 'sigcm', cls: a.comment ? 'reqd' : '' }, a.comment ? 'Reason' : 'Comment'), cm), a.sign ? h('div', { cls: 'wide' }, h('p', { cls: 'small' }, `By entering your password you sign as ${M.me.name}. Meaning: ${a.sign}.${PRE ? ' The demo has filled in the password.' : ''}`), h('label', { for: 'sigpw', cls: 'reqd' }, 'Password'), pw) : null), a.sign ? 'Sign' : 'Confirm', async () => { const x = await api(`/api/record/${r.id}/do/${a.action}`, 'POST', { password: pw.value, comment: cm.value, version: r.version }); toast(`${x.number}: ${T[x.type].flow.states[x.status].label}`); go(`r-${x.id}`); });
  };
  const read = () => {
    const pages = fieldsOf(t).filter((f) => f.type === 'blocks');
    const parts = [...pages.filter((f) => !nice(r.data[f.key]) || edit.includes(Object.keys(t.sections).find((s) => t.sections[s].includes(f)))).map((f) => ({ label: f.label, body: h('section', { cls: 'cardbox' }, nice(r.data[f.key]) ? h('div', { cls: 'empty' }, h('p', {}, 'There is no content yet.'), btn('plus', 'Write or add a table', () => editing())) : renderBlocks(r.data[f.key])) })),
      ...layoutOf(t, r.data).map(([s, fs]) => [s, fs.filter((f) => !pages.includes(f))]).filter(([, fs]) => fs.length).map(([s, fs]) => ({ label: pages.length ? `${s} details` : s, body: h('section', { cls: 'cardbox' }, h('h2', { cls: v.design || t.layout?.forms[r.data[t.layout.by]] ? '' : 'sect' }, v.design ? 'Project details' : pages.length ? `${s} details` : s), !fs.some((f) => edit.includes(f.section)) && fs.every((f) => nice(r.data[f.key])) ? h('p', { cls: 'soft' }, 'Nothing recorded here yet.') : h('dl', {}, fs.map((f) => h('div', { cls: isWide(f) && f.type !== 'multi' ? 'wide' : '' }, h('dt', {}, f.label), h('dd', {}, show(f, r.data[f.key], v.refs)))))) }))];
    // A project shows its own workspace; its fields are part of the overview.
    wrong = null; shown = tabset([...(v.design ? projectTabs(v, parts.map((x) => x.body)) : v.qms ? qmsTabs(v, parts) : v.prod ? prodTabs(v, parts) : v.qc ? qcTabs(v, parts) : v.mnt ? mntTabs(v, parts) : v.pur ? purTabs(v, parts) : v.stores ? storesTabs(v, parts) : v.reg ? regTabs(v, parts) : parts), ...about()], `r${r.id}`); body.replaceChildren(shown);
  };
  const editing = (more) => {
    const data = { ...structuredClone(r.data), ...more?.data }, refs = { ...v.refs, ...more?.refs }, box = recordForm(t, edit, data, refs, needs, shown.querySelector('.panel:not([hidden]) .parts [aria-current]')?.textContent ?? shown.now()); wrong = box.wrong;
    body.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); const out = {}; for (const s of edit) for (const f of t.sections[s]) if (!f.sys) out[f.key] = data[f.key] ?? null; await act(() => api(`/api/record/${r.id}`, 'PUT', { data: out, version: r.version }), 'Saved'); } }, box, h('div', { cls: 'row' }, h('button', { cls: 'main' }, 'Save'), h('button', { type: 'button', onclick: () => { S.dirty = false; err.replaceChildren(); read(); bar.classList.remove('hide'); } }, 'Cancel'), saveNote(edit.length))));
    bar.classList.add('hide');
  };
  const path = Object.entries(t.flow.states).filter(([k, s]) => (s.kind !== 'off' && s.kind !== 'bad') || k === r.status), at = path.findIndex(([k]) => k === r.status);
  const makes = Object.values(T).filter((x) => x.canCreate && x.id !== r.type).flatMap((x) => { const e = x.flow.states[x.flow.initial].edit, f = Object.entries(x.sections).filter(([s]) => e === '*' || e.includes(s)).flatMap(([, y]) => y).find((y) => y.type === 'ref' && [].concat(y.target).includes(r.type) && (!y.states || y.states.includes(r.status))); return f ? [[x, f]] : []; });
  const bar = h('div', { cls: 'row actions', },
    edit.length ? h('button', { onclick: () => editing() }, 'Edit') : null, edit.length ? (t.tools ?? []).map((x) => h('button', { onclick: () => act(() => api(`/api/record/${r.id}/tool/${x.id}`, 'POST'), 'Filled from live data. Review it before signing.') }, x.label)) : null,
    r.type === 'page' && T.document?.canCreate && !nice(r.data.content) ? btn('page', 'Build document', () => { const at = isoLocal(new Date()).slice(0, 10); S.draft = { type: 'document', data: { title: r.data.title, department: r.data.department, sources: [r.id], content: toBlocks(r.data.content).map((b) => (b.t === 'sheet' ? { ...b, from: `Copied from ${r.number} rev ${r.rev} on ${at}` } : b)) }, refs: { [r.id]: r } }; go('new-document'); }, 'main') : null,
    v.actions.map((a) => h('button', { cls: /^(void|cancel|return|reject|obsolete|deactivate|fail|lose|nogo|suspend|out|retire)$/.test(a.action) ? 'danger' : r.type === 'page' ? '' : 'main', disabled: !!a.blocked, title: a.blocked, onclick: () => doStep(a) }, a.label)),
    makes.length ? h('select', { 'aria-label': 'Create a linked record', style: 'width:auto;max-width:230px', onchange: (e) => { const [x, f] = makes[e.target.value]; S.draft = { type: x.id, data: { [f.key]: f.many ? [r.id] : r.id }, refs: { [r.id]: r } }; if (r.type !== 'design_project' && r.data.project && x.sections && fieldsOf(x).some((y) => y.key === 'project')) { S.draft.data.project = r.data.project; S.draft.refs[r.data.project] = v.refs[r.data.project]; } go(`new-${x.id}`); } }, h('option', {}, 'Create linked…'), makes.map(([x], i) => h('option', { value: i }, x.name))) : null, v.canPrint || v.canExport ? btn('print', 'Print or download', () => outputDialog({ kind: 'record', id: r.id, title: r.number, print: v.canPrint, download: v.canExport })) : null);
  const blocked = v.actions.find((a) => a.blocked), groups = Object.groupBy ? Object.groupBy(v.linked, (x) => x.type) : v.linked.reduce((o, x) => ((o[x.type] ??= []).push(x), o), {});
  const file = h('input', { type: 'file', cls: 'hide', onchange: async () => { const f = file.files[0]; if (!f) return; if (PRE) return act(() => PRE.attach(r.id, f), 'File attached'); const x = await fetch(`/api/record/${r.id}/files?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }); const j = await x.json(); if (x.ok) { toast('File attached'); route(); } else toast(j.error); } });
  /** What every record has: links, files, and who did what. */
  const about = () => [
    { label: 'Linked records', count: v.linked.length, body: h('section', { cls: 'cardbox' }, h('h2', { cls: 'sect' }, 'Linked records'), h('div', { cls: 'cols links' }, v.linked.length ? Object.entries(groups).map(([k, rs]) => h('details', { open: rs.length < 12 }, h('summary', {}, `${T[k]?.name ?? k} (${rs.length})`), h('ul', { cls: 'list' }, rs.map((x) => h('li', {}, recLink(x, 't'), badge(x.type, x.status)))))) : h('p', { cls: 'soft small' }, 'Nothing links here yet.'))) },
    { label: 'Files', count: v.attachments.length, body: h('section', { cls: 'cardbox' }, h('h2', { cls: 'sect' }, 'Files'), v.attachments.length ? h('ul', { cls: 'list' }, v.attachments.map((a) => h('li', {}, h('a', { href: `/api/file/${a.id}`, onclick: PRE && ((ev) => { ev.preventDefault(); PRE.save(a.name, PRE.attachment(a.id)); }) }, a.name), h('div', { cls: 'small soft' }, `${a.user_name}, ${when(a.at)}`)))) : h('p', { cls: 'soft small' }, 'No files.'), edit.length ? h('button', { cls: 'noprint', onclick: () => file.click() }, 'Attach file') : null, file) },
    { label: 'History', body: h('div', { cls: 'cols two' }, h('div', {}, card('Signatures', v.signatures.length ? h('ul', { cls: 'list' }, v.signatures.map((s) => h('li', {}, h('strong', {}, s.user_name), ` · ${s.meaning}`, h('div', { cls: 'small soft' }, when(s.at), s.comment ? `: ${s.comment}` : '')))) : h('p', { cls: 'soft small' }, 'Not signed yet.')), v.revisions.length > 1 ? card('Revisions', h('ul', { cls: 'list' }, v.revisions.map((x) => h('li', {}, h('a', { href: `#r-${x.id}` }, `Revision ${x.rev}`), ' ', badge(x.type, x.status))))) : null), card('Audit trail', h('ul', { cls: 'list' }, v.audit.map((a) => h('li', {}, h('strong', {}, a.user_name), ` · ${a.action}`, h('div', { cls: 'small soft' }, when(a.at)), a.detail.changes ? Object.entries(a.detail.changes).map(([k, [x, y]]) => { const f = fieldsOf(t).find((q) => q.key === k), s = (z) => (z === null ? 'empty' : typeof z === 'object' ? 'list' : f?.type === 'user' ? USERS[z]?.name : f?.type === 'ref' ? v.refs[z]?.number ?? `#${z}` : String(z).slice(0, 80)); return h('div', { cls: 'small' }, `${f?.label ?? k}: ${s(x)} → ${s(y)}`); }) : null, a.detail.note || a.detail.comment ? h('div', { cls: 'small' }, a.detail.note ?? a.detail.comment) : null))))) },
  ];
  read(); if (S.draft?.edit === r.id) { if (edit.length) editing(S.draft); S.draft = null; }
  return [crumbs(t, true),
    h('div', { cls: 'head', style: 'margin-bottom:12px' }, h('div', {}, h('h1', {}, r.title), h('p', { cls: 'soft', style: 'margin:6px 0 0' }, `${r.number}, revision ${r.rev} `, badge(r.type, r.status)))),
    h('ol', { cls: 'steps' }, path.map(([, s], i) => h('li', { cls: i === at ? 'now' : i < at ? 'was' : '', 'aria-current': i === at ? 'step' : null }, s.label))), err, bar,
    v.next ? h('div', { cls: 'row turn' }, h('span', { cls: 'soft' }, `${blocked ? blocked.blocked : 'Someone else does the next step.'} Next: ${v.next.label}.`), btn('', `Continue as ${v.next.name}`, () => PRE.be(v.next.user))) : blocked ? h('p', { cls: 'small soft' }, `"${blocked.label}" is waiting: ${blocked.blocked}`) : null,
    body,
  ];
}
const CHAPTERS = { 4: 'Quality system', 5: 'Management', 6: 'Resources', 7: 'Product realization', 8: 'Measurement and improvement' };
async function clauses() {
  const d = await api('/api/clauses');
  return [heading('ISO 13485:2016 coverage', 'Which function covers each clause, how many records exist as evidence, and which effective documents claim it. Labels are short working names, not the text of the standard.', M.me.can.document?.match(/[PX]/) ? btn('print', 'Print or download', () => outputDialog({ kind: 'report', id: 'clauses', title: 'ISO 13485 coverage', landscape: true, download: M.me.can.document.includes('X') })) : null),
    tabset(Object.entries(CHAPTERS).map(([n, name]) => ({ label: `${n} ${name}`, body: h('div', { cls: 'cardbox scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Clause', 'Requirement', 'Functions (records)', 'Effective documents'].map((x) => h('th', {}, x)))), h('tbody', {}, d.filter((c) => c.clause.split('.')[0] === n).map((c) => { const n = c.types.reduce((s, x) => s + (x.n ?? 0), 0); return h('tr', {}, h('td', {}, h('strong', {}, c.clause)), h('td', { cls: 't' }, c.label), h('td', {}, c.types.filter((x) => T[x.id]).map((x) => h('a', { href: `#t-${x.id}`, cls: 'tag', style: 'margin:0 6px 4px 0' }, `${T[x.id].name} (${x.n ?? 0})`)), n ? null : h('span', { cls: 'st open' }, 'No evidence yet')), h('td', {}, c.documents.length ? c.documents.map((x) => h('div', {}, recLink(x))) : h('span', { cls: 'soft' }, 'None'))); })))) })), 'clauses')];
}
async function skills() {
  const d = await api('/api/skills'), C = { competent: ['done', '✓ Competent'], expired: ['bad', '✕ Expired'], 'in training': ['open', 'In training'], missing: ['bad', '✕ Missing'] };
  return [heading('Skill matrix', 'Employees against approved courses. Production steps refuse operators who are not competent.', btn('print', 'Print or download', () => outputDialog({ kind: 'report', id: 'skills', title: 'Skill matrix', landscape: true, download: ['employee', 'training', 'course'].every((x) => M.me.can[x]?.includes('X')) }))), h('div', { cls: 'cardbox scroll' }, h('table', { cls: 'skill' }, h('thead', {}, h('tr', {}, h('th', {}, 'Employee'), d.courses.map((c) => h('th', {}, h('a', { href: `#r-${c.id}` }, c.title))))), h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, h('a', { href: `#r-${r.id}` }, r.name)), r.cells.map((c) => h('td', {}, C[c] ? h('span', { cls: `st ${C[c][0]}` }, C[c][1]) : '')))))))];
}
async function toolbox() {
  const risks = await api('/api/risks'), out = h('div', { role: 'status' }), out2 = h('div', { role: 'status' }), lot = h('input', { type: 'number', id: 'aql-lot', min: 1, value: 200 }), aql = h('select', { id: 'aql-v' }, M.aqls.map((x) => h('option', { selected: x === '1.0' }, x))), tight = h('select', { id: 'aql-t' }, h('option', { value: '' }, 'Normal'), h('option', { value: '1' }, 'Tightened'));
  const calc = async () => { try { const p = await api(`/api/tools/aql?lot=${lot.value}&aql=${aql.value}&tight=${tight.value}`); out.replaceChildren(h('p', {}, h('strong', {}, `Inspect ${p.sample}. Accept on ${p.accept}, reject on ${p.reject}.`), h('br'), h('span', { cls: 'soft' }, p.full ? 'The sample equals the whole lot.' : `Code letter ${p.letter}`))); } catch (e) { out.replaceChildren(errBox(e)); } };
  const vals = h('textarea', { id: 'cpk-v' }, '10.02 9.98 10.01 10.05 9.97 10.00 10.03 9.99 10.02 10.01 9.96 10.04'), lo = h('input', { id: 'cpk-l', type: 'number', step: 'any', value: 9.85 }), hi = h('input', { id: 'cpk-u', type: 'number', step: 'any', value: 10.15 }), f3 = (x) => (x === null || x === undefined ? '–' : x.toFixed(3));
  const out3 = h('div'); const cap = async () => { try { const values = vals.value.split(/[\s,;]+/).filter(Boolean).map(Number).filter(Number.isFinite), c = await api('/api/tools/capability', 'POST', { values, lsl: lo.value === '' ? undefined : +lo.value, usl: hi.value === '' ? undefined : +hi.value }); out2.replaceChildren(h('dl', {}, [['Cpk', f3(c.cpk)], ['Cp', f3(c.cp)], ['Ppk', f3(c.ppk)], ['Mean', f3(c.mean)], ['Control limits', `${f3(c.lcl)} to ${f3(c.ucl)}`], ['Points outside limits', c.out]].map(([k, x]) => h('div', {}, h('dt', {}, k), h('dd', {}, h('strong', {}, String(x))))))); out3.replaceChildren(controlChart({ points: values.map((v) => ({ v })), stats: c, min: lo.value === '' ? undefined : +lo.value, max: hi.value === '' ? undefined : +hi.value, signals: signals(values) })); } catch (e) { out2.replaceChildren(errBox(e)); out3.replaceChildren(); } };
  calc(); cap();
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'Quality tools'))), tabset([
    { label: 'AQL sampling', body: h('section', { cls: 'cardbox' }, h('h2', {}, 'AQL sampling'), h('p', { cls: 'soft small' }, 'Single sampling, general level II, after ISO 2859-1. Confirm against your copy of the standard.'), h('div', { cls: 'form' }, h('div', {}, h('label', { for: 'aql-lot' }, 'Lot size'), lot), h('div', {}, h('label', { for: 'aql-v' }, 'AQL %'), aql), h('div', {}, h('label', { for: 'aql-t' }, 'Inspection'), tight)), h('p', { style: 'margin-top:10px' }, h('button', { cls: 'main', onclick: calc }, 'Find plan')), out) },
    { label: 'Process capability', body: [h('section', { cls: 'cardbox' }, h('h2', {}, 'Process capability'), h('label', { for: 'cpk-v', cls: 'lab' }, 'Measurements in time order'), vals, h('div', { cls: 'form', style: 'margin-top:10px' }, h('div', {}, h('label', { for: 'cpk-l' }, 'Lower limit'), lo), h('div', {}, h('label', { for: 'cpk-u' }, 'Upper limit'), hi)), h('p', { style: 'margin-top:10px' }, h('button', { cls: 'main', onclick: cap }, 'Calculate')), out2), h('section', { cls: 'cardbox' }, h('h2', {}, 'Control chart'), out3)] },
    { label: 'Risk matrix', body: h('section', { cls: 'cardbox' }, h('h2', {}, 'Risk matrix, all projects'), riskMatrix(risks)) },
    ...designTools(), ...qmsTools(), prodTools(), qcTools(), mntTools(), purTools(), storesTools(), ...regTools(), capaTools(),
    { label: 'Tools in records', body: h('div', { cls: 'funcs' }, [['capa', '5-Why and 6M', 'Root cause analysis inside every CAPA.'], ['fmea', 'FMEA', 'Failure modes with RPN before and after action.'], ['concept', 'Concept selection', 'Concepts scored against weighted criteria.'], ['supplier_eval', 'Supplier scorecard', 'Quality, delivery and service, weighted.'], ['production_plan', 'MRP', 'Demand exploded into shortages.'], ['supplier_bill', 'Three-way match', 'Order, receipt and bill compared.'], ['market_study', 'Kano', 'Classify what users need.'], ['cost_of_quality', 'Cost of quality', 'Prevention, appraisal and failure costs.']].filter(([k]) => T[k]).map(([k, a, b]) => h('a', { cls: 'func', href: `#t-${k}` }, h('strong', {}, a), h('p', {}, b)))) }], 'tools')];
}
async function auditPage() {
  const rows = await api('/api/audit'), body = h('tbody'), out = h('div'), line = (a) => h('tr', {}, h('td', { cls: 'nw' }, when(a.at)), h('td', {}, a.user_name), h('td', {}, a.action), h('td', { cls: 'nw' }, a.record_id ? h('a', { href: `#r-${a.record_id}` }, a.number) : ''), h('td', { cls: 't small soft' }, JSON.stringify(a.detail).slice(0, 220)));
  body.append(...rows.map(line)); let last = rows.at(-1)?.id;
  const more = h('button', { onclick: async () => { const x = await api(`/api/audit?before=${last}`); body.append(...x.map(line)); last = x.at(-1)?.id; if (x.length < 200) more.remove(); } }, 'Older entries');
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'Audit trail'), h('p', { cls: 'soft' }, 'Every change, by whom and when. Entries are chained by hash, so edits made outside the system show up.')), h('button', { cls: 'main', onclick: async () => { const x = await api('/api/audit/verify'); out.replaceChildren(h('div', { cls: `note ${x.ok ? 'good' : 'bad'}` }, x.ok ? `Chain intact: ${x.entries} entries checked.` : `Chain broken at entry ${x.brokenAt}.`)); } }, 'Verify integrity')), out, h('div', { cls: 'cardbox scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Time', 'User', 'Action', 'Record', 'Detail'].map((x) => h('th', {}, x)))), body)), rows.length === 200 ? more : null];
}
/* ---------- shell ---------- */
const PAGES = { clauses, skills, tools: toolbox, audit: auditPage, users: () => usersPage(loadMeta), roles: rolesPage, design: () => designPage(loadMeta), home };
let seq = 0, at = '', guide; // guide: the extra screens of the demo
async function route() {
  if (S.dirty && !PRE && location.hash !== at && !confirm('Leave without saving? Your changes will be lost.')) { history.replaceState(null, '', at || '#home'); return; }
  S.dirty = false; at = location.hash;
  const x = location.hash.slice(1) || M.settings.start, n = ++seq, [, k, id] = /^(d|t|r|new|role|many)-(.+)$/.exec(x) ?? [], main = $('main'); if (!main) return;
  $('nav').classList.remove('show'); $('#layer').replaceChildren(); $('#tip').className = ''; applyLook();
  let out; try { out = await (k === 'd' ? department(id) : k === 't' ? listing(id) : k === 'r' ? record(id) : k === 'new' ? creating(id) : k === 'role' ? rolePage(id) : k === 'many' ? manyPage(id) : (PAGES[x] ?? home)()); } catch (e) { out = [errBox(e)]; }
  if (n !== seq) return;
  S.dirty = false; guide?.coach(); main.replaceChildren(...[out].flat(9).filter(Boolean)); scrollTo(0, 0);
  const type = k === 't' || k === 'new' ? id : k === 'r' ? main.dataset.type : k === 'many' ? id.replace(/-\d+$/, '') : null, owner = k === 'd' ? id : k === 'r' ? main.dataset.dept : T[type]?.dept;
  markMenu(k === 'role' ? ['#roles'] : [type && `#t-${type}`, owner && `#d-${owner}`, `#${x}`]);
  document.title = `${$('main h1')?.textContent ?? 'MedQMS'} | MedQMS`;
}
async function loadMeta() { M = await api('/api/meta'); T = Object.fromEntries(M.modules.flatMap((m) => m.types.map((t) => [t.id, { ...t, dept: m.key }]))); USERS = Object.fromEntries(M.users.map((u) => [u.id, u])); Object.assign(S, { M, T, USERS }); applyLook(); }
function password(forced) {
  const o = h('input', { type: 'password', id: 'pw-o', autocomplete: 'current-password' }), n = h('input', { type: 'password', id: 'pw-n', autocomplete: 'new-password' });
  dialog(forced ? 'Choose your own password' : 'Change password', h('div', { cls: 'form' }, h('div', { cls: 'wide' }, h('label', { for: 'pw-o' }, 'Current password'), o), h('div', { cls: 'wide' }, h('label', { for: 'pw-n' }, 'New password, 10 characters or more'), n)), 'Save', async () => { await api('/api/password', 'POST', { old: o.value, next: n.value }); toast('Password changed. Sign in again.'); start(); });
}
/* The menu has four levels: section, department, function group, function. */
const fold = (li, open, by = 'user') => { li.dataset.open = open ? by : ''; $('.tog', li).setAttribute('aria-expanded', String(open)); };
const toggle = (label) => h('button', { type: 'button', cls: 'tog', 'aria-expanded': 'false', 'aria-label': label, onclick: (e) => { const li = e.currentTarget.closest('li'); fold(li, !li.dataset.open); } }, icon('chevron'));
function branch(m) {
  const leaves = (types) => types.map((t) => h('li', {}, h('a', { href: `#t-${t.id}` }, t.name))), stages = [...new Set(m.types.map((t) => t.stage))];
  return h('li', { cls: 'dep' }, h('div', { cls: 'rowl' }, h('a', { href: `#d-${m.key}` }, icon(m.key), m.name), toggle(`Functions of ${m.name}`)),
    h('ul', {}, stages.map((stage) => { const types = m.types.filter((t) => t.stage === stage); if (!stage) return leaves(types); const b = toggle(stage); b.removeAttribute('aria-label'); b.prepend(stage); return h('li', { cls: 'grp' }, b, h('ul', {}, leaves(types))); })));
}
/** Marks the current page and opens the way to it. Branches the user opened stay open. */
function markMenu(want) {
  const links = [...document.querySelectorAll('nav a:not(.logo)')], now = want.map((x) => links.find((a) => a.getAttribute('href') === x)).find(Boolean);
  links.forEach((a) => { a.classList.toggle('on', a === now); if (a === now) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.querySelectorAll('nav li').forEach((li) => { const inside = li.contains(now); li.classList.toggle('in', inside); if (!$('.tog', li)) return; if (inside && !li.dataset.open) fold(li, true, 'auto'); else if (!inside && li.dataset.open === 'auto') fold(li, false); });
  document.querySelectorAll('nav details').forEach((d) => { if (d.contains(now)) d.open = true; else if (M.settings.groups === 'auto') d.open = false; });
  now?.scrollIntoView({ block: 'nearest' });
}
function shell() {
  const drop = h('div', { cls: 'drop hide' }); let t;
  const find = h('input', { type: 'search', id: 'find', placeholder: 'Search any record', 'aria-label': 'Search any record', oninput: () => { clearTimeout(t); t = setTimeout(async () => { const q = find.value.trim(), rs = q.length > 1 ? await api(`/api/search?q=${encodeURIComponent(q)}`) : []; drop.classList.toggle('hide', q.length < 2); drop.replaceChildren(...(rs.length ? rs.map((r) => h('button', { onclick: () => { drop.classList.add('hide'); find.value = ''; go(`r-${r.id}`); } }, `${r.number} ${r.title} `, badge(r.type, r.status))) : [h('p', { cls: 'soft', style: 'padding:10px;margin:0' }, 'Nothing found')])); }, 180); }, onblur: () => setTimeout(() => { if (!drop.contains(document.activeElement)) drop.classList.add('hide'); }, 180) });
  const link = (href, l, ic) => h('a', { href: `#${href}` }, icon(ic), l), groups = [...new Set(M.modules.map((m) => m.group))], mode = () => document.documentElement.style.colorScheme;
  $('#app').replaceChildren(h('a', { cls: 'skip', href: '#', onclick: (e) => { e.preventDefault(); const x = $('main'); x.tabIndex = -1; x.focus(); } }, 'Skip to content'), h('div', { cls: 'shell' }, h('nav', { 'aria-label': 'Main' }, h('a', { cls: 'logo', href: `#${M.settings.start}` }, M.settings.logo ? h('img', { src: M.settings.logo, alt: '' }) : h('span', { cls: 'mark' }, icon('clinical')), h('span', {}, 'MedQMS', h('small', {}, M.settings.company))),
    link('home', 'Home', 'home'), PRE ? link('flows', 'Workflows', 'flow') : null, T.page ? link('t-page', 'Pages', 'sheet') : null, link('clauses', 'ISO 13485 coverage', 'clauses'), ['employee', 'training', 'course'].every((x) => M.me.can[x]?.includes('V')) ? link('skills', 'Skill matrix', 'skills') : null, link('tools', 'Quality tools', 'tools'),
    groups.map((g) => h('details', { open: M.settings.groups === 'open' }, h('summary', {}, g), h('ul', {}, M.modules.filter((m) => m.group === g).sort((a, b) => (b.key === 'qa') - (a.key === 'qa')).map(branch)))),
    h('details', { open: true }, h('summary', {}, 'Settings'), M.me.caps.includes('audit') || M.me.admin ? link('audit', 'Audit trail', 'audit') : null, M.me.admin ? [link('users', 'Users', 'users'), link('roles', 'Roles and permissions', 'role')] : null, link('design', 'Design defaults', 'design'))),
    h('div', { cls: 'body' }, h('div', { cls: 'top' }, iconBtn('menu', 'Menu', () => $('nav').classList.toggle('show'), { cls: 'icon menu' }), h('div', { cls: 'find' }, icon('search'), find, drop), h('span', { cls: 'grow' }), PRE ? guide.people(async () => { await loadMeta(); await shell(); }) : h('span', { cls: 'who' }, h('strong', {}, M.me.name), h('span', { cls: 'small soft' }, M.me.role_names.join(', ') || (M.me.admin ? 'Administrator' : 'No role'))), PRE ? null : [btn('', 'Password', () => password(), 'link'), iconBtn('out', 'Sign out', async () => { S.dirty = false; await api('/api/logout', 'POST'); M = S.M = null; start(); })]), PRE ? h('div', { id: 'coach', cls: 'hide', role: 'region', 'aria-label': 'Workflow' }) : null, h('main'))));
  return route();
}
async function start() {
  $('#layer').replaceChildren(); at = location.hash;
  if (PRE) { await PRE.load(); guide = await import('./demo/guide.js'); PAGES.flows = guide.flowsPage; await loadMeta(); return shell(); }
  const s = await api('/api/session');
  if (s.user?.must_change) { $('#app').replaceChildren(); return password(true); }
  if (s.user) { await loadMeta(); return shell(); }
  const err = h('div'), f = (k, l, type = 'text', ac) => h('div', {}, h('label', { for: k, cls: 'lab' }, l), h('input', { id: k, name: k, type, required: true, autocomplete: ac }));
  $('#app').replaceChildren(h('div', { cls: 'login' }, h('div', {}, h('h1', {}, 'MedQMS'), h('p', {}, 'One connected system for a medical device company, from first user need to field service.')), h('div', {}, h('h2', {}, s.setup ? 'Create the administrator' : 'Sign in'), err, h('form', { onsubmit: async (e) => { e.preventDefault(); try { await api(s.setup ? '/api/setup' : '/api/login', 'POST', Object.fromEntries(new FormData(e.target))); location.hash = 'home'; start(); } catch (x) { err.replaceChildren(errBox(x)); } } }, s.setup ? [f('code', 'Setup code (shown in the server window)'), f('name', 'Full name')] : null, f('username', 'User name', 'text', 'username'), f('password', 'Password', 'password', 'current-password'), h('button', { cls: 'main' }, s.setup ? 'Create' : 'Sign in')))));
}
Object.assign(S, { route, start });
addEventListener('hashchange', route);
addEventListener('beforeunload', (e) => { if (S.dirty) e.preventDefault(); });
// Long writing sessions stay signed in while someone is actually typing.
let typed = 0; addEventListener('keydown', () => { typed = Date.now(); }, true);
if (!PRE) setInterval(() => { if (S.dirty && Date.now() - typed < 6e5) fetch('/api/session').catch(() => {}); }, 3e5);
start();
