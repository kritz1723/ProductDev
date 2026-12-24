// Turns records and registers into printable PDF pages and spreadsheet rows. Used by the server and by the browser preview.
import { Pdf } from './pdf.js';
import { formTitle, layoutOf } from './layout.js';
import { calculate, display, textLines, toBlocks, trimSheet } from './sheet.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const NUMBER_LOCALES = { '1,234.56': 'en-US', '1.234,56': 'de-DE', '1 234,56': 'fr-FR', '12,34,567.89': 'en-IN' };
export const formatDate = (d, f = 'dd MMM yyyy') => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d ?? ''); return m ? f.replace('yyyy', m[1]).replace('MMM', '@').replace('MM', m[2]).replace('dd', m[3]).replace('@', MONTHS[m[2] - 1]) : d ?? ''; };
export const formatTime = (iso, s = {}) => { const d = new Date(iso), h = d.getUTCHours(), m = String(d.getUTCMinutes()).padStart(2, '0'); return `${formatDate(iso.slice(0, 10), s.dateFormat)}, ${s.timeFormat === '12' ? `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` : `${String(h).padStart(2, '0')}:${m}`} UTC`; };
export const formatNumber = (n, s = {}, digits = 4) => (typeof n === 'number' ? n.toLocaleString(NUMBER_LOCALES[s.numberFormat] ?? 'en-US', { maximumFractionDigits: digits }) : n);
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length), optLabel = (f, v) => { const o = f.options.find((x) => (x.value ?? x) === v); return o?.label ?? o ?? v; };
/** Plain text of one field. ctx: { refs, users, settings } */
export function plain(f, v, { refs = {}, users = {}, settings = {} }) {
  if (isEmpty(v)) return '';
  if (f.type === 'ref') return [].concat(v).map((id) => (refs[id] ? `${refs[id].number}${refs[id].rev > 1 ? ` r${refs[id].rev}` : ''} ${refs[id].title}` : `#${id}`)).join('\n');
  if (f.type === 'user') return users[v]?.name ?? users[v] ?? `User ${v}`;
  if (f.type === 'select') return optLabel(f, v); if (f.type === 'multi') return v.map((x) => optLabel(f, x)).join(', ');
  if (f.type === 'date') return formatDate(v, settings.dateFormat); if (f.type === 'number') return formatNumber(v, settings);
  if (f.type === 'table') return `${v.length} rows`; if (f.type === 'blocks') return toBlocks(v).map((b) => (b.t === 'sheet' ? `[Table: ${b.name}]` : b.x ?? '')).join('\n'); return String(v);
}
const cellOf = (f, v, ctx) => (isEmpty(v) ? '' : f.type === 'number' ? v : f.type === 'date' ? v : plain(f, v, ctx));
/** A register as rows. columns 'all' includes every field, otherwise the ones shown on screen. */
export function registerRows(type, rows, ctx, columns = 'shown') {
  const fs = Object.values(type.sections).flat().filter((f) => !['table', 'blocks'].includes(f.type) && (columns === 'all' || f.l));
  return [['Number', 'Revision', 'Title', 'Status', ...fs.map((f) => f.label)], ...rows.map((r) => [r.number, r.rev, r.title, type.flow.states[r.status].label, ...fs.map((f) => cellOf(f, r.data[f.key], ctx))])];
}
export const sheetRows = (b) => { const v = calculate(b.cells); return { name: b.name, head: b.head, widths: b.cols.map((c) => Math.round(c.w / 7)), formats: b.cols.map((c) => c.f), rows: b.cells.map((r, i) => r.map((c, j) => (c[0] === '=' && c.length > 1 ? { f: c.slice(1), v: v[i][j] } : v[i][j]))) }; };
/** Every table of a record as worksheets, after a summary sheet. */
export function recordSheets(type, r, ctx) {
  const fs = Object.values(type.sections).flat(), out = [{ name: 'Record', head: true, rows: [['Field', 'Value'], ['Number', r.number], ['Revision', r.rev], ['Status', type.flow.states[r.status].label], ...fs.filter((f) => !['table', 'blocks'].includes(f.type)).map((f) => [f.label, cellOf(f, r.data[f.key], ctx)])] }];
  for (const f of fs) { const v = r.data[f.key]; if (isEmpty(v)) continue; if (f.type === 'table') out.push({ name: f.label, head: true, rows: [f.cols.map((c) => c.label), ...v.map((row) => f.cols.map((c) => cellOf(c, row[c.key], ctx)))] }); if (f.type === 'blocks') toBlocks(v).filter((b) => b.t === 'sheet').forEach((b) => out.push(sheetRows(b))); }
  return out;
}

