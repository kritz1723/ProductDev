// Page editor: headings, text and Excel-style tables with formulas, paste, import and undo.
import { FUNCTIONS, LIMITS, calculate, colName, display, newSheet, parseDelimited, resize, shiftFormula, toBlocks } from './shared/sheet.js';
import { registerRows, sheetRows } from './shared/export.js';
import { xlsx } from './shared/zip.js';
import { $, S, api, btn, dialog, h, icon, iconBtn, isoLocal, locale, saveFile, toast } from './ui.js';

const cellId = (r, c) => `${colName(c)}${r + 1}`;
const tidy = (v) => (/^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?%?$/.test(v.trim()) && !locale().startsWith('de') && !locale().startsWith('fr') ? v.trim().replace(/,/g, '') : v);

export function sheetEditor(b, changed) {
  let vals, sel = { r: 0, c: 0, r2: 0, c2: 0 }, edit = null, leave = false, clip = null; const undo = [], redo = [];
  const grid = h('div', { cls: 'grid', tabindex: 0, role: 'grid', 'aria-label': `${b.name}: arrow keys move, type to edit, Escape then Tab leaves the table` }), ref = h('span', { cls: 'ref' }), bar = h('input', { 'aria-label': 'Cell content or formula', placeholder: 'Value, or a formula such as =SUM(B2:B9)', spellcheck: 'false', autocomplete: 'off' }), stat = h('div', { cls: 'gridstat small soft', 'aria-live': 'polite' });
  const fmtSel = h('select', { 'aria-label': 'Number format of the column', onchange: () => step(() => { for (let c = box().c1; c <= box().c2; c++) b.cols[c].f = fmtSel.value; }) }, [['', 'Automatic'], ['0', '1,235'], ['0.0', '1,234.5'], ['0.00', '1,234.50'], ['%', 'Percent']].map(([v, l]) => h('option', { value: v }, l)));
  const td = (r, c) => grid.querySelector(`[data-p="${r},${c}"]`), box = () => ({ r1: Math.min(sel.r, sel.r2), r2: Math.max(sel.r, sel.r2), c1: Math.min(sel.c, sel.c2), c2: Math.max(sel.c, sel.c2) });
  const snap = () => structuredClone({ cells: b.cells, cols: b.cols, head: b.head }), clampSel = () => { const R = b.cells.length - 1, C = b.cols.length - 1; sel = { r: Math.min(sel.r, R), r2: Math.min(sel.r2, R), c: Math.min(sel.c, C), c2: Math.min(sel.c2, C) }; };
  const step = (fn) => { const was = snap(); try { fn(); } catch (e) { Object.assign(b, was); toast(e.message); return; } undo.push(was); if (undo.length > 60) undo.shift(); redo.length = 0; clampSel(); draw(); changed(); };
  const back = (from, to) => { if (!from.length) return; to.push(snap()); Object.assign(b, from.pop()); clampSel(); draw(); changed(); grid.focus(); };
  const set = (r, c, v) => { b.cells[r][c] = v.slice(0, LIMITS.cell); };
  const paint = () => {
    vals = calculate(b.cells);
    b.cells.forEach((row, r) => row.forEach((_, c) => { const t = td(r, c), v = vals[r][c]; if (edit?.td === t) return; t.textContent = display(v, b.cols[c].f, locale()); t.className = `${typeof v === 'number' ? 'num' : ''} ${typeof v === 'string' && /^#[A-Z/0]+[!?]$/.test(v) ? 'cellerr' : ''} ${b.head && !r ? 'hd' : ''}`; }));
  };
  const mark = (scroll) => {
    const q = box(); grid.querySelectorAll('.pk,.cur').forEach((x) => x.classList.remove('pk', 'cur')); grid.querySelectorAll('th.on').forEach((x) => x.classList.remove('on'));
    for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) td(r, c)?.classList.add('pk'); const cur = td(sel.r, sel.c); cur?.classList.add('cur'); if (scroll) cur?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    ref.textContent = cellId(sel.r, sel.c); if (document.activeElement !== bar) bar.value = b.cells[sel.r][sel.c]; fmtSel.value = b.cols[sel.c].f;
    const ns = []; for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) if (typeof vals[r][c] === 'number') ns.push(vals[r][c]); const sum = ns.reduce((a, x) => a + x, 0), f = (x) => x.toLocaleString(locale(), { maximumFractionDigits: 4 });
    stat.textContent = ns.length > 1 ? `Sum ${f(sum)}   Average ${f(sum / ns.length)}   Count ${ns.length}` : `${b.cells.length} rows, ${b.cols.length} columns`;
  };
  const draw = () => {
    edit = null; const wid = b.cols.reduce((s, c) => s + c.w, 44);
    grid.replaceChildren(h('table', { style: `width:${wid}px` }, h('colgroup', {}, h('col', { style: 'width:44px' }), b.cols.map((c) => h('col', { style: `width:${c.w}px` }))), h('thead', {}, h('tr', {}, h('th'), b.cols.map((_, c) => h('th', { 'data-c': c }, colName(c), h('i', { 'data-w': c }))))), h('tbody', {}, b.cells.map((row, r) => h('tr', {}, h('th', { 'data-r': r }, r + 1), row.map((_, c) => h('td', { 'data-p': `${r},${c}` })))))));
    paint(); mark();
  };
  const moveTo = (r, c, extend) => { r = Math.max(0, Math.min(b.cells.length - 1, r)); c = Math.max(0, Math.min(b.cols.length - 1, c)); sel = extend ? { ...sel, r2: r, c2: c } : { r, c, r2: r, c2: c }; mark(true); if (extend) td(r, c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  const commit = (v) => { if (v === b.cells[sel.r][sel.c]) { paint(); mark(); return; } undo.push(snap()); redo.length = 0; set(sel.r, sel.c, tidy(v)); edit = null; paint(); mark(); changed(); };
  const start = (text, typing) => {
    const t = td(sel.r, sel.c), inp = h('input', { value: text ?? b.cells[sel.r][sel.c], 'aria-label': `Edit ${cellId(sel.r, sel.c)}`, spellcheck: 'false', autocomplete: 'off' }); let over = false; edit = { td: t, inp }; t.replaceChildren(inp); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); bar.value = inp.value;
    const end = (keep, dr = 0, dc = 0, focus = true) => { if (over) return; over = true; edit = null; if (keep) commit(inp.value); else { paint(); mark(); } if (dr && sel.r + dr >= b.cells.length && b.cells.length < LIMITS.rows) step(() => b.cells.push(b.cols.map(() => ''))); if (dr || dc) moveTo(sel.r + dr, sel.c + dc); if (focus) grid.focus(); };
    inp.addEventListener('input', () => { bar.value = inp.value; }); inp.addEventListener('blur', () => end(true, 0, 0, false));
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); const k = e.key; if (e.isComposing) return; if (k === 'Enter') { e.preventDefault(); end(true, e.shiftKey ? -1 : 1); } else if (k === 'Tab') { e.preventDefault(); end(true, 0, e.shiftKey ? -1 : 1); } else if (k === 'Escape') { e.preventDefault(); end(false); } else if (typing && !inp.value.startsWith('=') && /^Arrow/.test(k)) { e.preventDefault(); end(true, k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0, k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0); } });
  };
  bar.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(bar.value); moveTo(sel.r + 1, sel.c); bar.value = b.cells[sel.r][sel.c]; } if (e.key === 'Escape') { e.stopPropagation(); bar.value = b.cells[sel.r][sel.c]; grid.focus(); } });
  bar.addEventListener('blur', () => { if (bar.value !== b.cells[sel.r][sel.c]) commit(bar.value); });
  const clear = () => step(() => { const q = box(); for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) b.cells[r][c] = ''; });
  const fill = (down) => step(() => { const q = box(); if (down ? q.r1 === q.r2 : q.c1 === q.c2) throw new Error(down ? 'Select the cell to copy and the cells below it.' : 'Select the cell to copy and the cells to its right.'); for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { const f = down ? b.cells[q.r1][c] : b.cells[r][q.c1]; b.cells[r][c] = shiftFormula(f, down ? r - q.r1 : 0, down ? 0 : c - q.c1); } });
  const need = (rows, cols) => { if (rows > LIMITS.rows || cols > LIMITS.cols) throw new Error(`A table can hold ${LIMITS.rows} rows and ${LIMITS.cols} columns.`); while (b.cols.length < cols) { b.cols.push({ w: 140, f: '' }); b.cells.forEach((r) => r.push('')); } while (b.cells.length < rows) b.cells.push(b.cols.map(() => '')); };
  grid.addEventListener('keydown', (e) => {
    if (edit) return; const k = e.key, mod = e.ctrlKey || e.metaKey, dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
    if (k === 'Escape') { leave = true; return; } if (k === 'Tab') { if (leave) { leave = false; return; } e.preventDefault(); moveTo(sel.r, sel.c + (e.shiftKey ? -1 : 1)); return; } leave = false;
    if (dir) { e.preventDefault(); const from = e.shiftKey ? [sel.r2, sel.c2] : [sel.r, sel.c]; if (mod) moveTo(dir[0] < 0 ? 0 : dir[0] ? 1e6 : from[0], dir[1] < 0 ? 0 : dir[1] ? 1e6 : from[1], e.shiftKey); else moveTo(from[0] + dir[0], from[1] + dir[1], e.shiftKey); }
    else if (k === 'Enter' || k === 'F2') { e.preventDefault(); start(); } else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clear(); }
    else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) back(redo, undo); else back(undo, redo); } else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); back(redo, undo); }
    else if (mod && k.toLowerCase() === 'a') { e.preventDefault(); sel = { r: 0, c: 0, r2: b.cells.length - 1, c2: b.cols.length - 1 }; mark(); } else if (mod && k.toLowerCase() === 'd') { e.preventDefault(); fill(true); } else if (mod && k.toLowerCase() === 'r') { e.preventDefault(); fill(false); }
    else if (k.length === 1 && !mod && !e.altKey) { e.preventDefault(); start(k, true); }
  });
  const copy = (e, cut) => { if (edit || e.target.tagName === 'INPUT') return; e.preventDefault(); const q = box(), cells = b.cells.slice(q.r1, q.r2 + 1).map((r) => r.slice(q.c1, q.c2 + 1)), text = vals.slice(q.r1, q.r2 + 1).map((r) => r.slice(q.c1, q.c2 + 1).map((v) => { const s = String(v); return /[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join('\t')).join('\n'); clip = { cells, text, r: q.r1, c: q.c1, cut }; e.clipboardData.setData('text/plain', text); if (cut) clear(); };
  grid.addEventListener('copy', (e) => copy(e)); grid.addEventListener('cut', (e) => copy(e, true));
  grid.addEventListener('paste', (e) => {
    if (edit || e.target.tagName === 'INPUT') return; e.preventDefault(); const text = e.clipboardData.getData('text/plain'); if (!text) return; const own = clip && clip.text === text.replace(/\r\n/g, '\n') ? clip : null, rows = own ? own.cells : parseDelimited(text).map((r) => r.map(tidy)), q = box();
    step(() => { const one = rows.length === 1 && rows[0].length === 1, H = one ? q.r2 - q.r1 + 1 : rows.length, W = one ? q.c2 - q.c1 + 1 : rows[0].length; need(q.r1 + H, q.c1 + W); for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) { const v = one ? rows[0][0] : rows[i][j]; set(q.r1 + i, q.c1 + j, own && !own.cut ? shiftFormula(v, q.r1 + i - own.r - (one ? 0 : i), q.c1 + j - own.c - (one ? 0 : j)) : v); } sel = { r: q.r1, c: q.c1, r2: q.r1 + H - 1, c2: q.c1 + W - 1 }; });
  });
  grid.addEventListener('pointerdown', (e) => {
    const w = e.target.dataset.w, cell = e.target.closest('td')?.dataset.p?.split(',').map(Number), th = e.target.closest('th');
    if (w !== undefined) { e.preventDefault(); const x0 = e.clientX, w0 = b.cols[w].w, col = grid.querySelectorAll('col')[+w + 1], tab = $('table', grid), tw = tab.offsetWidth, was = snap(); const mv = (m) => { b.cols[w].w = Math.max(50, Math.min(600, w0 + m.clientX - x0)); col.style.width = `${b.cols[w].w}px`; tab.style.width = `${tw + b.cols[w].w - w0}px`; }, up = () => { removeEventListener('pointermove', mv); undo.push(was); changed(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up, { once: true }); return; }
    if (cell) { if (edit) { if (e.target === edit.inp) return; if (edit.inp.value.startsWith('=') && /[=(,:+\-*/^&<>]$/.test(edit.inp.value.slice(0, edit.inp.selectionStart))) { e.preventDefault(); const at = edit.inp.selectionStart; edit.inp.setRangeText(cellId(...cell), at, at, 'end'); bar.value = edit.inp.value; return; } edit.inp.blur(); } moveTo(...cell, e.shiftKey); grid.focus({ preventScroll: true }); leave = false; if (e.pointerType === 'mouse') e.preventDefault(); return; }
    if (th?.dataset.r) { const r = +th.dataset.r; sel = { r, c: 0, r2: r, c2: b.cols.length - 1 }; mark(); grid.focus({ preventScroll: true }); } else if (th?.dataset.c) { const c = +th.dataset.c; sel = { r: 0, c, r2: b.cells.length - 1, c2: c }; mark(); grid.focus({ preventScroll: true }); }
  });
  grid.addEventListener('pointerover', (e) => { if (e.buttons === 1 && e.pointerType === 'mouse' && !edit) { const c = e.target.closest('td')?.dataset.p?.split(',').map(Number); if (c) moveTo(...c, true); } });
  grid.addEventListener('dblclick', (e) => { if (!edit && e.target.closest('td')) start(); });
  const change = (axis, n) => step(() => { const at = axis === 'row' ? box()[n > 0 ? 'r2' : 'r1'] : box()[n > 0 ? 'c2' : 'c1'], len = axis === 'row' ? b.cells.length : b.cols.length, times = n > 0 ? 1 : axis === 'row' ? box().r2 - at + 1 : box().c2 - at + 1; if (n > 0 && len >= (axis === 'row' ? LIMITS.rows : LIMITS.cols)) throw new Error('This table has reached its largest size.'); if (n < 0 && len - times < 1) throw new Error('A table needs at least one row and one column.'); for (let i = 0; i < times; i++) Object.assign(b, resize(b, axis, n > 0 ? at + 1 : at, n)); });
  const fns = h('select', { 'aria-label': 'Insert a function', onchange: () => { const f = fns.value; fns.value = ''; if (!f) return; const q = box(), many = q.r1 !== q.r2 || q.c1 !== q.c2, span = `${cellId(q.r1, q.c1)}:${cellId(q.r2, q.c2)}`; if (many) { step(() => { need(q.r2 + 2, b.cols.length); const out = [q.r2 + 1, q.c1]; if (b.cells[out[0]][out[1]]) throw new Error('The cell below the selection is not empty.'); set(...out, `=${f}(${span})`); sel = { r: out[0], c: out[1], r2: out[0], c2: out[1] }; }); grid.focus(); } else start(`=${f}(`); } }, h('option', { value: '' }, 'Function…'), FUNCTIONS.map((f) => h('option', { value: f }, f)));
  const el = h('div', { cls: 'sheet' },
    h('div', { cls: 'row sheetbar' }, btn('', '+ Row', () => change('row', 1)), btn('', '+ Column', () => change('col', 1)), btn('', 'Delete row', () => change('row', -1)), btn('', 'Delete column', () => change('col', -1)), btn('', 'Fill down', () => fill(true)), fmtSel, fns, h('label', { cls: 'tick' }, h('input', { type: 'checkbox', checked: b.head, onchange: (e) => step(() => { b.head = e.target.checked; }) }), 'First row is a heading'), iconBtn('undo', 'Undo', () => back(undo, redo)), iconBtn('down', 'Download this table as Excel', async () => { try { await saveFile({ name: `${b.name.replace(/[\\/:*?"<>|]/g, ' ')}.xlsx`, blob: new Blob([xlsx([sheetRows(b)])], { type: 'application/octet-stream' }) }); } catch (e) { toast(e.message); } })),
    h('div', { cls: 'fx' }, ref, bar), grid, stat);
  draw(); return el;
}

/* ---------- reading Excel and CSV files ---------- */
async function unzip(buf) {
  const v = new DataView(buf), dec = new TextDecoder(), out = {}; let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('This is not an Excel (.xlsx) file.');
  let at = v.getUint32(e + 16, true), total = 0;
  for (let i = 0, n = v.getUint16(e + 10, true); i < n; i++) {
    const m = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), full = v.getUint32(at + 24, true), nl = v.getUint16(at + 28, true), lo = v.getUint32(at + 42, true), name = dec.decode(new Uint8Array(buf, at + 46, nl));
    at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true); if (!/^xl\/(workbook|styles|sharedStrings|worksheets\/|_rels\/workbook)/.test(name)) continue;
    total += full; if (total > 60e6) throw new Error('This workbook is too large to import.');
    const raw = new Uint8Array(buf, lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), size); out[name] = async () => new DOMParser().parseFromString(m ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : dec.decode(raw), 'application/xml');
  }
  return out;
}
/** Returns one table per worksheet. Formulas the page cannot calculate keep the value Excel saved. */
export async function readWorkbook(buf) {
  const z = await unzip(buf), all = (d, t) => [...d.getElementsByTagNameNS('*', t)], doc = async (n) => (z[n] ? z[n]() : null), wb = await doc('xl/workbook.xml'); if (!wb) throw new Error('This is not an Excel (.xlsx) file.');
  const rels = Object.fromEntries(all(await doc('xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/')])), sst = await doc('xl/sharedStrings.xml'), txt = (n) => all(n, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''), strings = sst ? all(sst, 'si').map(txt) : [];
  const sty = await doc('xl/styles.xml'), custom = sty ? Object.fromEntries(all(sty, 'numFmt').map((n) => [n.getAttribute('numFmtId'), n.getAttribute('formatCode')])) : {}, xfs = sty ? [...(all(sty, 'cellXfs')[0]?.children ?? [])].map((x) => { const id = x.getAttribute('numFmtId') ?? '0', c = (custom[id] ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return (+id >= 14 && +id <= 17) || +id === 22 || /[yd]/i.test(c) ? 'date' : ['9', '10'].includes(id) || c.includes('%') ? '%' : ''; }) : [], base = all(wb, 'workbookPr')[0]?.getAttribute('date1904') === '1' ? 24107 : 25569;
  const sheets = [];
  for (const s of all(wb, 'sheet')) {
    if (s.getAttribute('state')) continue; const d = await doc(rels[[...s.attributes].find((a) => a.localName === 'id' && a.name !== 'sheetId')?.value]); if (!d) continue; const cells = [], fmts = {}, shared = {}; let W = 0, r = -1;
    for (const row of all(d, 'row')) {
      r = row.getAttribute('r') ? row.getAttribute('r') - 1 : r + 1; let c = -1;
      for (const el of all(row, 'c')) {
        const m = /^([A-Z]+)/.exec(el.getAttribute('r') ?? ''); c = m ? [...m[1]].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : c + 1;
        const t = el.getAttribute('t'), raw = all(el, 'v')[0]?.textContent ?? '', st = xfs[el.getAttribute('s')] ?? '', fe = all(el, 'f')[0]; let v = t === 's' ? strings[raw] ?? '' : t === 'inlineStr' ? txt(el) : t === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : raw;
        if (!t || t === 'n') { if (st === 'date' && raw) v = new Date(Math.round((raw - base) * 864e5)).toISOString().slice(0, 10); else if (raw) v = String(+(+raw).toPrecision(15)); if (st === '%' && r) fmts[c] = '%'; }
        if (fe && fe.getAttribute('t') !== 'array') { let f = fe.textContent; const si = fe.getAttribute('si'); if (si !== null) { if (f) shared[si] = [f, r, c]; else if (shared[si]) { const [f0, r0, c0] = shared[si]; f = shiftFormula(`=${f0}`, r - r0, c - c0).slice(1); } } const bare = f.replace(/"[^"]*"/g, ''); if (f && !/[!'[\]{}]|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}/.test(bare) && (bare.match(/[A-Z][A-Z0-9.]*(?=\()/gi) ?? []).every((n) => FUNCTIONS.includes(n.toUpperCase())) && st !== 'date') v = `=${f}`; }
        if (v === '') continue; if (r >= LIMITS.rows || c >= LIMITS.cols) throw new Error(`Sheet "${s.getAttribute('name')}" is larger than ${LIMITS.rows} rows by ${LIMITS.cols} columns. Shorten it, or attach the file to the record instead.`);
        while (cells.length <= r) cells.push([]); cells[r][c] = v.slice(0, LIMITS.cell); W = Math.max(W, c + 1);
      }
    }
    if (!W) continue; const full = cells.map((x) => Array.from({ length: W }, (_, i) => x[i] ?? '')); sheets.push({ t: 'sheet', name: s.getAttribute('name').slice(0, 100), head: true, cols: Array.from({ length: W }, (_, i) => ({ w: Math.min(320, Math.max(80, ...full.slice(0, 60).map((x) => (x[i][0] === '=' ? 0 : x[i].length * 9 + 28)))), f: fmts[i] ?? '' })), cells: full });
  }
  if (!sheets.length) throw new Error('This workbook has no data.'); return sheets;
}
export async function readTables(file) {
  if (file.size > 15e6) throw new Error('Files up to 15 MB can be imported.');
  if (/\.xlsx$/i.test(file.name)) return readWorkbook(await file.arrayBuffer()); if (!/\.(csv|tsv|txt)$/i.test(file.name)) throw new Error('Choose an .xlsx or .csv file. Save older .xls files as .xlsx first.');
  const text = (await file.text()).replace(/^\ufeff/, ''), first = text.split('\n')[0], sep = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = parseDelimited(text, sep); if (rows.length > LIMITS.rows || rows[0].length > LIMITS.cols) throw new Error(`A table can hold ${LIMITS.rows} rows and ${LIMITS.cols} columns.`);
  return [{ ...newSheet(file.name.replace(/\.\w+$/, ''), rows.length, rows[0].length), cells: rows.map((r) => r.map((v) => (v[0] === '=' ? `'${v}` : v))) }];
}

/* ---------- blocks ---------- */
const TEMPLATES = { 'Action list': [['No.', 'Action', 'Owner', 'Due', 'Status'], ['1', '', '', '', 'Open'], ['2', '', '', '', 'Open'], ['3', '', '', '', 'Open']], 'Risk ranking': [['Hazard or failure', 'Severity', 'Probability', 'Score', 'Decision'], ['', '3', '2', '=B2*C2', '=IF(D2>=10,"Reduce risk","Accept")'], ['', '4', '3', '=B3*C3', '=IF(D3>=10,"Reduce risk","Accept")']], Checklist: [['Check', 'Limit', 'Result', 'Pass?'], ['', '', '', ''], ['', '', '', '']], 'Cost sheet': [['Item', 'Qty', 'Unit price', 'Amount'], ['', '1', '0', '=B2*C2'], ['', '1', '0', '=B3*C3'], ['Total', '', '', '=SUM(D2:D3)']], 'Measurements with statistics': [['Sample', 'Value'], ['1', ''], ['2', ''], ['3', ''], ['4', ''], ['5', ''], ['Average', '=IFERROR(AVERAGE(B2:B6),"")'], ['Standard deviation', '=IFERROR(STDEV(B2:B6),"")']] };
export function blocksInput(f, data, onSource) {
  let list = (data[f.key] = structuredClone(toBlocks(data[f.key]))); const box = h('div', { cls: 'blocks' }), changed = () => { data[f.key] = list; S.dirty = true; };
  const add = (bs, focus = true) => { const n = list.length; list.push(...[].concat(bs)); changed(); draw(); if (focus) { const el = box.children[n]; el?.scrollIntoView({ block: 'nearest' }); $('textarea,input,.grid', el)?.focus(); } };
  const file = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv,.txt', cls: 'hide', onchange: async () => { try { const s = await readTables(file.files[0]); add(s); toast(`${s.length} ${s.length === 1 ? 'table' : 'tables'} added`); } catch (e) { toast(e.message); } file.value = ''; } });
  const today = () => isoLocal(new Date()).slice(0, 10);
  const fromPage = async () => {
    const rows = (await api('/api/records?type=page&limit=200')).rows.filter((r) => ['draft', 'final'].includes(r.status) && r.data.content?.length); if (!rows.length) return toast('There are no pages with content yet.');
    const picked = new Set(), body = h('div', { cls: 'picklist' }, rows.map((r) => h('details', {}, h('summary', {}, `${r.number} r${r.rev} ${r.title}`), toBlocks(r.data.content).map((b, i) => h('label', { cls: 'tick' }, h('input', { type: 'checkbox', onchange: (e) => { const k = `${r.id}:${i}`; if (e.target.checked) picked.add(k); else picked.delete(k); } }), icon(b.t === 'sheet' ? 'sheet' : 'page'), b.t === 'sheet' ? `Table: ${b.name}` : b.t === 'break' ? 'Page break' : (b.x || '').slice(0, 90))))));
    dialog('Insert from pages', body, 'Insert', async () => { if (!picked.size) throw new Error('Tick at least one part.'); const out = []; for (const r of rows) toBlocks(r.data.content).forEach((b, i) => { if (picked.has(`${r.id}:${i}`)) out.push(b.t === 'sheet' ? { ...structuredClone(b), from: `Copied from ${r.number} rev ${r.rev} on ${today()}` } : { ...b }); }); rows.filter((r) => [...picked].some((k) => k.startsWith(`${r.id}:`))).forEach((r) => onSource?.(r)); add(out, false); });
  };
  const fromRegister = () => {
    const sel = h('select', { 'aria-label': 'Register' }, S.M.modules.map((m) => { const o = m.types.filter((t) => !t.restricted && t.id !== 'page'); return o.length ? h('optgroup', { label: m.name }, o.map((t) => h('option', { value: t.id }, t.name))) : null; }));
    dialog('Insert a register as a table', h('div', { cls: 'form' }, h('div', { cls: 'wide' }, h('span', { cls: 'lab' }, 'Register'), sel), h('p', { cls: 'wide small soft' }, 'The newest 200 records as they are now. The table keeps the date it was copied and does not change later.')), 'Insert', async () => { const t = S.T[sel.value], d = await api(`/api/records?type=${t.id}&limit=200`); if (!d.rows.length) throw new Error('This register is empty.'); const rows = registerRows(t, d.rows, { refs: d.refs, users: S.USERS, settings: S.M.settings }).map((r) => r.slice(0, LIMITS.cols).map((v) => { const s = String(v ?? '').slice(0, LIMITS.cell); return s[0] === '=' ? `'${s}` : s; })); add({ ...newSheet(t.name, rows.length, rows[0].length), cells: rows, from: `Copied from the register on ${today()}` }, false); });
  };
  const tpl = h('select', { 'aria-label': 'Add a ready-made table', onchange: () => { const k = tpl.value; tpl.value = ''; if (k) add({ ...newSheet(k, TEMPLATES[k].length, TEMPLATES[k][0].length), cells: structuredClone(TEMPLATES[k]) }); } }, h('option', { value: '' }, 'Ready-made table…'), Object.keys(TEMPLATES).map((k) => h('option', {}, k)));
  const draw = () => {
    box.replaceChildren(...list.map((b, i) => {
      const move = (d) => { [list[i], list[i + d]] = [list[i + d], list[i]]; changed(); draw(); }; let body;
      if (b.t === 'h') body = h('div', { cls: 'row' }, h('input', { cls: `grow blockh${b.l}`, value: b.x, 'aria-label': 'Heading', placeholder: 'Heading', oninput: (e) => { b.x = e.target.value; changed(); } }), h('select', { 'aria-label': 'Heading level', style: 'width:auto', onchange: (e) => { b.l = +e.target.value; changed(); draw(); } }, [[1, 'Heading 1'], [2, 'Heading 2']].map(([v, l]) => h('option', { value: v, selected: b.l === v }, l))));
      else if (b.t === 'p') { const fit = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 4}px`; }, t = h('textarea', { value: b.x, 'aria-label': 'Text', placeholder: 'Text. Start a line with "- " for a bullet or "1. " for a step.', oninput: (e) => { b.x = e.target.value; fit(e.target); changed(); } }); body = t; requestAnimationFrame(() => fit(t)); }
      else if (b.t === 'break') body = h('hr', { cls: 'pagebreak' });
      else body = [h('div', { cls: 'row' }, h('input', { cls: 'grow blockh2', value: b.name, 'aria-label': 'Table name', oninput: (e) => { b.name = e.target.value; changed(); } })), b.from ? h('p', { cls: 'small soft' }, b.from) : null, sheetEditor(b, changed)];
      return h('div', { cls: `block ${b.t}` }, h('div', { cls: 'blocktools' }, h('span', { cls: 'small soft' }, { h: 'Heading', p: 'Text', sheet: 'Table', break: 'Page break' }[b.t]), h('span', { cls: 'grow' }), i ? iconBtn('up', 'Move up', () => move(-1)) : null, i < list.length - 1 ? iconBtn('dn', 'Move down', () => move(1)) : null, iconBtn('trash', 'Remove', () => { const gone = list.splice(i, 1)[0]; changed(); draw(); $('#toast').replaceChildren('Removed. ', h('button', { type: 'button', cls: 'link', onclick: () => { list.splice(i, 0, gone); changed(); draw(); $('#toast').replaceChildren(); } }, 'Undo')); })), body);
    }), h('div', { cls: 'addbar' }, btn('plus', 'Text', () => add({ t: 'p', x: '' })), btn('plus', 'Heading', () => add({ t: 'h', l: 1, x: '' })), btn('sheet', 'Table', () => add(newSheet(`Table ${list.filter((b) => b.t === 'sheet').length + 1}`))), tpl, btn('down', 'Excel or CSV file', () => file.click()), S.T.page ? btn('page', 'From pages', () => fromPage().catch((e) => toast(e.message))) : null, btn('clauses', 'From a register', fromRegister), btn('', 'Page break', () => add({ t: 'break' }, false)), file));
  };
  draw(); return box;
}
