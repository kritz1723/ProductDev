import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'; import { deflateRawSync, deflateSync } from 'node:zlib'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
import { calculate, shiftFormula, resize, parseDelimited, colName, toBlocks, checkBlocks, display } from '../shared/sheet.js'; import { zip, xlsx, crc32, csv } from '../shared/zip.js'; import { Pdf, MissingGlyphs } from '../shared/pdf.js'; import { formatDate, formatNumber } from '../shared/export.js';
const one = (f, rows = [['1', '2', '3'], ['x', '', '10%']]) => calculate([...rows, [f, '', '']])[rows.length][0];
test('formulas follow spreadsheet rules', () => {
  for (const [f, v] of [['=1+2*3', 7], ['=(1+2)*3', 9], ['=2^3^2', 64], ['=-2^2', 4], ['=SUM(A1:C1)', 6], ['=SUM(A1:C2)', 6.1], ['=AVERAGE(A1:C1)', 2], ['=A1/0', '#DIV/0!'], ['=A2+1', '#VALUE!'], ['=SUM(A1:A2)', 1], ['=NOPE(1)', '#NAME?'], ['=A1+', '#ERROR!'], ['=Z99', '#REF!'], ['=IF(A1>2,"big","small")', 'small'], ['=IF(A1=1,A1,A1/0)', 1], ['=IFERROR(A1/0,"n/a")', 'n/a'], ['=COUNTIF(A1:C1,">=2")', 2], ['=SUMIF(A1:C1,">1")', 5], ['="a"&B1', 'a2'], ['=ROUND(2.345,2)', 2.35], ['=ROUND(-1.5,0)', -2], ['=10%*50', 5], ['=COUNTA(A1:C2)', 5], ['=A1<>B1', true], ['=MEDIAN(A1:C1)', 2], ['=STDEV(A1:C1)', 1], ['=$A$1+1', 2], ['=B2', '']]) assert.deepEqual(one(f), v, f);
  assert.deepEqual(calculate([['=B1', '=A1']]), [['#CYCLE!', '#CYCLE!']]); const long = Array.from({ length: 500 }, (_, i) => [i ? `=A${i}+1` : '1']); assert.equal(calculate(long)[499][0], 500);
});
test('formulas move correctly', () => {
  assert.equal(shiftFormula('=A1+$B$2+"A1"&SUM(A1:B$3)', 1, 1), '=B2+$B$2+"A1"&SUM(B2:C$3)'); assert.equal(shiftFormula('=A1', -1, 0), '=#REF!');
  const s = { cols: [{}, {}], cells: [['1', ''], ['2', ''], ['=SUM(A1:A2)', '=A1']] }; assert.equal(resize(s, 'row', 1, 1).cells[3][0], '=SUM(A1:A3)'); assert.equal(resize(s, 'row', 1, -1).cells[1][0], '=SUM(A1:A1)'); assert.equal(resize(s, 'row', 0, -1).cells[1][1], '=#REF!'); assert.equal(resize(s, 'col', 0, 1).cells[2][1], '=SUM(B1:B2)');
  assert.equal(calculate(resize(s, 'row', 1, 1).cells)[3][0], 3);
});
test('pasted text, text blocks and limits', () => {
  assert.deepEqual(parseDelimited('a\t"b\nc"\r\nd\t'), [['a', 'b\nc'], ['d', '']]); assert.equal(colName(27), 'AB'); assert.deepEqual(toBlocks('# T\nx\n- y'), [{ t: 'h', l: 1, x: 'T' }, { t: 'p', x: 'x\n- y' }]);
  assert.ok(checkBlocks([{ t: 'sheet', cols: [{}], cells: [['a', 'b']] }]).problems.length); assert.ok(checkBlocks([{ t: 'script' }]).problems.length); assert.equal(display(0.256, '%'), '25.6%'); assert.equal(formatDate('2026-12-03', 'dd MMM yyyy'), '03 Dec 2026'); assert.equal(formatNumber(1234567.5, { numberFormat: '12,34,567.89' }), '12,34,567.5');
});
test('ZIP checksum, spreadsheet escaping and CSV safety', () => { assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926); assert.match(csv([['=cmd()', -5, 'a"b']]), /"'=cmd\(\)","-5","a""b"/); const z = Buffer.from(xlsx([{ name: 'A/B', rows: [['<x>', { f: 'SUM(A1)', v: 1 }]] }])); assert.ok(z.includes('&lt;x&gt;') && z.includes('<f>SUM(A1)</f>') && z.includes('name="A B"')); assert.ok(zip([{ name: 'a', data: 'x'.repeat(999) }], { deflate: deflateRawSync }).length < 300); });
test('PDF has the right pages and refuses characters it cannot show', () => {
  const dir = new URL('../server/fonts/', import.meta.url), f = { regular: readFileSync(new URL('Inter-Regular.ttf', dir)), bold: readFileSync(new URL('Inter-SemiBold.ttf', dir)), deflate: deflateSync };
  const p = new Pdf(f); p.text(40, 60, '₹ ≤ ± µ → é Ω ₂'); p.page(); p.text(40, 60, 'two', { bold: true }); const b = Buffer.from(p.bytes()); assert.match(b.subarray(0, 8).toString(), /%PDF-1.7/); assert.ok(b.includes('/Count 2')); assert.ok(b.length < 80000, String(b.length));
  const q = new Pdf(f); q.text(1, 1, 'हिन्दी'); assert.throws(() => q.bytes(), MissingGlyphs); assert.ok(q.wrap('x'.repeat(400), 100).every((l) => q.width(l) <= 100));
});