const INK = '#16211d', SOFT = '#5a6a64', LINE = '#cfd8d3', M = 46;
const TINT = (hex) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.1).toString(16).padStart(2, '0')).join('')}`;
class Layout {
  constructor(assets, s, o, head) {
    this.s = s; this.head = head; this.pdf = new Pdf({ ...assets, paper: o.paper ?? s.paper, landscape: !!o.landscape, title: head.title, author: s.company }); this.w = this.pdf.w - 2 * M; this.end = this.pdf.h - 58; this.x = M;
    if (s.logo) { const b = atob(s.logo.split(',')[1]); this.logo = this.pdf.image(Uint8Array.from(b, (c) => c.charCodeAt(0))); }
    this.y = 104;
  }
  room(h) { if (this.y + h > this.end) this.next(); }
  next() { this.pdf.page(); this.y = 104; }
  para(s, { size = 9.5, bold, color = INK, x = 0, w = this.w - x, gap = 5, lead = size * 1.45 } = {}) { for (const l of this.pdf.wrap(s, w, size, bold)) { this.room(lead); this.pdf.text(M + x, this.y + size, l, { size, bold, color }); this.y += lead; } this.y += gap; }
  heading(s, size = 12) { this.room(size * 2 + 26); this.y += 8; const y0 = this.y; this.para(s, { size, bold: true, gap: 3 }); if (size >= 12) { this.pdf.line(M, this.y, M + this.w, this.y, this.s.brand, 1.2); this.y += 8; } return y0; }
  /** Label and value pairs in two columns. */
  pairs(list) {
    const cw = (this.w - 18) / 2; let col = [];
    const flush = () => { if (!col.length) return; const wrapped = col.map(([, v]) => this.pdf.wrap(v || '–', cw)), h = 12 + Math.max(...wrapped.map((l) => l.length)) * 13 + 6; if (h < 300) this.room(h); const top = this.y; let low = top; col.forEach(([k], i) => { let y = top; const x = M + i * (cw + 18); this.pdf.text(x, y + 8, k, { size: 7.5, color: SOFT }); y += 12; for (const l of wrapped[i]) { this.pdf.text(x, y + 9.5, l); y += 13; } low = Math.max(low, y); }); this.y = low + 6; col = []; };
    for (const p of list) { if (this.pdf.wrap(p[1] || '–', cw).length > 8) { flush(); this.room(30); this.pdf.text(M, this.y + 8, p[0], { size: 7.5, color: SOFT }); this.y += 12; this.para(p[1]); } else { col.push(p); if (col.length === 2) flush(); } } flush();
  }
  /** rows of text; the heading row repeats on each page. right: columns aligned right. */
  table(rows, { head = true, weights, right = [], size = 8 } = {}) {
    // Dates stay on one line.
    rows = rows.map((r) => r.map((v) => (/^\d\d [A-Z][a-z]{2} \d{4}$/.test(v) ? v.replace(/ /g, '\u00a0') : v)));
    if (!rows.length) return; const n = Math.max(...rows.map((r) => r.length)), lead = size * 1.4, pad = 4;
    // Every column first gets room for its longest word, then the rest is shared by content.
    const lines = (c) => rows.slice(0, 200).map((r, i) => [String(r[c] ?? ''), head && !i]), wide = (c, sep, cap) => Math.min(cap, Math.max(16, ...lines(c).flatMap(([t, bold]) => t.split(sep).map((x) => this.pdf.width(x.slice(0, 70), size, bold)))) + 2 * pad + 1);
    const low = Array.from({ length: n }, (_, c) => wide(c, /[ \n]+/, 130)), nat = low.map((l, c) => Math.max(l, weights?.[c] ?? wide(c, '\n', 230))), lowSum = low.reduce((a, b) => a + b, 0), extra = nat.map((x, c) => x - low[c] + 1), extraSum = extra.reduce((a, b) => a + b, 0);
    const ws = lowSum >= this.w ? low.map((x) => (x / lowSum) * this.w) : low.map((x, c) => x + (extra[c] / extraSum) * (this.w - lowSum)); let first = true;
    const row = (r, isHead) => {
      const cells = ws.map((w, c) => this.pdf.wrap(String(r[c] ?? ''), w - 2 * pad, size, isHead)); let from = 0; const total = Math.max(...cells.map((c) => c.length));
      while (from < total) {
        let fit = Math.floor((this.end - this.y - 2 * pad) / lead); if (fit < Math.min(total - from, 3)) { this.next(); if (!isHead && head) row(rows[0], true); fit = Math.floor((this.end - this.y - 2 * pad) / lead); }
        const take = Math.min(fit, total - from), h = take * lead + 2 * pad; if (isHead) this.pdf.rect(M, this.y, this.w, h, TINT(this.s.brand)); let x = M;
        cells.forEach((ls, c) => { ls.slice(from, from + take).forEach((l, i) => this.pdf.text(right.includes(c) ? x + ws[c] - pad : x + pad, this.y + pad + size + i * lead - 0.5, l, { size, bold: isHead, align: right.includes(c) ? 'right' : undefined })); x += ws[c]; }); this.y += h; this.pdf.line(M, this.y, M + this.w, this.y, LINE); from += take;
      }
    };
    this.room(50); rows.forEach((r, i) => { row(r, head && first); first = false; }); this.y += 12;
  }
  blocks(v) {
    for (const b of toBlocks(v)) {
      if (b.t === 'break') { this.next(); continue; }
      if (b.t === 'h') { this.heading(b.x, b.l === 2 ? 10.5 : 12.5); continue; }
      if (b.t === 'p') { for (const l of textLines(b.x)) { if (l.k === 'p') { if (l.x.trim()) this.para(l.x, { gap: 4 }); else this.y += 4; } else { this.room(14); this.pdf.text(M + 6, this.y + 9.5, l.k === 'li' ? '•' : `${l.n}.`); this.para(l.x, { x: 22, gap: 2 }); } } this.y += 4; continue; }
      const { vals, cols } = trimSheet(b), body = vals.slice(b.head ? 1 : 0), loc = NUMBER_LOCALES[this.s.numberFormat] ?? 'en-US'; this.room(60); this.para(b.name, { bold: true, size: 9, gap: 0 }); if (b.from) this.para(b.from, { size: 7.5, color: SOFT, gap: 0 }); this.y += 4;
      this.table(vals.map((r) => r.map((x, c) => (/^\d{4}-\d\d-\d\d$/.test(x) ? formatDate(x, this.s.dateFormat) : display(x, cols[c].f, loc)))), { head: b.head, weights: cols.map((c) => c.w), right: cols.map((_, c) => (body.some((r) => typeof r[c] === 'number') && !body.some((r) => typeof r[c] === 'string' && r[c] !== '' && r[c][0] !== '#') ? c : -1)).filter((c) => c >= 0) });
    }
  }
  finish(strict = true) {
    const p = this.pdf, h = this.head, s = this.s, all = p.pages;
    all.forEach((ops, i) => {
      p.ops = []; let x = M; if (this.logo) { const k = Math.min(96 / this.logo.w, 34 / this.logo.h); p.place(this.logo, M, 30, this.logo.w * k, this.logo.h * k); x += this.logo.w * k + 12; }
      p.text(x, 42, s.company, { size: 10.5, bold: true }); const right = [h.number, h.status].filter(Boolean).join('  ·  '), rw = p.width(right, 9, true); p.text(M + this.w, 42, right, { size: 9, bold: true, align: 'right' });
      if (s.address && rw < this.w / 2) p.text(x, 55, p.wrap(s.address.replace(/\n/g, ', '), this.w / 2, 7.5)[0], { size: 7.5, color: SOFT });
      p.text(M, 82, p.wrap(h.title, this.w - 110, 9.5, true)[0], { size: 9.5, bold: true }); if (h.sub) p.text(M + this.w, 82, h.sub, { size: 8, color: SOFT, align: 'right' }); p.line(M, 90, M + this.w, 90, s.brand, 1.6);
      p.line(M, p.h - 44, M + this.w, p.h - 44); p.wrap(s.footer, this.w - 100, 7.5).slice(0, 1).forEach((l) => p.text(M, p.h - 33, l, { size: 7.5, color: SOFT })); p.text(M, p.h - 22, h.stamp, { size: 7.5, color: SOFT }); p.text(M + this.w, p.h - 33, `Page ${i + 1} of ${all.length}`, { size: 8, align: 'right' });
      const over = p.ops; p.ops = []; if (h.mark) { const size = Math.min(76, 480 / Math.max(5, h.mark.length) * 1.4), w = p.width(h.mark, size, true), a = Math.PI / 5; p.text(p.w / 2 - (w / 2) * Math.cos(a), p.h / 2 + (w / 2) * Math.sin(a), h.mark, { size, bold: true, color: '#eef1ef', rot: a }); }
      all[i] = [...p.ops, ...ops, ...over];
    });
    return p.bytes({ strict });
  }
}
const stamp = (o, s) => `Printed by ${o.by} on ${formatTime(o.at, s)}${o.copy ? `, copy ${o.copy}` : ''}`;
/** view: the record as the server returns it. o: { paper, landscape, signatures, links, files, history, by, at, copy } */
export function recordPdf(assets, type, view, ctx, o) {
  const r = view.record, s = ctx.settings, state = type.flow.states[r.status], effective = state.kind === 'done', doc = Object.values(type.sections).flat().find((f) => f.type === 'blocks' && !isEmpty(r.data[f.key]));
  const L = new Layout(assets, s, o, { title: r.title, number: `${r.data.code && type.fields?.code !== false ? `${r.data.code} · ` : ''}${r.number} rev ${r.rev}`, status: state.label, sub: formTitle(type, r.data), mark: effective ? '' : state.kind === 'open' ? (state.label.length < 14 ? state.label : 'In progress') : state.label, stamp: stamp(o, s) });
  L.para(r.title, { size: 18, bold: true, gap: 6 });
  L.pairs([['Record', `${type.name} ${r.number}, revision ${r.rev}`], ['Status', state.label], ['Created', `${view.createdBy}, ${formatTime(r.created_at, s)}`], ['Last change', formatTime(r.updated_at, s)]]);
  if (doc) { const last = view.signatures.at(-1); if (last && effective) L.pairs([['Approved by', last.user_name], ['Approved on', formatTime(last.at, s)]]); L.y += 4; L.blocks(r.data[doc.key]); }
  for (const [name, fields] of layoutOf(type, r.data)) {
    const fs = fields.filter((f) => f !== doc && !isEmpty(r.data[f.key])); if (!fs.length) continue; L.heading(doc ? `${name} details` : name); let run = [];
    const flush = () => { L.pairs(run); run = []; };
    for (const f of fs) { const v = r.data[f.key]; if (f.type === 'table') { flush(); L.room(64); L.para(f.label, { bold: true, size: 9, gap: 3 }); L.table([f.cols.map((c) => c.label), ...v.map((row) => f.cols.map((c) => plain(c, row[c.key], ctx)))], { right: f.cols.map((c, i) => (c.type === 'number' ? i : -1)).filter((i) => i >= 0) }); } else if (f.type === 'blocks') { flush(); L.blocks(v); } else if (f.type === 'area') { flush(); L.room(30); L.para(f.label, { size: 7.5, color: SOFT, gap: 0 }); L.para(plain(f, v, ctx)); } else run.push([f.label, plain(f, v, ctx)]); } flush();
  }
  if (o.signatures !== false) { L.heading('Electronic signatures'); if (view.signatures.length) L.table([['Name', 'Meaning', 'Date and time', 'Comment', 'Content hash'], ...view.signatures.map((x) => [x.user_name, x.meaning, formatTime(x.at, s), x.comment ?? '', x.content_hash.slice(0, 16)])]); else L.para('Not signed yet.', { color: SOFT }); }
  if (o.links && view.linked.length) { L.heading('Linked records'); L.table([['Number', 'Title', 'Status'], ...view.linked.map((x) => [x.number, x.title, ctx.stateLabel?.(x) ?? x.status])]); }
  if (o.files && view.attachments.length) { L.heading('Attached files'); L.table([['File', 'Added by', 'Date', 'SHA-256'], ...view.attachments.map((a) => [a.name, a.user_name, formatTime(a.at, s), a.sha256])]); }
  if (view.revisions.length > 1) { L.heading('Revision history'); L.table([['Revision', 'Title', 'Status'], ...view.revisions.map((x) => [String(x.rev), x.title, type.flow.states[x.status].label])]); }
  if (o.history) { L.heading('Audit trail'); L.table([['Time', 'User', 'Action', 'Detail'], ...view.audit.map((a) => [formatTime(a.at, s), a.user_name, a.action, a.detail.changes ? `Changed: ${Object.keys(a.detail.changes).map((k) => Object.values(type.sections).flat().find((f) => f.key === k)?.label ?? k).join(', ')}` : a.detail.comment ?? a.detail.note ?? (a.detail.to ? `${a.detail.from} → ${a.detail.to}` : '')])]); }
  return L.finish();
}
/** Any table of rows as a report. */
export function tablePdf(assets, { title, note, number = '', rows }, ctx, o) {
  const s = ctx.settings, wide = rows[0].length > 6, L = new Layout(assets, s, { landscape: wide, ...o }, { title, number, status: '', sub: `${rows.length - 1} rows`, stamp: stamp(o, s) });
  L.para(title, { size: 18, bold: true, gap: 4 }); if (note) L.para(note, { color: SOFT });
  const numeric = rows[0].map((_, c) => (rows.slice(1).some((r) => typeof r[c] === 'number') ? c : -1)).filter((c) => c >= 0);
  L.table(rows.map((r) => r.map((v) => (typeof v === 'number' ? formatNumber(v, s) : /^\d{4}-\d\d-\d\d$/.test(v) ? formatDate(v, s.dateFormat) : v))), { right: numeric, size: wide ? 7.5 : 8.5 }); return L.finish();
}
/** Matrices and overviews as rows. modules: [{ key, name, types: [{ id, name }] }] */
export function reportRows(name, d, modules) {
  const types = Object.fromEntries(modules.flatMap((m) => m.types).map((t) => [t.id, t.name]));
  if (name === 'clauses') return { title: 'ISO 13485 coverage', note: 'Functions, evidence and effective documents per clause. Labels are short working names, not the text of the standard.', rows: [['Clause', 'Requirement', 'Functions (records)', 'Effective documents'], ...d.map((c) => [c.clause, c.label, c.types.filter((t) => types[t.id]).map((t) => `${types[t.id]} (${t.n ?? 0})`).join(', '), c.documents.map((x) => `${x.number} ${x.title}`).join('\n')])] };
  if (name === 'skills') return { title: 'Skill matrix', note: 'Employees against approved courses.', rows: [['Employee', ...d.courses.map((c) => c.title)], ...d.rows.map((r) => [r.name, ...r.cells.map((c) => c ?? '')])] };
  const names = { V: 'View', C: 'Create', E: 'Edit', A: 'Approve', X: 'Export', P: 'Print' };
  return { title: 'Roles and permissions', note: 'A function listed separately replaces the permission of its department.', rows: [['Role', 'Active', 'Department or function', 'Permissions', 'Assigned to'], ...d.flatMap((r) => Object.entries(r.grants).map(([k, v], i) => [i ? '' : r.name, i ? '' : r.active ? 'Yes' : 'No', k.startsWith('t:') ? types[k.slice(2)] ?? k : modules.find((m) => m.key === k)?.name ?? k, [...v].map((a) => names[a]).join(', ') || 'Hidden', i ? '' : r.users.join(', ')]))] };
}
