// Shared building blocks: elements, icons, formats, dialogs, look and file output.
import { NUMBER_LOCALES, formatDate, formatNumber } from './shared/export.js';
import { DEFAULTS, FIELDS } from './shared/settings.js';
import { display, textLines, toBlocks, trimSheet } from './shared/sheet.js';

export const PRE = window.PREVIEW;
export const S = { M: null, T: {}, USERS: {}, dirty: false, start: null, route: null, draft: null };
export const $ = (s, r = document) => r.querySelector(s);
/** Builds elements; strings always become text nodes, so record content can never inject markup. */
export function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) if (v !== undefined && v !== null && v !== false) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false)); return e;
}
const P = {
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z', page: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', sheet: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14', clauses: 'M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M4 20h16', skills: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM15 17l2 2 4-4', tools: 'M4 20 14 10M14 4a5 5 0 0 0 6 6l-3 3-6-6z', audit: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4', users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', role: 'M8 14a5 5 0 1 1 4-2l8 0v4h-3v3h-3v-3', design: 'M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3c2 0 3-1 3-3 0-5-4-9-9-9zM8 9h.01M12 7h.01M16 9h.01M7 13h.01',
  management: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6', qa: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.500-.5z', regulatory: 'M12 4v16M6 20h12M5 8h14M5 8l-2.500 6h5zM19 8l-2.500 6h5z', hr: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-5 4-7 8-7s8 2 8 7', marketing: 'M4 10v4l11 5V5zM15 9c3 0 4 1 4 3s-1 3-4 3M7 15l1 5h3l-1-4', commercial: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18', tendering: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3', accounts: 'M4 6h16v12H4zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M7 9v0M17 15v0', rnd: 'M9 3h6M10 3v6l-6 10a1.500 1.500 0 0 0 1 2h14a1.500 1.500 0 0 0 1-2L14 9V3M7 15h10', clinical: 'M12 21C5 16 3 12 3 9a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 3-2 7-9 12zM8 11h2l1.500-2 2 4 1-2h2', purchase: 'M3 4h3l2 11h10l2-8H7M9 20h.01M17 20h.01', stores: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8', production: 'M3 21V9l6 4V9l6 4V4h6v17zM7 17h2M12 17h2M17 17h1', qc: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15 15l6 6M7 10l2 2 4-4', maintenance: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.500 5.500l2 2M16.500 16.500l2 2M18.500 5.500l-2 2M7.500 16.500l-2 2', service: 'M4 13v-1a8 8 0 0 1 16 0v1M4 13h3v6H4zM17 13h3v6h-3zM20 19c0 2-3 2-6 2', application: 'M4 5h16v11H4zM9 20h6M12 16v4M8 11h2l1.500-3 2 5 1-2H17', it: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01', ehs: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  chevron: 'M9 6l6 6-6 6', flow: 'M4 4h6v5H4zM14 15h6v5h-6zM7 9v8h7M17 15V7h-7', print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z', down: 'M12 4v11M7 11l5 5 5-5M4 20h16', plus: 'M12 5v14M5 12h14', menu: 'M4 7h16M4 12h16M4 17h16', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', x: 'M6 6l12 12M18 6L6 18', up: 'M6 14l6-6 6 6', dn: 'M6 10l6 6 6-6', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
};
export function icon(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', P[name] ?? P.page); s.append(p); return s; }
export async function api(path, method = 'GET', body) {
  if (PRE) return PRE.api(path, method, body);
  const r = await fetch(path, { method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({ error: 'No answer from the server.' }));
  if (!r.ok) await refused(r, j); return j;
}
function refused(r, j) {
  if (r.status === 401 && S.M) { if (S.dirty) throw new Error('Your session has ended. Sign in again in another tab, then come back and save. Your changes are still here.'); S.M = null; S.start(); }
  throw Object.assign(new Error(j.error), { problems: j.problems });
}
/** Asks for a file: returns { name, blob }. */
export async function makeFile(kind, id, options) {
  if (PRE) return PRE.file(kind, id, options);
  const r = await fetch(`/api/print/${kind}/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options) });
  if (!r.ok) await refused(r, await r.json().catch(() => ({ error: 'No answer from the server.' })));
  return { name: decodeURIComponent(/filename\*=UTF-8''(.+)$/.exec(r.headers.get('content-disposition'))[1]), blob: await r.blob() };
}
export async function saveFile({ name, blob }) {
  if (PRE) return PRE.save(name, blob);
  const u = URL.createObjectURL(blob); h('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
let tt;
export const toast = (m) => { $('#toast').textContent = m; clearTimeout(tt); tt = setTimeout(() => { $('#toast').textContent = ''; }, 4500); };
export const go = (hash) => { if (location.hash === `#${hash}`) S.route(); else location.hash = hash; };

/* ---------- formats ---------- */
const st = () => S.M?.settings ?? DEFAULTS;
export const locale = () => NUMBER_LOCALES[st().numberFormat] ?? 'en-US';
export const fmt = (n) => formatNumber(n, st());
export const day = (d) => formatDate(d, st().dateFormat);
export const isoLocal = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString();
export const when = (s) => { const d = new Date(s), hh = d.getHours(), m = String(d.getMinutes()).padStart(2, '0'); return `${day(isoLocal(d).slice(0, 10))}, ${st().timeFormat === '12' ? `${hh % 12 || 12}:${m} ${hh < 12 ? 'AM' : 'PM'}` : `${String(hh).padStart(2, '0')}:${m}`}`; };
export const badge = (type, status) => { const s = S.T[type]?.flow.states[status]; return h('span', { cls: `st ${s?.kind ?? ''}` }, s?.label ?? status); };
export const recLink = (r, cls) => h('a', { href: `#r-${r.id}`, cls }, `${r.number}${r.rev > 1 ? ` r${r.rev}` : ''} ${r.title}`);
export const errBox = (e) => h('div', { cls: 'note bad', role: 'alert' }, h('strong', {}, e.message), e.problems?.length ? h('ul', {}, e.problems.map((p) => h('li', {}, p))) : null);
export const optVal = (o) => o.value ?? o, optLab = (o) => o.label ?? o;
export const fieldsOf = (t) => Object.values(t.sections).flat();
export const dept = (k) => S.M.modules.find((m) => m.key === k);
export const nice = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
export const btn = (ic, label, onclick, cls = '') => h('button', { type: 'button', cls, onclick }, ic ? icon(ic) : null, label);
export const iconBtn = (ic, label, onclick, extra) => h('button', { type: 'button', cls: 'icon', title: label, 'aria-label': label, onclick, ...extra }, icon(ic));
export const card = (title, ...kids) => h('section', { cls: 'cardbox' }, title ? h('h2', {}, title) : null, kids);
export const heading = (title, sub, ...actions) => h('div', { cls: 'head' }, h('div', {}, h('h1', {}, title), sub ? h('p', { cls: 'soft' }, sub) : null), actions.some(Boolean) ? h('div', { cls: 'row' }, actions) : null);

export function renderBlocks(v) {
  return h('div', { cls: 'paper' }, toBlocks(v).map((b) => {
    if (b.t === 'break') return h('hr', { cls: 'pagebreak', title: 'Page break' });
    if (b.t === 'h') return h(b.l === 2 ? 'h4' : 'h3', {}, b.x);
    if (b.t === 'p') return textLines(b.x).map((l) => (l.k === 'p' ? h('p', {}, l.x || '\u00a0') : h('p', { cls: 'item' }, h('span', {}, l.k === 'li' ? '•' : `${l.n}.`), h('span', {}, l.x))));
    const { vals, cols } = trimSheet(b), row = (r, i, tag) => h('tr', {}, r.map((x, c) => h(tag, { cls: typeof x === 'number' ? 'num' : /^#[A-Z/0]+[!?]$/.test(x) ? 'cellerr' : '' }, /^\d{4}-\d\d-\d\d$/.test(x) ? day(x) : display(x, cols[c].f, locale()))));
    return h('figure', {}, h('figcaption', {}, h('strong', {}, b.name), b.from ? h('span', { cls: 'soft small' }, ` ${b.from}`) : null), h('div', { cls: 'scroll' }, h('table', { cls: 'cells', style: `min-width:${cols.reduce((s, c) => s + c.w, 0)}px` }, h('colgroup', {}, cols.map((c) => h('col', { style: `width:${c.w}px` }))), b.head ? h('thead', {}, row(vals[0], 0, 'th')) : null, h('tbody', {}, vals.slice(b.head ? 1 : 0).map((r, i) => row(r, i, 'td'))))));
  }));
}

/* ---------- dialogs ---------- */
/** buttons: [[label, handler, class]]; a handler that throws shows its message and keeps the dialog open. */
export function dialog(title, body, label, submit, { extra = [], cls = '' } = {}) {
  const back = document.activeElement, close = () => { over.remove(); back?.focus?.(); }, err = h('div');
  const run = async (fn) => { const bs = over.querySelectorAll('.foot button'); bs.forEach((b) => { b.disabled = true; }); try { await fn(); close(); } catch (x) { err.replaceChildren(errBox(x)); err.scrollIntoView({ block: 'nearest' }); } bs.forEach((b) => { b.disabled = false; }); };
  const over = h('div', { cls: 'over', onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } if (e.key === 'Tab') { const f = [...over.querySelectorAll('a[href],button,input,select,textarea')].filter((x) => !x.disabled && x.offsetParent); if (e.shiftKey ? document.activeElement === f[0] : document.activeElement === f.at(-1)) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0).focus(); } } } },
    h('form', { cls: `dlg ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onsubmit: (e) => { e.preventDefault(); run(submit); } }, h('div', { cls: 'row' }, h('h2', { cls: 'grow' }, title), iconBtn('x', 'Close', close)), err, body, h('div', { cls: 'row foot' }, label ? h('button', { cls: 'main' }, label) : null, extra.map(([l, fn]) => h('button', { type: 'button', onclick: () => run(fn) }, l)), h('button', { type: 'button', cls: 'link', onclick: close }, label ? 'Cancel' : 'Close'))));
  $('#layer').append(over); ($('.dlg input:not(.hide),.dlg textarea,.dlg select', over) ?? $('.foot button', over))?.focus({ preventScroll: true }); return close;
}
/** Print and download choices for a record, a register or a report. */
export function outputDialog({ kind, id, title, print = true, download = true, base = {}, landscape = false, whole = false }) {
  const o = { ...base, format: print ? 'pdf' : 'xlsx', paper: st().paper, landscape, signatures: true, links: false, files: false, history: false }, box = h('div', { cls: 'form' });
  const radio = (name, key, opts) => h('fieldset', { cls: 'wide seg' }, h('legend', {}, name), opts.map(([v, l]) => h('label', {}, h('input', { type: 'radio', name: `o-${key}`, checked: o[key] === v, onchange: () => { o[key] = v; draw(); } }), h('span', {}, l)))), check = (key, l) => h('label', { cls: 'tick' }, h('input', { type: 'checkbox', checked: o[key], onchange: (e) => { o[key] = e.target.checked; } }), l);
  const formats = [print && ['pdf', 'PDF'], download && ['xlsx', 'Excel'], download && kind !== 'record' && ['csv', 'CSV'], download && (kind === 'record' || whole) && ['zip', 'Everything (ZIP)']].filter(Boolean);
  const draw = () => { const paged = o.format === 'pdf' || (o.format === 'zip' && !whole); box.replaceChildren(...[radio('File', 'format', formats), paged ? radio('Paper', 'paper', [['A4', 'A4'], ['Letter', 'Letter']]) : null, paged ? radio('Direction', 'landscape', [[false, 'Portrait'], [true, 'Landscape']]) : null, paged && kind === 'record' ? h('fieldset', { cls: 'wide' }, h('legend', {}, 'Include'), check('signatures', 'Signatures'), check('links', 'Linked records'), check('files', 'List of attached files'), check('history', 'Audit trail')) : null,
    kind === 'register' && o.format !== 'pdf' ? radio('Columns', 'columns', [[undefined, 'As on screen'], ['all', 'All fields']]) : null,
    h('p', { cls: 'wide small soft' }, o.format === 'zip' && whole ? 'Every record in the file as PDF, attached files, and an index in PDF and Excel.' : o.format === 'zip' ? 'The PDF, an Excel file with every table, and all attached files.' : 'Printing and downloading are recorded in the audit trail.')].filter(Boolean)); };
  draw();
  dialog(`Print or download: ${title}`, box, 'Download', async () => { await saveFile(await makeFile(kind, id, o)); toast('File ready'); }, { extra: [print && !PRE && ['Print', async () => { if (o.format !== 'pdf') throw new Error('Choose PDF to print.'); printBlob((await makeFile(kind, id, o)).blob); }], print && !PRE && ['Print from the browser', async () => { setTimeout(() => window.print(), 80); }]].filter(Boolean) });
}
function printBlob(blob) {
  $('#printer')?.remove(); const url = URL.createObjectURL(blob), f = h('iframe', { id: 'printer', title: 'Print', src: url });
  f.addEventListener('load', () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(url, '_blank'); } }); document.body.append(f);
}

/* ---------- look ---------- */
const lastTab = {}; let tabNo = 0;
export const openTab = (key, label) => { lastTab[key] = label; };
/** A side menu for a tab that holds several sections: lists them and shows the chosen one. */
function sideMenu(panel) {
  $('.parts', panel)?.remove(); panel.querySelectorAll('.off').forEach((x) => x.classList.remove('off'));
  const unit = (x) => x.closest('.filepart, details, .part, .cardbox') ?? x, all = [...panel.querySelectorAll('h2:not(.sect), .filepart h3, .links summary')], heads = all.filter((x) => !all.some((y) => y !== x && unit(x) !== unit(y) && unit(x).contains(unit(y))));
  panel.classList.toggle('sided', heads.length > 1); if (heads.length < 2) return;
  const pick = (i) => { panel.dataset.part = i; heads.forEach((x, j) => { const d = unit(x); d.classList.toggle('off', i !== j); if (i === j && d.tagName === 'DETAILS') d.open = true; if (i === j) links[j].setAttribute('aria-current', 'true'); else links[j].removeAttribute('aria-current'); }); refit(); };
  const links = heads.map((x, i) => h('button', { type: 'button', onclick: () => pick(i) }, [...x.childNodes].map((y) => (y.className === 'count' ? ` (${y.textContent})` : y.textContent)).join('')));
  panel.prepend(h('div', { cls: 'parts', role: 'navigation', 'aria-label': 'Sections in this tab' }, h('p', {}, 'In this tab'), links)); pick(Math.min(+(panel.dataset.part ?? 0), heads.length - 1));
}

/* ---------- no long pages ---------- */
// Whatever is taller than the window is divided: tables, lists and forms into pages, anything else scrolls inside its own box.
const paged = new WeakMap(); let due = 0;
export const refit = () => { due ||= requestAnimationFrame(() => { due = 0; fit(); }); };
const seen = (x) => x.getClientRects().length > 0;
function divide(box, room) {
  const items = [...box.children].filter(seen), at = items.map((x) => x.getBoundingClientRect()), starts = [0]; let row = 0;
  for (let i = 1; i < items.length; i++) { if (at[i].top > at[row].top + 1) row = i; const s = starts.at(-1); if (row > s && at[i].bottom - at[s].top > room) starts.push(row); }
  if (starts.length < 2) return;
  const s = paged.get(box) ?? {}, form = box.matches('.form, dl, .rows tbody'), active = items.findIndex((x) => x.contains(document.activeElement)); paged.set(box, s);
  if (box.matches('.rows tbody') && s.n && items.length > s.n) s.i = items.length - 1; else if (active >= 0) s.i = active;
  s.n = items.length; s.i = Math.min(s.i ?? Math.max(0, items.findIndex((x) => x.matches('[aria-current=step]'))), items.length - 1);
  const page = starts.findLastIndex((x) => x <= s.i), to = starts[page + 1] ?? items.length; items.forEach((x, i) => x.classList.toggle('pg', i < starts[page] || i >= to));
  const move = (d) => { s.i = s.starts[s.page + d]; fit(); };
  if (!s.nav) { s.back = h('button', { type: 'button', onclick: () => move(-1) }, 'Previous'); s.next = h('button', { type: 'button', onclick: () => move(1) }, 'Next'); s.text = h('span', { cls: 'small soft', 'aria-live': 'polite' }); s.nav = h('div', { cls: 'row pager' }, s.back, s.text, s.next); }
  Object.assign(s, { starts, page }); s.back.disabled = !page; s.next.disabled = page === starts.length - 1; s.nav.classList.remove('hide');
  s.text.textContent = form ? `Part ${page + 1} of ${starts.length}` : `${starts[page] + 1}–${to} of ${items.length}`;
  const after = box.tagName === 'TBODY' ? box.closest('.scroll') ?? box.parentNode : box; if (after.nextSibling !== s.nav) after.after(s.nav);
}
function fit() {
  const main = $('main'); if (!main) return;
  watcher.disconnect(); main.querySelectorAll('.pg').forEach((x) => x.classList.remove('pg')); main.querySelectorAll('.pager').forEach((x) => x.classList.add('hide'));
  const old = [...main.querySelectorAll('.framed')].map((x) => [x, x.scrollTop]); old.forEach(([x]) => { x.classList.remove('framed'); x.style.maxHeight = ''; x.removeAttribute('tabindex'); });
  const spare = $('.savebar', main) ? 84 : 20, over = () => Math.max(0, ...[...main.children].filter((x) => !x.matches('.savebar')).map((x) => x.getBoundingClientRect().bottom)) + scrollY + spare - innerHeight;
  const tall = (sel, done) => [...main.querySelectorAll(sel)].filter((x) => !done.has(x) && seen(x)).map((x) => [x, x.getBoundingClientRect().height]).sort((a, b) => b[1] - a[1])[0];
  const run = (sel, least, work) => { const done = new Set(); for (let i = 0; i < 24; i++) { const o = over(), t = o > 0 && tall(sel, done); if (!t || t[1] <= least) return; done.add(t[0]); work(t[0], Math.max(least, t[1] - o)); } };
  run('tbody:not(.sheet *), ul.list, dl, .form, .funcs, .kpis, .paper', 200, (x, room) => divide(x, room - 72));
  run('.cardbox, .parts, .sample, .note', 160, (x, room) => { x.classList.add('framed'); x.style.maxHeight = `${Math.floor(room)}px`; x.tabIndex = 0; });
  old.forEach(([x, y]) => { x.scrollTop = y; }); watcher.observe($('#app'), { childList: true, subtree: true });
}
const watcher = new MutationObserver(refit); watcher.observe($('#app'), { childList: true, subtree: true });
addEventListener('resize', refit); document.addEventListener('toggle', refit, true); document.fonts?.ready.then(refit);
/** Turns to the page that holds an element, such as a field to correct. */
export function reveal(el) {
  for (let x = el; x; x = x.parentElement) { const s = paged.get(x.parentElement); if (s) s.i = [...x.parentElement.children].indexOf(x); }
  fit();
}
document.addEventListener('invalid', (e) => reveal(e.target), true);

/** In-page tabs. items: [{ label, count, body }]. Every panel stays in the page, so a form keeps what was typed. key: remembers the open tab for this visit. */
export function tabset(items, key) {
  if (items.length < 2) return Object.assign(h('div', {}, items.map((x) => x.body)), { show() {}, now: () => items[0]?.label, flag() {} });
  const n = ++tabNo, bar = h('div', { cls: 'tabs', role: 'tablist' }), first = Math.max(0, items.findIndex((x) => x.label === lastTab[key]));
  const tabs = items.map((x, i) => h('button', { type: 'button', role: 'tab', id: `tab${n}-${i}`, 'aria-controls': `pan${n}-${i}`, onclick: () => show(i), onkeydown: (e) => { const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const j = (to + items.length) % items.length; show(j); tabs[j].focus(); } }, x.label, x.count ? h('span', { cls: 'count' }, x.count) : null));
  const panels = items.map((x, i) => h('div', { cls: 'panel', role: 'tabpanel', id: `pan${n}-${i}`, 'aria-labelledby': `tab${n}-${i}` }, h('div', {}, x.body)));
  let open = first; const show = (i) => { open = i; if (key) lastTab[key] = items[i].label; tabs.forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; panels[j].hidden = i !== j; }); sideMenu(panels[i]); refit(); if (tabs[i].isConnected) tabs[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  bar.append(...tabs); show(first);
  // A browser cannot point at a wrong field in a closed tab, so open it first.
  const box = h('div', { cls: 'tabset' }, bar, panels); let told = 0; box.addEventListener('invalid', (e) => { if (Date.now() - told < 300) return; told = Date.now(); const i = panels.findIndex((p) => p.contains(e.target)); if (i >= 0) show(i); }, true);
  /** Marks the tabs with a problem and opens the first of them. */
  const flag = (labels) => { tabs.forEach((b, i) => { const bad = labels.includes(items[i].label); b.classList.toggle('bad', bad); if (bad) b.title = 'Something to correct here'; else b.removeAttribute('title'); }); const i = items.findIndex((x) => labels.includes(x.label)); if (i >= 0) show(i); };
  return Object.assign(box, { show: (label) => { const i = items.findIndex((x) => x.label === label); if (i >= 0) show(i); }, now: () => items[open].label, flag });
}
/** The way to a page, in the same levels as the menu: section, department, group, function. */
export const crumbs = (t, inside) => h('p', { cls: 'crumb' }, [dept(t.dept)?.group, h('a', { href: `#d-${t.dept}` }, dept(t.dept)?.name), t.stage, inside && h('a', { href: `#t-${t.id}` }, t.name)].filter(Boolean).flatMap((x, i) => (i ? [' / ', x] : [x])));
export const personal = () => { try { return JSON.parse(localStorage.getItem('look') ?? '{}'); } catch { return {}; } };
export const setPersonal = (o) => { try { localStorage.setItem('look', JSON.stringify(o)); } catch { /* storage may be blocked */ } };
export function applyLook(settings = st()) {
  const root = document.documentElement, mine = Object.fromEntries(Object.entries(personal()).filter(([k, v]) => FIELDS[k]?.personal && Object.hasOwn(FIELDS[k].options, v))), s = { ...settings, ...mine };
  for (const k of ['font', 'textSize', 'corners', 'density', 'contrast', 'motion', 'menu', 'levels', 'lines', 'columns', 'required']) root.setAttribute(`data-${k.toLowerCase()}`, s[k]);
  root.style.colorScheme = s.theme === 'system' ? '' : s.theme; root.style.setProperty('--brand', s.brand); return s;
}
/** Hover and focus notes on chart marks and cells. */
const tip = h('div', { id: 'tip', role: 'tooltip' }); document.body.append(tip);
const showTip = (e) => { const t = e.target.closest?.('[data-tip]'); if (!t) { tip.className = ''; return; } tip.textContent = t.dataset.tip; tip.className = 'on'; const r = t.getBoundingClientRect(), w = tip.offsetWidth; tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`; tip.style.top = `${r.top > 60 ? r.top - tip.offsetHeight - 8 : r.bottom + 8}px`; };
for (const n of ['pointerover', 'focusin']) document.addEventListener(n, showTip); addEventListener('scroll', () => { tip.className = ''; }, true);
/** One-series bar list, largest first. */
export function bars(rows, name, cumulative) {
  const max = Math.max(1, ...rows.map((r) => r.value)), tot = rows.reduce((a, r) => a + r.value, 0); let run = 0;
  return h('div', { cls: 'bars', role: 'img', 'aria-label': `${name}: ${rows.map((r) => `${r.label} ${r.value}`).join(', ')}` }, rows.map((r) => { run += r.value; return h('div', { 'data-tip': `${r.label}: ${fmt(r.value)}${cumulative && tot ? `, ${Math.round((run / tot) * 100)}% cumulative` : ''}` }, h('span', {}, r.label), h('i', { style: `--w:${r.value / max}` }, fmt(r.value))); }));
}

/* ---------- parts that department screens share ---------- */
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const mon = (m) => `${MONTH[m.slice(5) - 1]} ${m.slice(2, 4)}`;
export const can = (t, a) => S.M.me.can[t]?.includes(a);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, soft = (x) => h('p', { cls: 'soft' }, x), late = () => h('span', { cls: 'st bad' }, 'Overdue');
export const list = (rows, more) => h('ul', { cls: 'list' }, rows.map((r) => h('li', {}, recLink(r, 't'), h('div', { cls: 'small soft' }, more(r)))));
export const table = (heads, rows) => h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x, i) => h('th', { cls: rows[0]?.children[i]?.classList.contains('num') ? 'num' : '' }, x)))), h('tbody', {}, rows)));
export const bar = (...b) => (b.some(Boolean) ? h('div', { cls: 'row filters' }, b) : null);
/** A button that opens a new record with these values. refs: the records it links to. */
export const add = (type, label, data = {}, refs = {}) => (S.T[type]?.canCreate ? btn('plus', label, () => { S.draft = { type, data, refs }; go(`new-${type}`); }) : null);
/** A printable list. whole: what the complete file is called, if there is one. */
export const print = (id, title, type, whole) => (can(type, 'P') || can(type, 'X') ? btn('print', whole || 'Print or download', () => outputDialog({ kind: 'report', id, title, landscape: true, print: can(type, 'P'), download: can(type, 'X'), whole: !!whole })) : null);
/** The five stations of a department with how many records wait at each. */
export const loop = (stops) => h('ol', { cls: 'loop' }, stops.map((s) => h('li', {}, h('a', { href: `#${s.go}` }, h('span', { cls: 'soft' }, s.label), h('b', {}, s.n), h('span', { cls: 'small soft' }, s.note)))));
/** What still stops each next step. steps: from nextSteps on the server. */
export const forward = (steps) => steps.map((s) => (s.problems.length ? h('div', { cls: 'note' }, h('strong', {}, `Before "${s.label}" can be done`), h('ul', {}, s.problems.map((p) => h('li', {}, p)))) : h('div', { cls: 'note good' }, h('strong', {}, `Ready for "${s.label}".`))));
export const track = (names, at, label = 'Stage') => h('div', { cls: 'track', style: `grid-template-columns:repeat(${names.length},1fr)`, role: 'img', 'aria-label': `${label}: ${names[at] ?? 'closed'}` }, names.map((p, i) => h('span', { cls: i < at || at < 0 ? 'was' : i === at ? 'now' : '' }, p)));
/** The names of linked records in a record view. */
export const linker = (v) => ({ L: (id) => (v.refs[id] ? recLink(v.refs[id]) : `#${id}`), rows: (ids) => h('ul', { cls: 'list' }, ids.filter((id) => v.refs[id]).map((id) => h('li', {}, recLink(v.refs[id], 't'), badge(v.refs[id].type, v.refs[id].status)))) });
