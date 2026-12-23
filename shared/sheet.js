// Page content: text and spreadsheet blocks, with a small formula engine. Runs in the browser and on the server.
export const LIMITS = { rows: 500, cols: 30, blocks: 100, cell: 2000 };
export const colName = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const colIndex = (s) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export const newSheet = (name = 'Table', rows = 6, cols = 4) => ({ t: 'sheet', name, head: true, cols: Array.from({ length: cols }, () => ({ w: 140, f: '' })), cells: Array.from({ length: rows }, () => Array(cols).fill('')) });

/** Plain text with "# heading" lines becomes heading and text blocks. */
export function toBlocks(v) {
  if (Array.isArray(v)) return v; if (!v) return [];
  const out = []; let buf = [];
  const flush = () => { const x = buf.join('\n').trim(); if (x) out.push({ t: 'p', x }); buf = []; };
  for (const line of String(v).split('\n')) { const m = /^(#{1,2}) (.*)/.exec(line); if (m) { flush(); out.push({ t: 'h', l: m[1].length, x: m[2].trim() }); } else buf.push(line); }
  flush(); return out;
}
/** Splits a text block into paragraphs, bullets and numbered steps. */
export const textLines = (x) => String(x ?? '').split('\n').map((s) => { const b = /^\s*[-•] (.*)/.exec(s), n = /^\s*(\d+)[.)] (.*)/.exec(s); return b ? { k: 'li', x: b[1] } : n ? { k: 'ol', n: n[1], x: n[2] } : { k: 'p', x: s }; });

export function checkBlocks(v) {
  const problems = [], bad = (m) => { problems.push(m); };
  const blocks = toBlocks(v).map((b, i) => {
    const at = `Block ${i + 1}`;
    if (b?.t === 'h') return { t: 'h', l: b.l === 2 ? 2 : 1, x: String(b.x ?? '').trim().slice(0, 300) };
    if (b?.t === 'p') { const x = String(b.x ?? ''); if (x.length > 50000) bad(`${at} is too long`); return { t: 'p', x }; }
    if (b?.t === 'break') return { t: 'break' };
    if (b?.t === 'sheet') {
      const cells = b.cells; if (!Array.isArray(cells) || !Array.isArray(b.cols) || !b.cols.length || !cells.length || cells.some((r) => !Array.isArray(r) || r.length !== b.cols.length)) { bad(`${at} is not a valid table`); return null; }
      if (cells.length > LIMITS.rows || b.cols.length > LIMITS.cols) bad(`${at} is larger than ${LIMITS.rows} rows or ${LIMITS.cols} columns`);
      if (cells.some((r) => r.some((c) => String(c ?? '').length > LIMITS.cell))) bad(`${at} has a cell longer than ${LIMITS.cell} characters`);
      return { t: 'sheet', name: String(b.name ?? 'Table').trim().slice(0, 100) || 'Table', head: !!b.head, ...(b.from && { from: String(b.from).slice(0, 200) }), cols: b.cols.map((c) => ({ w: Math.min(600, Math.max(50, Math.round(Number(c?.w)) || 140)), f: ['', '0', '0.0', '0.00', '%'].includes(c?.f) ? c.f : '' })), cells: cells.map((r) => r.map((c) => String(c ?? ''))) };
    }
    bad(`${at} has an unknown kind`); return null;
  });
  if (blocks.length > LIMITS.blocks) bad(`A page can hold ${LIMITS.blocks} blocks`);
  return { blocks: blocks.filter(Boolean), problems };
}

/* ---------- formulas ---------- */
class Err { constructor(c) { this.code = c; } toString() { return this.code; } }
const E = { ref: new Err('#REF!'), div: new Err('#DIV/0!'), name: new Err('#NAME?'), value: new Err('#VALUE!'), cycle: new Err('#CYCLE!'), syntax: new Err('#ERROR!') };
const TOKEN = /\s*(?:("(?:[^"]|"")*")|(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)|(\$?[A-Za-z]{1,2}\$?\d{1,4})(?![A-Za-z0-9_(])|(#REF!)|([A-Za-z][A-Za-z0-9.]*)|(<>|<=|>=|[-+*/^&=<>(),:%]))/y;
function lex(src) {
  const out = []; TOKEN.lastIndex = 0; let end = 0;
  while (end < src.length) { if (!src.slice(end).trim()) break; TOKEN.lastIndex = end; const m = TOKEN.exec(src); if (!m) throw E.syntax; end = TOKEN.lastIndex; out.push(m[1] !== undefined ? { k: 'str', v: m[1].slice(1, -1).replace(/""/g, '"') } : m[2] !== undefined ? { k: 'num', v: +m[2] } : m[3] ? { k: 'ref', v: m[3] } : m[4] ? { k: 'bad' } : m[5] ? { k: 'id', v: m[5].toUpperCase() } : { k: 'op', v: m[6] }); }
  return out;
}
const cellNumber = (s) => { const t = s.trim(); if (/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?%?$/.test(t)) return t.endsWith('%') ? parseFloat(t) / 100 : Number(t); };
const isErr = (v) => v instanceof Err, num = (v) => { if (isErr(v)) throw v; if (v === '' || v === null) return 0; if (typeof v === 'boolean') return +v; if (typeof v === 'number') return v; const n = cellNumber(String(v)); if (n === undefined) throw E.value; return n; };
const str = (v) => { if (isErr(v)) throw v; return typeof v === 'boolean' ? String(v).toUpperCase() : typeof v === 'number' ? String(+v.toPrecision(15)) : String(v); };
const flat = (args) => args.flatMap((a) => (Array.isArray(a) ? a.flat() : [a])), nums = (args) => args.flatMap((a) => (Array.isArray(a) ? a.flat().map((v) => { if (isErr(v)) throw v; return v; }).filter((v) => typeof v === 'number') : [num(a)]));
const mean = (a) => { if (!a.length) throw E.div; return a.reduce((x, y) => x + y, 0) / a.length; };
const variance = (a) => { if (a.length < 2) throw E.div; const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); };
const truth = (v) => { if (isErr(v)) throw v; if (typeof v === 'string' && v !== '') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; } return !!num(v); };
const compare = (a, op, b) => { if (isErr(a)) throw a; if (isErr(b)) throw b; if (typeof a === 'number' && b === '') b = 0; if (typeof b === 'number' && a === '') a = 0; const c = typeof a === typeof b ? (typeof a === 'string' ? a.toLowerCase().localeCompare(b.toLowerCase()) : a - b) : typeof a === 'number' ? -1 : 1; return { '=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[op]; };
const matcher = (crit) => { const m = /^(<>|<=|>=|=|<|>)?(.*)$/s.exec(str(crit)), n = cellNumber(m[2]), want = n ?? m[2]; return (v) => { if (isErr(v)) return false; const op = m[1] || '='; if (n !== undefined && typeof v !== 'number') return op === '<>'; if (n === undefined && typeof v !== 'string') return op === '<>'; return compare(v, op, want); }; };
const roundTo = (x, d) => { const s = Math.sign(x), a = Math.abs(x); return s * Number(`${Math.round(Number(`${a}e${d}`))}e${-d}`) || 0; };
const FN = {
  SUM: (...a) => nums(a).reduce((x, y) => x + y, 0), AVERAGE: (...a) => mean(nums(a)), MIN: (...a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; }, MAX: (...a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (...a) => flat(a).filter((v) => typeof v === 'number').length, COUNTA: (...a) => flat(a).filter((v) => v !== '').length, MEDIAN: (...a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw E.div; const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; },
  STDEV: (...a) => Math.sqrt(variance(nums(a))), VAR: (...a) => variance(nums(a)), PRODUCT: (...a) => nums(a).reduce((x, y) => x * y, 1), ABS: (x) => Math.abs(num(x)), SQRT: (x) => { const n = num(x); if (n < 0) throw E.value; return Math.sqrt(n); }, ROUND: (x, d = 0) => roundTo(num(x), num(d)), INT: (x) => Math.floor(num(x)), MOD: (a, b) => { const d = num(b); if (!d) throw E.div; return num(a) - d * Math.floor(num(a) / d); },
  AND: (...a) => flat(a).filter((v) => v !== '').every(truth), OR: (...a) => flat(a).filter((v) => v !== '').some(truth), NOT: (x) => !truth(x), LEN: (x) => str(x).length, UPPER: (x) => str(x).toUpperCase(), LOWER: (x) => str(x).toLowerCase(), TRIM: (x) => str(x).trim(), CONCATENATE: (...a) => flat(a).map(str).join(''),
  COUNTIF: (r, c) => flat([r]).filter(matcher(c)).length,
  SUMIF: (r, c, s = r) => { const m = matcher(c), a = flat([r]), b = flat([s]); return a.reduce((t, v, i) => t + (m(v) && typeof b[i] === 'number' ? b[i] : 0), 0); },
};
export const FUNCTIONS = ['IF', 'IFERROR', ...Object.keys(FN)].sort();
/** Calculates every cell. Results are numbers, text, booleans or error codes such as #DIV/0!. */
export function calculate(cells) {
  const done = cells.map((r) => r.map(() => undefined)), busy = new Set();
  const at = (r, c) => {
    if (r < 0 || c < 0 || r >= cells.length || c >= cells[0].length) return E.ref;
    if (done[r][c] !== undefined) return done[r][c];
    const raw = cells[r][c], key = r * 1000 + c; let v;
    if (busy.has(key)) return E.cycle;
    if (raw[0] === '=' && raw.length > 1) { busy.add(key); try { v = evaluate(raw.slice(1), at); if (Array.isArray(v)) v = E.value; if (typeof v === 'number' && !Number.isFinite(v)) v = E.value; } catch (x) { v = isErr(x) ? x : x instanceof RangeError ? E.cycle : E.syntax; } busy.delete(key); } else v = cellNumber(raw) ?? raw;
    return (done[r][c] = v);
  };
  cells.forEach((row, r) => row.forEach((_, c) => at(r, c)));
  return done.map((r) => r.map((v) => (isErr(v) ? v.code : v)));
}
function evaluate(src, at) {
  const t = lex(src); let i = 0;
  const is = (v) => t[i]?.k === 'op' && t[i].v === v, eat = (v) => { if (!is(v)) throw E.syntax; i++; }, pos = (s) => { const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(s); return [m[2] - 1, colIndex(m[1])]; };
  const bin = (next, ops, fn) => () => { let a = next(); while (t[i]?.k === 'op' && ops.includes(t[i].v)) { const o = t[i++].v; a = fn(a, o, next()); } return a; };
  const one = (v) => { if (Array.isArray(v)) throw E.value; return v; };
  const atom = () => {
    const x = t[i++]; if (!x) throw E.syntax;
    if (x.k === 'num' || x.k === 'str') return x.v; if (x.k === 'bad') return E.ref;
    if (x.k === 'ref') { const a = pos(x.v); if (!is(':')) return at(...a); i++; const y = t[i++]; if (y?.k !== 'ref') throw E.syntax; const b = pos(y.v), out = []; for (let r = Math.min(a[0], b[0]); r <= Math.max(a[0], b[0]); r++) { const row = []; for (let c = Math.min(a[1], b[1]); c <= Math.max(a[1], b[1]); c++) row.push(at(r, c)); out.push(row); } return out; }
    if (x.k === 'id') {
      if (!is('(')) { if (x.v === 'TRUE') return true; if (x.v === 'FALSE') return false; throw E.name; }
      i++; const args = [], lazy = x.v === 'IF' || x.v === 'IFERROR';
      if (!is(')')) for (;;) { if (lazy) { const from = i; let v; try { v = one(top()); } catch (e) { if (!isErr(e) || e === E.syntax) throw e; v = e; let d = 0; i = from; while (i < t.length && !(d === 0 && (is(',') || is(')')))) { if (is('(')) d++; if (is(')')) d--; i++; } } args.push(v); } else args.push(top()); if (is(',')) { i++; continue; } break; }
      eat(')');
      if (x.v === 'IF') { if (args.length < 2) throw E.syntax; return truth(args[0]) ? args[1] : args[2] ?? false; }
      if (x.v === 'IFERROR') return isErr(args[0]) ? args[1] ?? '' : args[0];
      if (!Object.hasOwn(FN, x.v)) throw E.name; if (!args.length) throw E.syntax; return FN[x.v](...args);
    }
    if (x.k === 'op' && x.v === '(') { const v = top(); eat(')'); return v; }
    if (x.k === 'op' && (x.v === '-' || x.v === '+')) { const v = num(one(post())); return x.v === '-' ? -v : v; }
    throw E.syntax;
  };
  const post = () => { let v = atom(); while (is('%')) { i++; v = num(one(v)) / 100; } return v; };
  const pow = bin(post, '^', (a, _, b) => num(one(a)) ** num(one(b))), mul = bin(pow, '*/', (a, o, b) => { const y = num(one(b)); if (o === '/' && !y) throw E.div; return o === '*' ? num(one(a)) * y : num(one(a)) / y; });
  const add = bin(mul, '+-', (a, o, b) => (o === '+' ? num(one(a)) + num(one(b)) : num(one(a)) - num(one(b)))), cat = bin(add, '&', (a, _, b) => str(one(a)) + str(one(b))), top = bin(cat, ['=', '<>', '<', '>', '<=', '>='], (a, o, b) => compare(one(a), o, one(b)));
  const v = top(); if (i < t.length) throw E.syntax; if (isErr(v)) throw v; return v;
}
const REFS = /"(?:[^"]|"")*"|(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4})(?::(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4}))?(?![A-Za-z0-9_(])/g;
const guard = (s, m, off) => off > 0 && /[A-Za-z0-9_.]/.test(s[off - 1]);
/** Copying a formula: relative references move with it. */
export const shiftFormula = (f, dr, dc) => (f[0] !== '=' ? f : f.replace(REFS, (m, c1, a, r1, n, c2, b, r2, n2, off, s) => { if (!a || guard(s, m, off)) return m; const go = (cx, col, rx, row) => { const c = cx ? colIndex(col) : colIndex(col) + dc, r = rx ? +row : +row + dr; return c < 0 || r < 1 ? '#REF!' : `${cx}${colName(c)}${rx}${r}`; }; return go(c1, a, r1, n) + (b ? `:${go(c2, b, r2, n2)}` : ''); }));
/** Inserting (n=1) or deleting (n=-1) a row or column keeps every formula pointing at the same cells. */
export function resize(sheet, axis, at, n) {
  const fix = (i, end) => (n > 0 ? (i >= at ? i + 1 : i) : i === at ? (end === undefined ? null : end ? i - 1 : i) : i > at ? i - 1 : i);
  const adjust = (f) => (f[0] !== '=' ? f : f.replace(REFS, (m, c1, a, r1, x, c2, b, r2, y, off, s) => {
    if (!a || guard(s, m, off)) return m; const put = (cx, c, rx, r) => `${cx}${colName(c)}${rx}${r + 1}`; let [ca, ra] = [colIndex(a), x - 1];
    if (!b) { const v = fix(axis === 'row' ? ra : ca); if (v === null) return '#REF!'; return axis === 'row' ? put(c1, ca, r1, v) : put(c1, v, r1, ra); }
    let [cb, rb] = [colIndex(b), y - 1]; if (axis === 'row') { ra = fix(ra, false); rb = fix(rb, true); if (rb < ra) return '#REF!'; } else { ca = fix(ca, false); cb = fix(cb, true); if (cb < ca) return '#REF!'; }
    return `${put(c1, ca, r1, ra)}:${put(c2, cb, r2, rb)}`;
  }));
  const cells = sheet.cells.map((r) => r.map(adjust)), cols = sheet.cols.map((c) => ({ ...c }));
  if (axis === 'row') { if (n > 0) cells.splice(at, 0, cols.map(() => '')); else cells.splice(at, 1); } else { if (n > 0) cols.splice(at, 0, { w: 140, f: '' }); else cols.splice(at, 1); for (const r of cells) if (n > 0) r.splice(at, 0, ''); else r.splice(at, 1); }
  return { ...sheet, cols, cells };
}
/** A table without its empty last rows and columns, for reading and printing. */
export function trimSheet(b) {
  let R = b.cells.length, C = b.cols.length; while (R > 1 && b.cells[R - 1].every((c) => c === '')) R--; while (C > 1 && b.cells.every((r) => r[C - 1] === '')) C--;
  const vals = calculate(b.cells); return { cols: b.cols.slice(0, C), vals: vals.slice(0, R).map((r) => r.slice(0, C)) };
}
/** Text shown for a calculated value. */
export function display(v, f, locale = 'en') {
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (typeof v !== 'number') return String(v ?? '');
  if (f === '%') return `${(v * 100).toLocaleString(locale, { maximumFractionDigits: 2 })}%`;
  if (f) { const d = f === '0' ? 0 : f.length - 2; return v.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d }); }
  return Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : String(+v.toPrecision(10));
}
/** Tab-separated text, as copied from Excel. Quoted cells may contain line breaks. */
export function parseDelimited(text, sep = '\t') {
  const rows = [[]]; let cur = '', q = false; const s = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"' && cur === '') q = true; else if (c === sep) { rows.at(-1).push(cur); cur = ''; } else if (c === '\n') { rows.at(-1).push(cur); cur = ''; rows.push([]); } else cur += c; }
  rows.at(-1).push(cur); const w = Math.max(...rows.map((r) => r.length)); return rows.map((r) => [...r, ...Array(w - r.length).fill('')]);
}
