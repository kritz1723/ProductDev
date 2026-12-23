/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
/** Builds elements; strings always become text nodes, so record content can never inject markup. */
function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) if (v !== undefined && v !== null && v !== false) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false)); return e;
}
const PRE = window.PREVIEW;
async function api(path, method = 'GET', body) {
  if (PRE) return PRE.api(path, method, body);
  const r = await fetch(path, { method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({ error: 'No answer from the server.' }));
  if (!r.ok) { if (r.status === 401 && M) { M = null; start(); } throw Object.assign(new Error(j.error), { problems: j.problems }); }
  return j;
}
let M, T, USERS, tt;
const toast = (m) => { $('#toast').textContent = m; clearTimeout(tt); tt = setTimeout(() => { $('#toast').textContent = ''; }, 4500); };
const go = (hash) => { if (location.hash === `#${hash}`) route(); else location.hash = hash; };
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en', { maximumFractionDigits: 4 }) : n);
const when = (s) => new Date(s).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const badge = (type, status) => { const s = T[type]?.flow.states[status]; return h('span', { cls: `st ${s?.kind ?? ''}` }, s?.label ?? status); };
const recLink = (r, cls) => h('a', { href: `#r-${r.id}`, cls }, `${r.number}${r.rev > 1 ? ` r${r.rev}` : ''} ${r.title}`);
const errBox = (e) => h('div', { cls: 'note bad', role: 'alert' }, h('strong', {}, e.message), e.problems?.length ? h('ul', {}, e.problems.map((p) => h('li', {}, p))) : null);
const optVal = (o) => o.value ?? o, optLab = (o) => o.label ?? o;
const fieldsOf = (t) => Object.values(t.sections).flat();
const dept = (k) => M.modules.find((m) => m.key === k);
const nice = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/* ---------- value display ---------- */
function show(f, v, refs) {
  if (nice(v)) return h('span', { cls: 'soft' }, '–');
  if (f.type === 'ref') return h('span', {}, [].concat(v).map((id, i) => [i ? h('br') : null, refs[id] ? recLink(refs[id]) : `#${id}`]));
  if (f.type === 'user') return USERS[v]?.name ?? `User ${v}`;
  if (f.type === 'select' || f.type === 'multi') return [].concat(v).map((x) => optLab(f.options.find((o) => optVal(o) === x) ?? x)).join(', ');
  if (f.type === 'number') return fmt(v);
  if (f.type === 'date') return h('span', { cls: 'nw' }, v);
  if (f.type === 'table') return h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, f.cols.map((c) => h('th', { cls: c.type === 'number' ? 'num' : '' }, c.label)))), h('tbody', {}, v.map((r) => h('tr', {}, f.cols.map((c) => h('td', { cls: c.type === 'number' ? 'num' : '' }, c.options && r[c.key] === 'Fail' ? h('span', { cls: 'st bad' }, 'Fail') : show(c, r[c.key], refs))))))));
  return String(v);
}

