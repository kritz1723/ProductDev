// A small PDF writer: embedded, subset TrueType fonts (so ₹ ≤ ± ✓ and accents print correctly), lines, boxes and JPEG images.
import { concat } from './zip.js';
const enc = new TextEncoder();
export class MissingGlyphs extends Error { constructor(chars) { super(`These characters are not in the document font: ${[...chars].slice(0, 12).join(' ')}`); this.chars = chars; } }

class Font {
  constructor(bytes) {
    this.b = bytes; const v = (this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)); this.t = {};
    for (let i = 0, n = v.getUint16(4); i < n; i++) { const o = 12 + i * 16; this.t[String.fromCharCode(...bytes.subarray(o, o + 4))] = [v.getUint32(o + 8), v.getUint32(o + 12)]; }
    const T = (k) => this.t[k][0]; this.upm = v.getUint16(T('head') + 18); this.long = v.getInt16(T('head') + 50); this.asc = v.getInt16(T('hhea') + 4); this.desc = v.getInt16(T('hhea') + 6); this.nh = v.getUint16(T('hhea') + 34); this.n = v.getUint16(T('maxp') + 4);
    this.map = new Map(); const c = T('cmap'); let best;
    for (let i = 0; i < v.getUint16(c + 2); i++) { const o = c + v.getUint32(c + 8 + i * 8), f = v.getUint16(o); if (f === 12 || (f === 4 && !best)) best = [f, o]; if (f === 12) break; }
    const [f, o] = best;
    if (f === 12) for (let i = 0, n = v.getUint32(o + 12); i < n; i++) { const p = o + 16 + i * 12, s = v.getUint32(p), e = v.getUint32(p + 4), g = v.getUint32(p + 8); for (let x = s; x <= e; x++) this.map.set(x, g + x - s); }
    else { const n = v.getUint16(o + 6) / 2; for (let i = 0; i < n; i++) { const e = v.getUint16(o + 14 + i * 2), s = v.getUint16(o + 16 + (n + i) * 2), d = v.getInt16(o + 16 + (2 * n + i) * 2), rp = o + 16 + (3 * n + i) * 2, r = v.getUint16(rp); for (let x = s; x <= e && x !== 0xffff; x++) { const g = r ? v.getUint16(rp + r + (x - s) * 2) : x; if (g) this.map.set(x, (g + d) & 0xffff); } } }
    this.used = new Map([[0, 0]]);
  }
  adv(g) { return this.v.getUint16(this.t.hmtx[0] + Math.min(g, this.nh - 1) * 4); }
  loc(g) { const l = this.t.loca[0]; return this.long ? [this.v.getUint32(l + g * 4), this.v.getUint32(l + g * 4 + 4)] : [this.v.getUint16(l + g * 2) * 2, this.v.getUint16(l + g * 2 + 2) * 2]; }
  width(s, size) { let w = 0; for (const ch of s) w += this.adv(this.map.get(ch.codePointAt(0)) ?? 0); return (w * size) / this.upm; }
  /** Keeps glyph numbers but drops the outlines nobody uses. */
  subset() {
    const keep = new Set(this.used.keys()), add = (g) => { const [a, b] = this.loc(g), o = this.t.glyf[0] + a; if (b - a < 10 || this.v.getInt16(o) >= 0) return; let p = o + 10, fl; do { fl = this.v.getUint16(p); const k = this.v.getUint16(p + 2); if (!keep.has(k)) { keep.add(k); add(k); } p += 4 + (fl & 1 ? 4 : 2) + (fl & 8 ? 2 : fl & 64 ? 4 : fl & 128 ? 8 : 0); } while (fl & 32); };
    [...keep].forEach(add);
    const parts = [], loca = new Uint8Array((this.n + 1) * 4), lv = new DataView(loca.buffer); let at = 0;
    for (let g = 0; g < this.n; g++) { lv.setUint32(g * 4, at); if (keep.has(g)) { const [a, b] = this.loc(g), d = this.b.subarray(this.t.glyf[0] + a, this.t.glyf[0] + b); parts.push(d, new Uint8Array((4 - (d.length % 4)) % 4)); at += d.length + ((4 - (d.length % 4)) % 4); } } lv.setUint32(this.n * 4, at);
    const raw = (k) => this.b.slice(this.t[k][0], this.t[k][0] + this.t[k][1]), head = raw('head'); new DataView(head.buffer).setInt16(50, 1); new DataView(head.buffer).setUint32(8, 0);
    const tabs = [['cvt ', this.t['cvt '] && raw('cvt ')], ['fpgm', this.t.fpgm && raw('fpgm')], ['glyf', concat(parts)], ['head', head], ['hhea', raw('hhea')], ['hmtx', raw('hmtx')], ['loca', loca], ['maxp', raw('maxp')], ['prep', this.t.prep && raw('prep')]].filter((x) => x[1]);
    const n = tabs.length, p = 2 ** Math.floor(Math.log2(n)), dir = new Uint8Array(12 + n * 16), dv = new DataView(dir.buffer), out = [dir]; let o = dir.length;
    dv.setUint32(0, 0x10000); dv.setUint16(4, n); dv.setUint16(6, p * 16); dv.setUint16(8, Math.log2(p)); dv.setUint16(10, n * 16 - p * 16);
    tabs.forEach(([k, d], i) => { const pad = new Uint8Array(d.length + ((4 - (d.length % 4)) % 4)); pad.set(d); const pv = new DataView(pad.buffer); let sum = 0; for (let j = 0; j < pad.length; j += 4) sum = (sum + pv.getUint32(j)) >>> 0; const q = 12 + i * 16; dir.set(enc.encode(k), q); dv.setUint32(q + 4, sum); dv.setUint32(q + 8, o); dv.setUint32(q + 12, d.length); out.push(pad); o += pad.length; });
    return concat(out);
  }
}
const n2 = (x) => String(Math.round(x * 100) / 100), hex4 = (n) => n.toString(16).padStart(4, '0').toUpperCase(), rgb = (h) => [1, 3, 5].map((i) => n2(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
const uni = (s) => `<FEFF${[...Array(s.length).keys()].map((i) => hex4(s.charCodeAt(i))).join('')}>`;
/** Coordinates are in points from the top left. */
export class Pdf {
  constructor({ regular, bold, deflate, paper = 'A4', landscape = false, title = '', author = '' }) {
    this.f = { r: new Font(regular), b: new Font(bold) }; this.deflate = deflate; this.info = { title, author }; const [w, h] = paper === 'Letter' ? [612, 792] : [595.28, 841.89]; [this.w, this.h] = landscape ? [h, w] : [w, h]; this.pages = []; this.images = []; this.missing = new Set(); this.page();
  }
  page() { this.ops = []; this.pages.push(this.ops); }
  clean(s) { return String(s ?? '').normalize('NFC').replace(/\t/g, '    ').replace(/[\u200b-\u200d\u2060\ufeff\ufe0f\u00ad]/g, '').replace(/[\u202f\u2007]/g, '\u00a0').replace(/[\x00-\x09\x0b-\x1f]/g, ''); }
  width(s, size = 9.5, bold) { return this.f[bold ? 'b' : 'r'].width(this.clean(s), size); }
  text(x, y, s, { size = 9.5, bold, color = '#16211d', align, rot } = {}) {
    s = this.clean(s); if (!s) return; const k = bold ? 'b' : 'r', f = this.f[k]; let h = '';
    for (const ch of s) { const u = ch.codePointAt(0), g = f.map.get(u); if (!g) { this.missing.add(ch); continue; } f.used.set(g, u); h += hex4(g); }
    if (align) { const w = f.width(s, size); x -= align === 'right' ? w : w / 2; }
    const m = rot ? [Math.cos(rot), Math.sin(rot), -Math.sin(rot), Math.cos(rot)] : [1, 0, 0, 1];
    this.ops.push(`BT /${k} ${n2(size)} Tf ${rgb(color)} rg ${m.map((v) => v.toFixed(4)).join(' ')} ${n2(x)} ${n2(this.h - y)} Tm <${h}> Tj ET`);
  }
  line(x1, y1, x2, y2, color = '#d5ddd8', w = 0.6) { this.ops.push(`${rgb(color)} RG ${w} w ${n2(x1)} ${n2(this.h - y1)} m ${n2(x2)} ${n2(this.h - y2)} l S`); }
  rect(x, y, w, h, color) { this.ops.push(`${rgb(color)} rg ${n2(x)} ${n2(this.h - y - h)} ${n2(w)} ${n2(h)} re f`); }
  /** JPEG bytes; returns its size so callers can scale it. */
  image(bytes) {
    for (let i = 2; i < bytes.length - 9;) { if (bytes[i] !== 0xff) break; const m = bytes[i + 1], l = (bytes[i + 2] << 8) | bytes[i + 3]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { this.images.push({ bytes, h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8], n: bytes[i + 9] }); return { id: this.images.length - 1, ...this.images.at(-1) }; } i += 2 + l; }
    return null;
  }
  place(img, x, y, w, h) { this.ops.push(`q ${n2(w)} 0 0 ${n2(h)} ${n2(x)} ${n2(this.h - y - h)} cm /I${img.id} Do Q`); }
  wrap(s, width, size = 9.5, bold) {
    const f = this.f[bold ? 'b' : 'r'], out = [];
    for (const para of this.clean(s).split('\n')) {
      let line = '';
      for (let word of para.split(/(?<= )/)) {
        if (f.width((line + word).trimEnd(), size) <= width) { line += word; continue; }
        if (line) { out.push(line.trimEnd()); line = ''; }
        while (f.width(word.trimEnd(), size) > width && word.length > 1) { let cut = 1; const ch = [...word]; while (cut < ch.length && f.width(ch.slice(0, cut + 1).join(''), size) <= width) cut++; if (cut >= ch.length) break; out.push(ch.slice(0, cut).join('')); word = ch.slice(cut).join(''); }
        line = word;
      }
      out.push(line.trimEnd());
    }
    return out;
  }
  /** strict: refuse to produce a file with characters silently missing. */
  bytes({ strict = true } = {}) {
    if (strict && this.missing.size) throw new MissingGlyphs(this.missing);
    const objs = [], add = (b) => objs.push(b), stream = (dict, data) => { const z = this.deflate && !dict.includes('/Filter') ? this.deflate(data) : null, d = z ?? data; return concat([enc.encode(`<< ${dict}${z ? ' /Filter /FlateDecode' : ''} /Length ${d.length} >>\nstream\n`), d, enc.encode('\nendstream')]); };
    add('<< /Type /Catalog /Pages 2 0 R /Lang (en) >>'); objs.push(null); const fontIds = {};
    for (const [k, f] of Object.entries(this.f)) {
      const name = `/${k === 'b' ? 'QMSBLD' : 'QMSREG'}+Inter`, sc = (v) => Math.round((v * 1000) / f.upm), used = [...f.used].sort((a, b) => a[0] - b[0]);
      const file = f.subset(), ff = add(stream(`/Length1 ${file.length}`, file)), v = f.v, hd = f.t.head[0];
      const desc = add(`<< /Type /FontDescriptor /FontName ${name} /Flags 32 /FontBBox [${[36, 38, 40, 42].map((o) => sc(v.getInt16(hd + o))).join(' ')}] /ItalicAngle 0 /Ascent ${sc(f.asc)} /Descent ${sc(f.desc)} /CapHeight 727 /StemV ${k === 'b' ? 120 : 80} /FontFile2 ${ff} 0 R >>`);
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont ${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /W [${used.map(([g]) => `${g} [${sc(f.adv(g))}]`).join(' ')}] >>`);
      const rows = used.filter(([g]) => g).map(([g, u]) => { const s = String.fromCodePoint(u); return `<${hex4(g)}> <${[...Array(s.length).keys()].map((i) => hex4(s.charCodeAt(i))).join('')}>`; }), chunks = []; while (rows.length) { const c = rows.splice(0, 100); chunks.push(`${c.length} beginbfchar\n${c.join('\n')}\nendbfchar`); }
      const tu = add(stream('', enc.encode(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n${chunks.join('\n')}\nendcmap end end`)));
      fontIds[k] = add(`<< /Type /Font /Subtype /Type0 /BaseFont ${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`);
    }
    const im = this.images.map((i) => add(stream(`/Type /XObject /Subtype /Image /Width ${i.w} /Height ${i.h} /ColorSpace /${i.n === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`, i.bytes)));
    const kids = this.pages.map((ops) => { const c = add(stream('', enc.encode(ops.join('\n')))); return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(this.w)} ${n2(this.h)}] /Contents ${c} 0 R /Resources << /Font << ${Object.entries(fontIds).map(([k, i]) => `/${k} ${i} 0 R`).join(' ')} >>${im.length ? ` /XObject << ${im.map((id, i) => `/I${i} ${id} 0 R`).join(' ')} >>` : ''} >> >>`); });
    objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;
    const info = add(`<< /Title ${uni(this.info.title)} /Author ${uni(this.info.author)} /Producer (MedQMS) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
    const parts = [enc.encode('%PDF-1.7\n%'), Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3, 10)], offs = []; let at = 15;
    objs.forEach((o, i) => { offs.push(at); const b = concat([enc.encode(`${i + 1} 0 obj\n`), typeof o === 'string' ? enc.encode(o) : o, enc.encode('\nendobj\n')]); parts.push(b); at += b.length; });
    parts.push(enc.encode(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${at}\n%%EOF\n`)); return concat(parts);
  }
}
