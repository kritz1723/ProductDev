// ZIP and Excel (.xlsx) files, written from the published formats.
const enc = new TextEncoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export const concat = (parts) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const le = (...pairs) => { const out = []; for (const [v, n] of pairs) for (let i = 0; i < n; i++) out.push(Math.floor(v / 256 ** i) & 255); return Uint8Array.from(out); };
/** files: [{ name, data }]; deflate: optional raw-deflate function. */
export function zip(files, { deflate, date = new Date() } = {}) {
  const parts = [], dir = []; let at = 0;
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1), day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data, z = deflate?.(raw), small = z && z.length < raw.length, body = small ? z : raw;
    const meta = [[20, 2], [0x800, 2], [small ? 8 : 0, 2], [time, 2], [day, 2], [crc32(raw), 4], [body.length, 4], [raw.length, 4], [name.length, 2], [0, 2]];
    const head = le([0x04034b50, 4], ...meta); parts.push(head, name, body);
    dir.push(le([0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), name); at += head.length + name.length + body.length;
  }
  const d = concat(dir); return concat([...parts, d, le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [d.length, 4], [at, 4], [0, 2])]);
}
const x = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const serial = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 864e5) + 25569;
/** sheets: [{ name, rows: [[cell]], widths, head, formats }]. cell: text, number, or { f: formula, v: value }. */
export function xlsx(sheets, opt = {}) {
  const used = new Set(), named = sheets.map((s) => { let base = (s.name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().replace(/^'+|'+$/g, '').slice(0, 31) || 'Sheet', n = base, i = 2; while (used.has(n.toLowerCase())) n = `${base.slice(0, 27)} (${i++})`; used.add(n.toLowerCase()); return { ...s, name: n }; });
  const FMT = { '': 0, 0: 3, '0.0': 4, '0.00': 5, '%': 6 }, XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org';
  const cell = (v, r, c, s) => {
    const at = `${col(c)}${r + 1}`, head = s.head && r === 0; if (v === '' || v === null || v === undefined) return head ? `<c r="${at}" s="1"/>` : '';
    const st = head ? 1 : FMT[s.formats?.[c] ?? ''] ?? 0;
    if (typeof v === 'object') { const n = typeof v.v === 'number', b = typeof v.v === 'boolean', err = /^#[A-Z/0]+[!?]$/.test(v.v); return `<c r="${at}" s="${st}"${n ? '' : b ? ' t="b"' : err ? ' t="e"' : ' t="str"'}><f>${x(v.f)}</f><v>${b ? +v.v : err ? x(['#DIV/0!', '#REF!', '#NAME?', '#VALUE!'].includes(v.v) ? v.v : '#VALUE!') : x(v.v)}</v></c>`; }
    if (typeof v === 'number') return `<c r="${at}" s="${st}"><v>${v}</v></c>`;
    if (/^\d{4}-\d\d-\d\d$/.test(v) && v >= '1900-03-01') return `<c r="${at}" s="2"><v>${serial(v)}</v></c>`;
    return `<c r="${at}" s="${head ? 1 : 7}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  };
  const body = named.map((s) => { const w = Math.max(1, ...s.rows.map((r) => r.length)); return `${XML}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">${s.head ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols>${Array.from({ length: w }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${s.widths?.[i] ?? Math.min(48, Math.max(10, ...s.rows.slice(0, 200).map((r) => String(r[i]?.v ?? r[i] ?? '').length + 2)))}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c, s)).join('')}</row>`).join('')}</sheetData>${s.head && s.rows.length > 1 && s.filter ? `<autoFilter ref="A1:${col(w - 1)}${s.rows.length}"/>` : ''}<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`; });
  const xf = (n, more = '') => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"${more}`;
  return zip([
    { name: '[Content_Types].xml', data: `${XML}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${XML}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${XML}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${named.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${XML}<Relationships xmlns="${NS}/package/2006/relationships">${named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${named.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `${XML}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="#,##0.0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFEA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">${xf(0, '/>')}<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>${xf(164, '/>')}${xf(3, '/>')}${xf(165, '/>')}${xf(4, '/>')}${xf(10, '/>')}${xf(0, ' applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...body.map((data, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data })),
  ], opt);
}
// Leading = + - @ would run as a formula in a spreadsheet program.
export const csv = (rows) => `\ufeff${rows.map((r) => r.map((v) => `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v?.v ?? v ?? '')).replace(/"/g, '""')}"`).join(',')).join('\r\n')}`;