/* ---------- inputs ---------- */
let uid = 0;
function picker(f, get, set, refs) {
  const box = h('div', { cls: 'pick' }), id = `p${++uid}`;
  const draw = () => {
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
  draw(); return box;
}
function input(f, data, refs) {
  const get = () => data[f.key], set = (v) => { data[f.key] = v; }, a = { id: `f${++uid}`, 'aria-label': f.label, onchange: (e) => set(e.target.value) };
  switch (f.type) {
    case 'area': return h('textarea', { ...a, value: get() ?? '' });
    case 'number': return h('input', { ...a, type: 'number', step: 'any', min: f.min, max: f.max, value: get() ?? '' });
    case 'date': return h('input', { ...a, type: 'date', value: get() ?? '' });
    case 'select': return h('select', a, h('option', { value: '' }, ''), f.options.map((o) => h('option', { value: optVal(o), selected: optVal(o) === get() }, optLab(o))));
    case 'user': return h('select', { ...a, onchange: (e) => set(e.target.value ? +e.target.value : null) }, h('option', { value: '' }, ''), M.users.filter((u) => u.active || u.id === get()).map((u) => h('option', { value: u.id, selected: u.id === get() }, u.name)));
    case 'multi': return h('div', { cls: 'opts' }, f.options.map((o) => h('label', {}, h('input', { type: 'checkbox', checked: (get() ?? []).includes(optVal(o)), onchange: (e) => set(e.target.checked ? [...(get() ?? []), optVal(o)] : (get() ?? []).filter((x) => x !== optVal(o))) }), optLab(o))));
    case 'ref': return picker(f, get, set, refs);
    case 'table': {
      const box = h('div', {}), draw = () => {
        const rows = data[f.key] ??= [];
        box.replaceChildren(h('div', { cls: rows.length ? '' : 'hide' }, h('table', { cls: 'rows' }, h('thead', {}, h('tr', {}, f.cols.map((c) => h('th', { cls: c.req ? 'reqd' : '' }, c.label)), h('th'))), h('tbody', {}, rows.map((r, i) => h('tr', {}, f.cols.map((c) => h('td', {}, input(c, r, refs))), h('td', {}, h('button', { type: 'button', cls: 'link', 'aria-label': `Remove row ${i + 1}`, onclick: () => { rows.splice(i, 1); draw(); } }, 'Remove'))))))), h('button', { type: 'button', onclick: () => { rows.push({}); draw(); } }, 'Add row'));
      }; draw(); return box;
    }
    default: return h('input', { ...a, value: get() ?? '' });
  }
}
const isWide = (f) => ['area', 'table'].includes(f.type) || (f.type === 'multi' && f.options.length > 6);
const formSection = (name, fields, data, refs, needs = []) => h('section', { cls: 'sec' }, h('h2', {}, name), h('div', { cls: 'form' }, fields.filter((f) => !f.sys).map((f) => h('div', { cls: isWide(f) ? 'wide' : '' }, h('span', { cls: `lab ${f.req ? 'reqd' : ''}` }, f.label, !f.req && needs.includes(f.key) ? h('span', { cls: 'soft', style: 'font-weight:400' }, ' (needed for the next step)') : null), input(f, data, refs)))));

/* ---------- pages ---------- */
const FLOW = [['marketing', 'Market need'], ['rnd', 'Design'], ['regulatory', 'Approve'], ['purchase', 'Buy'], ['stores', 'Store'], ['production', 'Make'], ['qc', 'Check'], ['service', 'Support'], ['qa', 'Improve']];
async function home() {
  const d = await api('/api/home'), openIn = (k) => Object.values(d.counts[k] ?? {}).reduce((s, x) => s + x.open, 0);
  const late = new Set(d.work.due.filter((r) => /^(Overdue|Lapsed)/.test(r.why)).map((r) => T[r.type].dept));
  const work = (title, rows, none) => h('section', {}, h('h2', {}, `${title} (${rows.length})`), rows.length ? h('ul', { cls: 'list' }, rows.slice(0, 7).map((r) => h('li', {}, recLink(r, 't'), h('span', { cls: 'small soft' }, r.why, r.date ? ` · ${r.date}` : '')))) : h('p', { cls: 'soft' }, none), rows.length > 7 ? h('p', { cls: 'small soft' }, `and ${rows.length - 7} more`) : null);
  const off = d.kpis.filter((k) => k.ok === false).length, bars = (rows, name) => { const max = Math.max(1, ...rows.map((r) => r.value)); return h('div', { cls: 'bars', role: 'img', 'aria-label': `${name}: ${rows.map((r) => `${r.label} ${r.value}`).join(', ')}` }, rows.map((r) => h('div', { title: `${r.label}: ${r.value}` }, h('span', {}, r.label), h('i', { style: `--w:${r.value / max}` }, r.value)))); };
  return [
    h('section', { cls: 'flow' }, h('h1', {}, off ? `${off} of ${d.kpis.length} quality indicators need attention` : 'All quality indicators are on target'), h('p', {}, 'Every stage hands its records to the next. A coral stop has overdue or lapsed work.'),
      h('div', { cls: 'line' }, FLOW.map(([k, l]) => h('a', { cls: `stop ${late.has(k) ? 'hot' : ''}`, href: `#d-${k}` }, h('strong', {}, l), h('span', {}, `${openIn(k)} open`))))),
    h('div', { cls: 'cols' }, work('Waiting for your signature', d.work.sign, 'Nothing to sign.'), work('Assigned to you', d.work.mine, 'Nothing assigned.'), work('Overdue and coming up', d.work.due, 'Nothing overdue.')),
    h('h2', {}, 'Quality indicators'), h('div', { cls: 'kpis' }, d.kpis.map((k) => h('a', { href: T[k.type] ? `#t-${k.type}` : '#home' }, h('span', {}, k.label), h('b', {}, k.value === null ? '–' : `${fmt(k.value)}${k.unit}`), h('span', { cls: k.ok === null ? 'soft' : '', style: k.ok === null ? '' : `color:var(--${k.ok ? 'good' : 'bad'})` }, k.ok === null ? 'No data yet' : `${k.ok ? '✓ On target' : '✕ Off target'} (${k.target}${k.unit})`)))),
    h('div', { cls: 'cols' }, h('section', {}, h('h2', {}, 'Nonconformities by category (Pareto)'), d.nc.length ? bars(d.nc, 'Nonconformities') : h('p', { cls: 'soft' }, 'None recorded.')), h('section', {}, h('h2', {}, 'Complaints received per month'), bars(d.complaints, 'Complaints'))),
  ];
}
async function department(k) {
  const m = dept(k); if (!m) throw new Error('Unknown department.');
  const counts = (await api('/api/home')).counts[k];
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, m.name), h('p', { cls: 'soft' }, m.purpose))),
    h('div', { cls: 'funcs' }, m.types.map((t) => h('a', { cls: 'func', href: `#t-${t.id}` }, h('strong', {}, t.name, t.restricted ? ' (restricted)' : ''), h('p', {}, t.desc), h('div', { cls: 'row' }, h('span', { cls: 'small grow' }, `${counts[t.id]?.total ?? 0} records, ${counts[t.id]?.open ?? 0} open`), t.clauses.length ? h('span', { cls: 'tag', title: 'ISO 13485 clauses' }, t.clauses.join(', ')) : h('span', { cls: 'tag' }, 'Business')))))];
}
const view = {};
async function listing(id) {
  const t = T[id]; if (!t) throw new Error('Unknown record type, or you have no access.');
  const s = view[id] ??= { q: '', status: '', board: false, page: 0 }, box = h('div', {}), cols = fieldsOf(t).filter((f) => f.l && f.type !== 'table' && f.type !== 'area');
  const load = async () => {
    const d = await api(`/api/records?type=${id}&limit=${s.board ? 500 : 100}&offset=${s.board ? 0 : s.page * 100}&status=${s.status}&q=${encodeURIComponent(s.q)}`), all = Object.values(d.counts).reduce((a, b) => a + b, 0), states = Object.entries(t.flow.states);
    const chips = [h('button', { cls: `chip ${s.status ? '' : 'on'}`, onclick: () => { s.status = ''; s.page = 0; load(); } }, `All ${all}`), ...states.filter(([k]) => d.counts[k]).map(([k, x]) => h('button', { cls: `chip ${s.status === k ? 'on' : ''}`, onclick: () => { s.status = k; s.page = 0; load(); } }, `${x.label} ${d.counts[k]}`))];
    box.replaceChildren(...[h('div', { cls: 'filters' }, chips),
      !d.rows.length ? h('p', { cls: 'soft' }, all ? 'Nothing matches.' : `No ${t.name.toLowerCase()} records yet.${d.canCreate ? ' Create the first one with the button above.' : ''}`)
        : s.board ? h('div', { cls: 'board' }, states.filter(([k, x]) => x.kind !== 'off' || d.counts[k]).map(([k, x]) => { const rs = d.rows.filter((r) => r.status === k); return h('section', {}, h('strong', {}, `${x.label} (${rs.length})`), rs.map((r) => h('a', { cls: 'card', href: `#r-${r.id}` }, h('strong', {}, r.title), h('div', { cls: 'small soft' }, r.number, t.due && r.data[t.due] ? ` · due ${r.data[t.due]}` : '')))); }))
        : [h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Number'), h('th', {}, 'Title'), h('th', {}, 'Status'), cols.map((c) => h('th', { cls: c.type === 'number' ? 'num' : '' }, c.label)))), h('tbody', {}, d.rows.map((r) => h('tr', { cls: 'go', onclick: (e) => { if (!e.target.closest('a')) go(`r-${r.id}`); } }, h('td', {}, h('a', { href: `#r-${r.id}` }, `${r.number}${r.rev > 1 ? ` r${r.rev}` : ''}`)), h('td', { cls: 't' }, r.title), h('td', {}, badge(id, r.status)), cols.map((c) => h('td', { cls: c.type === 'number' ? 'num' : '' }, show(c, r.data[c.key], d.refs)))))))),
          d.total > 100 ? h('div', { cls: 'row', style: 'margin-top:12px' }, h('button', { disabled: !s.page, onclick: () => { s.page--; load(); } }, 'Previous'), h('span', { cls: 'soft' }, `${s.page * 100 + 1}–${Math.min(d.total, (s.page + 1) * 100)} of ${d.total}`), h('button', { disabled: (s.page + 1) * 100 >= d.total, onclick: () => { s.page++; load(); } }, 'Next')) : null]].flat().filter(Boolean));
  };
  await load(); let tm;
  const csv = async () => {
    const d = await api(`/api/records?type=${id}&limit=5000&status=${s.status}&q=${encodeURIComponent(s.q)}`), fs = fieldsOf(t).filter((f) => f.type !== 'table');
    // Leading = + - @ would run as formulas in a spreadsheet.
    const cell = (v) => { const x = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v ?? ''); return `"${x.replace(/"/g, '""')}"`; }, val = (f, v) => (nice(v) ? '' : f.type === 'ref' ? [].concat(v).map((i) => d.refs[i]?.number).join('; ') : f.type === 'number' ? v : show(f, v, d.refs));
    const text = [['Number', 'Revision', 'Title', 'Status', ...fs.map((f) => f.label)], ...d.rows.map((r) => [r.number, r.rev, r.title, t.flow.states[r.status].label, ...fs.map((f) => val(f, r.data[f.key]))])].map((r) => r.map(cell).join(',')).join('\r\n');
    const u = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' })); h('a', { href: u, download: `${id}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  return [h('p', { cls: 'small' }, h('a', { href: `#d-${t.dept}` }, dept(t.dept).name)), h('div', { cls: 'head' }, h('div', {}, h('h1', {}, t.name), h('p', { cls: 'soft' }, t.desc, ' ', t.clauses.length ? h('span', { cls: 'tag' }, `ISO 13485: ${t.clauses.join(', ')}`) : null)), t.canCreate ? h('button', { cls: 'main', onclick: () => go(`new-${id}`) }, `New ${t.name.toLowerCase()}`) : null),
    h('div', { cls: 'filters' }, h('input', { type: 'search', placeholder: 'Filter by number or title', 'aria-label': 'Filter', value: s.q, oninput: (e) => { clearTimeout(tm); tm = setTimeout(() => { s.q = e.target.value; s.page = 0; load(); }, 200); } }), h('button', { onclick: (e) => { s.board = !s.board; e.target.textContent = s.board ? 'Table' : 'Board'; load(); } }, s.board ? 'Table' : 'Board'), PRE ? null : h('button', { onclick: csv }, 'Export CSV')), box];
}
let draft = null;
async function creating(id) {
  const t = T[id]; if (!t?.canCreate) throw new Error('You cannot create this record.');
  const init = draft?.type === id ? draft : { data: {}, refs: {} }; draft = null;
  const e = t.flow.states[t.flow.initial].edit, secs = Object.entries(t.sections).filter(([k]) => e === '*' || e.includes(k)), err = h('div');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  for (const f of secs.flatMap(([, x]) => x)) if (f.type === 'date' && f.req && ['date', 'received', 'reported', 'detected'].includes(f.key)) init.data[f.key] ??= today;
  return [h('p', { cls: 'small' }, h('a', { href: `#t-${id}` }, t.name)), h('div', { cls: 'head' }, h('div', {}, h('h1', {}, `New ${t.name.toLowerCase()}`), h('p', { cls: 'soft' }, t.desc))), err,
    h('form', { onsubmit: async (ev) => { ev.preventDefault(); try { const r = await api(`/api/records/${id}`, 'POST', { data: init.data }); toast(`${r.number} saved`); go(`r-${r.id}`); } catch (x) { err.replaceChildren(errBox(x)); scrollTo(0, 0); } } }, secs.map(([k, f]) => formSection(k, f, init.data, init.refs)), h('div', { cls: 'row' }, h('button', { cls: 'main' }, 'Save'), h('button', { type: 'button', onclick: () => go(`t-${id}`) }, 'Cancel')))];
}
function dialog(title, body, label, submit, danger) {
  const back = document.activeElement, close = () => { over.remove(); back?.focus?.(); }, err = h('div');
  const over = h('div', { cls: 'over', onkeydown: (e) => e.key === 'Escape' && close() }, h('form', { cls: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onsubmit: async (e) => { e.preventDefault(); const b = $('.main', over); b.disabled = true; try { await submit(); close(); } catch (x) { err.replaceChildren(errBox(x)); b.disabled = false; } } }, h('h2', {}, title), err, body, h('div', { cls: 'row' }, h('button', { cls: 'main' }, label), h('button', { type: 'button', onclick: close }, 'Cancel'))));
  $('#layer').append(over); $('input,textarea,select,button', over)?.focus();
}
async function record(id) {
  const v = await api(`/api/record/${id}`), r = v.record, t = T[r.type]; $('main').dataset.dept = t.dept;
  const edit = v.editable.filter((s) => t.sections[s]?.some((f) => !f.sys)), needs = t.flow.transitions.filter((x) => x.from.includes(r.status) && !/^(void|cancel|return|reject|revise)$/.test(x.action)).flatMap((x) => x.needs);
  const act = async (fn, msg) => { try { const x = await fn(); toast(msg); go(`r-${x?.id ?? r.id}`); return x; } catch (e) { err.replaceChildren(errBox(e)); scrollTo(0, 0); } }, err = h('div'), body = h('div');
  const doStep = (a) => {
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'sigpw' }), cm = h('textarea', { required: a.comment, id: 'sigcm' });
    dialog(a.label, h('div', { cls: 'form' }, h('p', { cls: 'wide' }, `${r.number} rev ${r.rev}: ${r.title}`), h('div', { cls: 'wide' }, h('label', { for: 'sigcm', cls: a.comment ? 'reqd' : '' }, a.comment ? 'Reason' : 'Comment'), cm), a.sign ? h('div', { cls: 'wide' }, h('p', { cls: 'small' }, `By entering your password you sign as ${M.me.name}. Meaning: ${a.sign}.`), h('label', { for: 'sigpw', cls: 'reqd' }, 'Password'), pw) : null), a.sign ? 'Sign' : 'Confirm', async () => { const x = await api(`/api/record/${r.id}/do/${a.action}`, 'POST', { password: pw.value, comment: cm.value, version: r.version }); toast(`${x.number}: ${T[x.type].flow.states[x.status].label}`); go(`r-${x.id}`); });
  };
  const read = () => body.replaceChildren(...Object.entries(t.sections).filter(([s, fs]) => edit.includes(s) || fs.some((f) => !nice(r.data[f.key]))).map(([s, fs]) => h('section', { cls: 'sec' }, h('h2', {}, s), h('dl', {}, fs.map((f) => h('div', { cls: isWide(f) && f.type !== 'multi' ? 'wide' : '' }, h('dt', {}, f.label), h('dd', {}, show(f, r.data[f.key], v.refs))))))));
  const editing = () => {
    const data = structuredClone(r.data), refs = { ...v.refs };
    body.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); const out = {}; for (const s of edit) for (const f of t.sections[s]) if (!f.sys) out[f.key] = data[f.key] ?? null; await act(() => api(`/api/record/${r.id}`, 'PUT', { data: out, version: r.version }), 'Saved'); } }, edit.map((s) => formSection(s, t.sections[s], data, refs, needs)), h('div', { cls: 'row' }, h('button', { cls: 'main' }, 'Save'), h('button', { type: 'button', onclick: () => { err.replaceChildren(); read(); } }, 'Cancel'))));
    bar.classList.add('hide');
  };
  const path = Object.entries(t.flow.states).filter(([k, s]) => (s.kind !== 'off' && s.kind !== 'bad') || k === r.status), at = path.findIndex(([k]) => k === r.status);
  const makes = Object.values(T).filter((x) => x.canCreate && x.id !== r.type).flatMap((x) => { const e = x.flow.states[x.flow.initial].edit, f = Object.entries(x.sections).filter(([s]) => e === '*' || e.includes(s)).flatMap(([, y]) => y).find((y) => y.type === 'ref' && [].concat(y.target).includes(r.type) && (!y.states || y.states.includes(r.status))); return f ? [[x, f]] : []; });
  const bar = h('div', { cls: 'row actions', style: 'margin-bottom:18px' },
    edit.length ? h('button', { onclick: editing }, 'Edit') : null, edit.length ? (t.tools ?? []).map((x) => h('button', { onclick: () => act(() => api(`/api/record/${r.id}/tool/${x.id}`, 'POST'), 'Filled from live data. Review it before signing.') }, x.label)) : null,
    v.actions.map((a) => h('button', { cls: /^(void|cancel|return|reject|obsolete|deactivate|fail|lose|nogo|suspend|out|retire)$/.test(a.action) ? 'danger' : 'main', disabled: !!a.blocked, title: a.blocked, onclick: () => doStep(a) }, a.label)),
    makes.length ? h('select', { 'aria-label': 'Create a linked record', style: 'width:auto;max-width:230px', onchange: (e) => { const [x, f] = makes[e.target.value]; draft = { type: x.id, data: { [f.key]: f.many ? [r.id] : r.id }, refs: { [r.id]: r } }; if (r.type !== 'design_project' && r.data.project && x.sections && fieldsOf(x).some((y) => y.key === 'project')) { draft.data.project = r.data.project; draft.refs[r.data.project] = v.refs[r.data.project]; } go(`new-${x.id}`); } }, h('option', {}, 'Create linked…'), makes.map(([x], i) => h('option', { value: i }, x.name))) : null, PRE ? null : h('button', { onclick: () => print() }, 'Print'));
  const blocked = v.actions.find((a) => a.blocked), groups = Object.groupBy ? Object.groupBy(v.linked, (x) => x.type) : v.linked.reduce((o, x) => ((o[x.type] ??= []).push(x), o), {});
  read();
  const file = h('input', { type: 'file', cls: 'hide', onchange: async () => { const f = file.files[0]; if (!f) return; const x = await fetch(`/api/record/${r.id}/files?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }); const j = await x.json(); if (x.ok) { toast('File attached'); route(); } else toast(j.error); } });
  return [h('p', { cls: 'small' }, h('a', { href: `#d-${t.dept}` }, dept(t.dept).name), ' / ', h('a', { href: `#t-${r.type}` }, t.name)),
    h('div', { cls: 'head', style: 'margin-bottom:12px' }, h('div', {}, h('h1', {}, r.title), h('p', { cls: 'soft', style: 'margin:6px 0 0' }, `${r.number}, revision ${r.rev} `, badge(r.type, r.status)))),
    h('ol', { cls: 'steps' }, path.map(([, s], i) => h('li', { cls: i === at ? 'now' : i < at ? 'was' : '', 'aria-current': i === at ? 'step' : null }, s.label))), err, bar,
    blocked ? h('p', { cls: 'small soft' }, `"${blocked.label}" is waiting: ${blocked.blocked}`) : null,
    h('div', { cls: 'rec' }, h('div', {}, panel(v), body), h('aside', {},
      h('h3', {}, 'Signatures'), v.signatures.length ? h('ul', { cls: 'list' }, v.signatures.map((s) => h('li', {}, h('strong', {}, s.user_name), ` · ${s.meaning}`, h('div', { cls: 'small soft' }, when(s.at), s.comment ? `: ${s.comment}` : '')))) : h('p', { cls: 'soft small' }, 'Not signed yet.'),
      h('h3', {}, 'Linked records'), v.linked.length ? Object.entries(groups).map(([k, rs]) => h('details', { open: rs.length < 6 }, h('summary', {}, `${T[k]?.name ?? k} (${rs.length})`), h('ul', { cls: 'list' }, rs.map((x) => h('li', {}, recLink(x, 't'), badge(x.type, x.status)))))) : h('p', { cls: 'soft small' }, 'Nothing links here yet.'),
      v.revisions.length > 1 ? [h('h3', {}, 'Revisions'), h('ul', { cls: 'list' }, v.revisions.map((x) => h('li', {}, h('a', { href: `#r-${x.id}` }, `Revision ${x.rev}`), ' ', badge(x.type, x.status))))] : null,
      h('h3', {}, 'Files'), v.attachments.length ? h('ul', { cls: 'list' }, v.attachments.map((a) => h('li', {}, h('a', { href: `/api/file/${a.id}` }, a.name), h('div', { cls: 'small soft' }, `${a.user_name}, ${when(a.at)}`)))) : h('p', { cls: 'soft small' }, 'No files.'), edit.length && !PRE ? h('button', { cls: 'noprint', onclick: () => file.click() }, 'Attach file') : null, file,
      h('h3', {}, 'Audit trail'), h('details', {}, h('summary', {}, `${v.audit.length} entries`), h('ul', { cls: 'list' }, v.audit.map((a) => h('li', {}, h('strong', {}, a.user_name), ` · ${a.action}`, h('div', { cls: 'small soft' }, when(a.at)), a.detail.changes ? Object.entries(a.detail.changes).map(([k, [x, y]]) => { const f = fieldsOf(t).find((q) => q.key === k), s = (z) => (z === null ? 'empty' : typeof z === 'object' ? 'list' : f?.type === 'user' ? USERS[z]?.name : f?.type === 'ref' ? v.refs[z]?.number ?? `#${z}` : String(z).slice(0, 80)); return h('div', { cls: 'small' }, `${f?.label ?? k}: ${s(x)} → ${s(y)}`); }) : null, a.detail.note || a.detail.comment ? h('div', { cls: 'small' }, a.detail.note ?? a.detail.comment) : null)))))),
  ];
}
/** Live views on key records: design history, genealogy, issued material, supplier card. */
function panel(v) {
  const L = (id) => (v.refs[id] ? recLink(v.refs[id]) : null), many = (ids) => (ids.length ? ids.map((x, i) => [i ? h('br') : null, L(x)]) : h('span', { cls: 'st bad' }, 'Missing')), ok = (b) => h('span', { cls: `st ${b ? 'done' : 'open'}` }, b ? '✓ Passed' : 'Open');
  if (v.design) {
    const d = v.design, live = v.record.status !== 'closed' && v.record.status !== 'cancelled';
    return [live ? (d.blockers.length ? h('div', { cls: 'note' }, h('strong', {}, 'Before this phase gate can be signed'), h('ul', {}, d.blockers.map((b) => h('li', {}, b)))) : h('div', { cls: 'note good' }, h('strong', {}, 'This phase gate is ready to sign.'))) : null,
      h('section', { cls: 'sec' }, h('h2', {}, 'Trace matrix'), h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['User needs', 'Design input', 'Outputs', 'Verification', 'Verified'].map((x) => h('th', {}, x)))), h('tbody', {}, d.trace.map((x) => h('tr', {}, h('td', {}, many(x.needs)), h('td', {}, L(x.input)), h('td', {}, many(x.outputs)), h('td', {}, many(x.verifications)), h('td', {}, ok(x.verified)))))))),
      h('section', { cls: 'sec' }, h('h2', {}, 'User needs validated'), h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['User need', 'Validation', 'Validated'].map((x) => h('th', {}, x)))), h('tbody', {}, d.needTrace.map((x) => h('tr', {}, h('td', {}, L(x.need)), h('td', {}, many(x.validations)), h('td', {}, ok(x.validated)))))))),
      h('section', { cls: 'sec' }, h('h2', {}, 'Risks and reviews'), h('div', { cls: 'cols' }, h('div', {}, d.risks.map((x) => h('div', {}, L(x)))), h('div', {}, d.reviews.map((x) => h('div', {}, L(x))))))];
  }
  if (v.trace) {
    const node = (n) => h('li', {}, L(n.lot), ' ', badge('lot', v.refs[n.lot].status), h('div', { cls: 'small soft' }, n.qty ? `${fmt(n.qty)} used · ` : '', n.supplier ? ['Supplier: ', L(n.supplier), ' · '] : null, n.source ? ['From ', L(n.source)] : null), n.parts.length ? h('ul', {}, n.parts.map(node)) : null);
    return [h('section', { cls: 'sec' }, h('h2', {}, 'Backward: what is in this lot'), h('div', { cls: 'tree' }, h('ul', {}, node(v.trace.back)))),
      h('section', { cls: 'sec' }, h('h2', {}, 'Forward: where it went'), v.trace.used.map((u) => h('p', {}, `${fmt(u.qty)} used in `, L(u.work_order), u.lots.length ? [' → ', u.lots.map((x) => L(x))] : null)), v.trace.shipments.length ? h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Customer', 'Lot', 'Qty', 'Record', 'Date'].map((x) => h('th', {}, x)))), h('tbody', {}, v.trace.shipments.map((s) => h('tr', {}, h('td', {}, L(s.customer)), h('td', {}, L(s.lot)), h('td', {}, fmt(s.qty)), h('td', {}, L(s.ref)), h('td', { cls: 'nw' }, s.date)))))) : h('p', { cls: 'soft' }, 'Not shipped to any customer.')),
      h('section', { cls: 'sec' }, h('h2', {}, 'Stock movements'), h('div', { cls: 'scroll' }, h('table', {}, h('tbody', {}, v.moves.map((m) => h('tr', {}, h('td', {}, when(m.at)), h('td', {}, m.kind), h('td', { cls: 'num' }, `${m.qty > 0 ? '+' : ''}${fmt(m.qty)}`), h('td', {}, L(m.ref_id))))))))];
  }
  if (v.issued?.length) return h('section', { cls: 'sec' }, h('h2', {}, 'Material used'), h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', {}, 'Lot'), h('th', { cls: 'num' }, 'Net issued'))), h('tbody', {}, v.issued.map((m) => h('tr', {}, h('td', {}, recLink(m.item)), h('td', {}, L(m.lot_id)), h('td', { cls: 'num' }, fmt(m.qty))))))));
  if (v.card) return h('section', { cls: 'sec' }, h('h2', {}, 'Live scorecard'), h('div', { cls: 'kpis' }, [['Orders', v.card.orders, ''], ['Receipts', v.card.receipts, ''], ['Lots accepted', v.card.quality, '%'], ['Delivered on time', v.card.delivery, '%']].map(([l, n, u]) => h('a', {}, h('span', {}, l), h('b', {}, n === null ? '–' : `${n}${u}`)))));
}
async function clauses() {
  const d = await api('/api/clauses');
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'ISO 13485:2016 coverage'), h('p', { cls: 'soft' }, 'Which function covers each clause, how many records exist as evidence, and which effective documents claim it. Labels are short working names, not the text of the standard.'))),
    h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Clause', 'Requirement', 'Functions (records)', 'Effective documents'].map((x) => h('th', {}, x)))), h('tbody', {}, d.map((c) => { const n = c.types.reduce((s, x) => s + (x.n ?? 0), 0); return h('tr', {}, h('td', {}, h('strong', {}, c.clause)), h('td', { cls: 't' }, c.label), h('td', {}, c.types.filter((x) => T[x.id]).map((x) => h('a', { href: `#t-${x.id}`, cls: 'tag', style: 'margin:0 6px 4px 0' }, `${T[x.id].name} (${x.n ?? 0})`)), n ? null : h('span', { cls: 'st open' }, 'No evidence yet')), h('td', {}, c.documents.length ? c.documents.map((x) => h('div', {}, recLink(x))) : h('span', { cls: 'soft' }, 'None'))); }))))];
}
async function skills() {
  const d = await api('/api/skills'), C = { competent: ['done', '✓ Competent'], expired: ['bad', '✕ Expired'], 'in training': ['open', 'In training'], missing: ['bad', '✕ Missing'] };
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'Skill matrix'), h('p', { cls: 'soft' }, 'Employees against approved courses. Production steps refuse operators who are not competent.'))), h('div', { cls: 'scroll' }, h('table', { cls: 'skill' }, h('thead', {}, h('tr', {}, h('th', {}, 'Employee'), d.courses.map((c) => h('th', {}, h('a', { href: `#r-${c.id}` }, c.title))))), h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, h('a', { href: `#r-${r.id}` }, r.name)), r.cells.map((c) => h('td', {}, C[c] ? h('span', { cls: `st ${C[c][0]}` }, C[c][1]) : '')))))))];
}
async function toolbox() {
  const risks = await api('/api/risks'), out = h('div', { role: 'status' }), out2 = h('div', { role: 'status' }), lot = h('input', { type: 'number', id: 'aql-lot', min: 1, value: 200 }), aql = h('select', { id: 'aql-v' }, M.aqls.map((x) => h('option', { selected: x === '1.0' }, x)));
  const calc = async () => { try { const p = await api(`/api/tools/aql?lot=${lot.value}&aql=${aql.value}`); out.replaceChildren(h('p', {}, h('strong', {}, `Inspect ${p.sample}. Accept on ${p.accept}, reject on ${p.reject}.`), h('br'), h('span', { cls: 'soft' }, p.full ? 'The sample equals the whole lot.' : `Code letter ${p.letter}`))); } catch (e) { out.replaceChildren(errBox(e)); } };
  const vals = h('textarea', { id: 'cpk-v' }, '10.02 9.98 10.01 10.05 9.97 10.00 10.03 9.99 10.02 10.01 9.96 10.04'), lo = h('input', { id: 'cpk-l', type: 'number', step: 'any', value: 9.85 }), hi = h('input', { id: 'cpk-u', type: 'number', step: 'any', value: 10.15 }), f3 = (x) => (x === null || x === undefined ? '–' : x.toFixed(3));
  const cap = async () => { try { const c = await api('/api/tools/capability', 'POST', { values: vals.value.split(/[\s,;]+/).filter(Boolean).map(Number).filter(Number.isFinite), lsl: lo.value === '' ? undefined : +lo.value, usl: hi.value === '' ? undefined : +hi.value }); out2.replaceChildren(h('dl', {}, [['Cpk', f3(c.cpk)], ['Cp', f3(c.cp)], ['Ppk', f3(c.ppk)], ['Mean', f3(c.mean)], ['Control limits', `${f3(c.lcl)} to ${f3(c.ucl)}`], ['Points outside limits', c.out]].map(([k, x]) => h('div', {}, h('dt', {}, k), h('dd', {}, h('strong', {}, String(x))))))); } catch (e) { out2.replaceChildren(errBox(e)); } };
  let residual = true; const mx = h('div'), draw = () => mx.replaceChildren(h('div', { cls: 'row', style: 'margin-bottom:10px' }, [['Residual risk', true], ['Initial risk', false]].map(([l, x]) => h('button', { cls: `chip ${residual === x ? 'on' : ''}`, onclick: () => { residual = x; draw(); } }, l))), h('div', { cls: 'matrix' }, [5, 4, 3, 2, 1].map((p) => [h('span', {}, `P${p}`), [1, 2, 3, 4, 5].map((s) => h('div', { cls: s * p >= 10 ? 'c' : s * p >= 5 ? 'b' : 'a' }, risks.filter((r) => (residual ? r.rs : r.s) === s && (residual ? r.rp : r.p) === p).map((r) => h('a', { href: `#r-${r.id}`, title: r.title }, r.number, ' '))))]), h('span'), [1, 2, 3, 4, 5].map((s) => h('span', {}, `S${s}`))), h('p', { cls: 'small soft', style: 'margin-top:8px' }, 'S = severity, P = probability. From S×P 10 a benefit-risk justification is required.'));
  draw(); calc(); cap();
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'Quality tools'))), h('div', { cls: 'cols' },
    h('section', {}, h('h2', {}, 'AQL sampling'), h('p', { cls: 'soft small' }, 'Single sampling, normal inspection, general level II, after ISO 2859-1. Confirm against your copy of the standard.'), h('div', { cls: 'form' }, h('div', {}, h('label', { for: 'aql-lot' }, 'Lot size'), lot), h('div', {}, h('label', { for: 'aql-v' }, 'AQL %'), aql)), h('p', { style: 'margin-top:10px' }, h('button', { cls: 'main', onclick: calc }, 'Find plan')), out),
    h('section', {}, h('h2', {}, 'Process capability'), h('label', { for: 'cpk-v', cls: 'lab' }, 'Measurements in time order'), vals, h('div', { cls: 'form', style: 'margin-top:10px' }, h('div', {}, h('label', { for: 'cpk-l' }, 'Lower limit'), lo), h('div', {}, h('label', { for: 'cpk-u' }, 'Upper limit'), hi)), h('p', { style: 'margin-top:10px' }, h('button', { cls: 'main', onclick: cap }, 'Calculate')), out2)),
  h('section', { cls: 'sec' }, h('h2', {}, 'Risk matrix, all projects'), mx),
  h('section', { cls: 'sec' }, h('h2', {}, 'Tools built into records'), h('div', { cls: 'funcs' }, [['capa', '5-Why and 6M', 'Root cause analysis inside every CAPA.'], ['risk', 'FMEA', 'Severity, probability, detection and RPN.'], ['supplier_eval', 'Supplier scorecard', 'Quality, delivery and service, weighted.'], ['production_plan', 'MRP', 'Demand exploded into shortages.'], ['supplier_bill', 'Three-way match', 'Order, receipt and bill compared.'], ['test_method', 'Gauge R&R', 'Record of measurement system studies.'], ['market_study', 'Kano', 'Classify what users need.'], ['cost_of_quality', 'Cost of quality', 'Prevention, appraisal and failure costs.']].filter(([k]) => T[k]).map(([k, a, b]) => h('a', { cls: 'func', href: `#t-${k}` }, h('strong', {}, a), h('p', {}, b)))))];
}
async function auditPage() {
  const rows = await api('/api/audit'), body = h('tbody'), out = h('div'), line = (a) => h('tr', {}, h('td', { cls: 'nw' }, when(a.at)), h('td', {}, a.user_name), h('td', {}, a.action), h('td', {}, a.record_id ? h('a', { href: `#r-${a.record_id}` }, a.number) : ''), h('td', { cls: 't small soft' }, JSON.stringify(a.detail).slice(0, 220)));
  body.append(...rows.map(line)); let last = rows.at(-1)?.id;
  const more = h('button', { onclick: async () => { const x = await api(`/api/audit?before=${last}`); body.append(...x.map(line)); last = x.at(-1)?.id; if (x.length < 200) more.remove(); } }, 'Older entries');
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'Audit trail'), h('p', { cls: 'soft' }, 'Every change, by whom and when. Entries are chained by hash, so edits made outside the system show up.')), h('button', { cls: 'main', onclick: async () => { const x = await api('/api/audit/verify'); out.replaceChildren(h('div', { cls: `note ${x.ok ? 'good' : 'bad'}` }, x.ok ? `Chain intact: ${x.entries} entries checked.` : `Chain broken at entry ${x.brokenAt}.`)); } }, 'Verify integrity')), out, h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Time', 'User', 'Action', 'Record', 'Detail'].map((x) => h('th', {}, x)))), body)), rows.length === 200 ? more : null];
}
async function usersPage() {
  const list = await api('/api/users'), edit = (u) => {
    const d = { name: '', username: '', password: '', admin: false, active: true, ...u, roles: { ...u?.roles } }, tx = (k, l, type = 'text') => h('div', { cls: 'wide' }, h('label', { for: `u-${k}` }, l), h('input', { id: `u-${k}`, type, autocomplete: 'off', value: d[k] ?? '', onchange: (e) => { d[k] = e.target.value; } })), ck = (k, l) => h('label', { cls: 'row' }, h('input', { type: 'checkbox', checked: d[k], onchange: (e) => { d[k] = e.target.checked; } }), l);
    dialog(u ? `Change ${u.name}` : 'New user', h('div', { cls: 'form' }, u ? null : tx('username', 'User name'), tx('name', 'Full name'), tx('password', u ? 'Reset password (leave empty to keep)' : 'First password, 10 characters or more', 'password'), ck('admin', 'Administrator (users only, no quality rights)'), u ? ck('active', 'Active') : null, h('div', { cls: 'wide' }, h('span', { cls: 'lab' }, 'Departments'), M.modules.map((m) => h('div', { cls: 'row', style: 'margin-bottom:4px' }, h('span', { cls: 'grow small' }, m.name), h('select', { style: 'width:150px', 'aria-label': m.name, onchange: (e) => { d.roles[m.key] = e.target.value; } }, [['', 'Read only'], ['member', 'Member'], ['manager', 'Manager']].map(([k, l]) => h('option', { value: k, selected: (d.roles[m.key] ?? '') === k }, l))))))), 'Save', async () => { await api(u ? `/api/users/${u.id}` : '/api/users', u ? 'PUT' : 'POST', { ...d, password: d.password || undefined }); toast('Saved'); await loadMeta(); route(); });
  };
  return [h('div', { cls: 'head' }, h('div', {}, h('h1', {}, 'Users and roles'), h('p', { cls: 'soft' }, 'Members create and edit. Managers approve. Nobody approves their own record.')), h('button', { cls: 'main', onclick: () => edit() }, 'New user')), h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'User name', 'Status', 'Roles', ''].map((x) => h('th', {}, x)))), h('tbody', {}, list.map((u) => h('tr', {}, h('td', {}, u.name), h('td', {}, u.username), h('td', {}, h('span', { cls: `st ${u.active ? 'done' : ''}` }, u.active ? 'Active' : 'Inactive')), h('td', { cls: 't small' }, [u.admin ? 'Administrator' : null, Object.keys(u.roles).length === M.modules.length ? `All departments` : Object.entries(u.roles).map(([k, l]) => `${dept(k)?.name}: ${l}`).join(', ')].filter(Boolean).join('; ')), h('td', {}, h('button', { onclick: () => edit(u) }, 'Change')))))))];
}

/* ---------- shell ---------- */
const PAGES = { clauses, skills, tools: toolbox, audit: auditPage, users: usersPage, home };
let seq = 0;
async function route() {
  const x = location.hash.slice(1) || 'home', n = ++seq, [, k, id] = /^(d|t|r|new)-(.+)$/.exec(x) ?? [], main = $('main'); if (!main) return;
  $('nav').classList.remove('show'); $('#layer').replaceChildren();
  let out; try { out = await (k === 'd' ? department(id) : k === 't' ? listing(id) : k === 'r' ? record(id) : k === 'new' ? creating(id) : (PAGES[x] ?? home)()); } catch (e) { out = [errBox(e)]; }
  if (n !== seq) return;
  main.replaceChildren(...[out].flat(9).filter(Boolean)); scrollTo(0, 0);
  const owner = k === 'd' ? id : k === 't' || k === 'new' ? T[id]?.dept : k === 'r' ? main.dataset.dept : null;
  document.querySelectorAll('nav a:not(.logo)').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#${owner ? `d-${owner}` : x}`));
}
async function loadMeta() { M = await api('/api/meta'); T = Object.fromEntries(M.modules.flatMap((m) => m.types.map((t) => [t.id, { ...t, dept: m.key }]))); USERS = Object.fromEntries(M.users.map((u) => [u.id, u])); }
function password(forced) {
  const o = h('input', { type: 'password', id: 'pw-o', autocomplete: 'current-password' }), n = h('input', { type: 'password', id: 'pw-n', autocomplete: 'new-password' });
  dialog(forced ? 'Choose your own password' : 'Change password', h('div', { cls: 'form' }, h('div', { cls: 'wide' }, h('label', { for: 'pw-o' }, 'Current password'), o), h('div', { cls: 'wide' }, h('label', { for: 'pw-n' }, 'New password, 10 characters or more'), n)), 'Save', async () => { await api('/api/password', 'POST', { old: o.value, next: n.value }); toast('Password changed. Sign in again.'); start(); });
}
function shell() {
  const drop = h('div', { cls: 'drop hide' }); let t;
  const find = h('input', { type: 'search', id: 'find', placeholder: 'Search any record', 'aria-label': 'Search any record', oninput: () => { clearTimeout(t); t = setTimeout(async () => { const q = find.value.trim(), rs = q.length > 1 ? await api(`/api/search?q=${encodeURIComponent(q)}`) : []; drop.classList.toggle('hide', q.length < 2); drop.replaceChildren(...(rs.length ? rs.map((r) => h('button', { onclick: () => { drop.classList.add('hide'); find.value = ''; go(`r-${r.id}`); } }, `${r.number} ${r.title} `, badge(r.type, r.status))) : [h('p', { cls: 'soft', style: 'padding:10px;margin:0' }, 'Nothing found')])); }, 180); }, onblur: () => setTimeout(() => { if (!drop.contains(document.activeElement)) drop.classList.add('hide'); }, 180) });
  const link = (href, l) => h('a', { href: `#${href}` }, l), qa = M.me.roles.qa === 'manager' || M.me.admin;
  $('#app').replaceChildren(h('div', { cls: 'shell' }, h('nav', { 'aria-label': 'Departments' }, h('a', { cls: 'logo', href: '#home' }, 'MedQMS'), link('home', 'Home'), link('clauses', 'ISO 13485 coverage'), link('skills', 'Skill matrix'), link('tools', 'Quality tools'), qa ? link('audit', 'Audit trail') : null, M.me.admin ? link('users', 'Users and roles') : null, h('h4', {}, 'Departments'), M.modules.map((m) => link(`d-${m.key}`, m.name))),
    h('div', {}, h('div', { cls: 'top' }, h('button', { cls: 'menu', 'aria-label': 'Menu', onclick: () => $('nav').classList.toggle('show') }, '☰'), h('div', { cls: 'find' }, find, drop), h('span', { cls: 'grow' }), h('span', { cls: 'who small' }, PRE ? 'Preview: sample company, changes are not saved' : M.me.name), PRE ? null : [h('button', { cls: 'link', onclick: () => password() }, 'Password'), h('button', { onclick: async () => { await api('/api/logout', 'POST'); M = null; start(); } }, 'Sign out')]), h('main'))));
  route();
}
async function start() {
  $('#layer').replaceChildren();
  if (PRE) { await PRE.load(); await loadMeta(); return shell(); }
  const s = await api('/api/session');
  if (s.user?.must_change) { $('#app').replaceChildren(); return password(true); }
  if (s.user) { await loadMeta(); return shell(); }
  const err = h('div'), f = (k, l, type = 'text', ac) => h('div', {}, h('label', { for: k, cls: 'lab' }, l), h('input', { id: k, name: k, type, required: true, autocomplete: ac }));
  $('#app').replaceChildren(h('div', { cls: 'login' }, h('div', {}, h('h1', {}, 'MedQMS'), h('p', {}, 'One connected system for a medical device company, from first user need to field service.')), h('div', {}, h('h2', {}, s.setup ? 'Create the administrator' : 'Sign in'), err, h('form', { onsubmit: async (e) => { e.preventDefault(); try { await api(s.setup ? '/api/setup' : '/api/login', 'POST', Object.fromEntries(new FormData(e.target))); location.hash = 'home'; start(); } catch (x) { err.replaceChildren(errBox(x)); } } }, s.setup ? [f('code', 'Setup code (shown in the server window)'), f('name', 'Full name')] : null, f('username', 'User name', 'text', 'username'), f('password', 'Password', 'password', 'current-password'), h('button', { cls: 'main' }, s.setup ? 'Create' : 'Sign in')))));
}
addEventListener('hashchange', route);
start();
