import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { seed, PASSWORD } from '../server/demo.js'; import { today, addDays } from '../server/util.js'; import { routes } from '../server/api.js'; import { makePrinter } from '../server/print.js';
import { fefo, reorder, reorderPoint, stockOf } from '../modules/stores/logic.js';
const e = seed(join(mkdtempSync(join(tmpdir(), 'sto-')), 't.db')), U = Object.fromEntries(e.auth.list().map((u) => [u.username, u])), A = U.author, B = U.approver, T = today(), c = e.makeCtx(A);
const go = (r, a, u = B, comment = 'reason') => e.transition(u, r.id, a, { password: PASSWORD, comment }), last = (t) => e.all(t).at(-1), item = (code) => e.all('item').find((i) => i.data.code === code), area = (n) => e.all('storage_area').find((a) => a.title === n), qty = (l) => e.get(l.id).data.qty;
const refuses = (fn, re) => assert.throws(fn, (x) => { const m = [x.message, ...(x.problems ?? [])].join(' | '); assert.match(m, re); return true; });
const call = (path, user = B) => { for (const r of routes) { const m = r.method === 'GET' && r.re.exec(path); if (m) return r.fn({ e, user, params: m.groups ?? {}, query: {} }); } };
const receive = (i, n, x = {}, line = {}) => { const po = go(e.create(A, 'purchase_order', { supplier: e.all('supplier').find((s) => s.title === 'BondTech Supplies').id, due: T, lines: [{ item: i.id, qty: n, price: 5, spec: 's' }], requirements: 'r', c_change: 'Yes' }), 'issue'); return e.create(A, 'grn', { po: po.id, date: T, delivery_note: 'd', condition: 'Good', certificate: 'Yes', ...x, lines: [{ item: i.id, qty: n, supplier_lot: 'x', location: 'l', ...line }] }); };
const glue = item('CNS-040'), wipes = item('CNS-050'), cold = area('Cold cabinet'), main = area('Main store');

test('reorder level: safety covers the worst day over the longest delivery', () => {
  assert.deepEqual(reorderPoint({ use: 20, days: 14, worst: 25, daysWorst: 21, cost: 40, price: 9, keep: 20 }), { safety: 245, level: 525, order: 471 }); assert.match(reorderPoint({ use: 20, days: 5, worst: 10, daysWorst: 5 }).problem, /under the normal/);
});
test('a reading outside the limits blocks the lots it touches until each is decided', () => {
  const x = last('excursion'), lots = x.data.lots.map((l) => e.get(l.lot)); assert.equal(lots.length, 2); assert.ok(lots.every((l) => l.status === 'hold')); assert.equal(e.get(x.data.log).data.within, 'No'); assert.equal(x.data.from, addDays(T, -1));
  refuses(() => go(x, 'void', A), /decide for each/); e.update(A, x.id, { cause: 'Seal', prevent: 'Weekly check' }); refuses(() => go(x, 'submit', A), /no decision/);
  e.update(A, x.id, { lots: [{ lot: lots[1].id, limit: 'made up', verdict: 'Affected', reason: 'Above 8 °C for hours' }] }); const kept = e.get(x.id).data.lots; assert.equal(kept.length, 2, 'lots cannot be removed'); assert.notEqual(kept[1].limit, 'made up');
  e.update(A, x.id, { lots: [{ ...kept[0], verdict: 'Not affected', reason: 'Maker allows 24 h' }, kept[1]] }); go(x, 'submit', A); go(x, 'approve'); assert.deepEqual(lots.map((l) => e.get(l.id).status), ['released', 'hold']); assert.equal(e.pointing(x.id, 'nc', 'source')[0].data.lot, lots[1].id);
});
test('a log needs its humidity where the area has a limit, and cannot judge itself', () => {
  const l = e.create(A, 'storage_log', { area: main.id, date: T, temperature: 22 }); refuses(() => go(l, 'complete', A), /enter the humidity/); refuses(() => e.update(A, l.id, { within: 'No' }), /cannot be changed/); e.update(A, l.id, { humidity: 80 }); assert.equal(e.get(l.id).data.within, 'No'); refuses(() => go(l, 'complete', A), /what was done/); e.update(A, l.id, { humidity: 70, t_low: 23 }); refuses(() => go(l, 'complete', A), /between the lowest and the highest/); e.update(A, l.id, { t_low: 21 }); assert.equal(go(l, 'complete', A).data.within, 'Yes');
});
test('receipt: expiry, shelf life and area are checked; damage or a missing certificate puts lots on hold', () => {
  refuses(() => go(receive(glue, 5), 'post', A), /enter the expiry date/); refuses(() => go(receive(glue, 5, {}, { expiry: addDays(T, 100) }), 'post', A), /less than the 180 days/); refuses(() => go(receive(glue, 5, {}, { expiry: addDays(T, 300), area: main.id }), 'post', A), /may reach 30 °C.*released stock only/);
  const g = receive(wipes, 5, { condition: 'Damaged', certificate: 'No' }); refuses(() => go(g, 'post', A), /what damage/); e.update(A, g.id, { damage: 'Wet carton' }); go(g, 'post', A); const l = e.pointing(g.id, 'lot', 'source')[0]; assert.equal(l.status, 'hold'); assert.equal(e.pointing(l.id, 'nc', 'lot').length, 2);
});
test('a transfer refuses an area that does not suit the item or the status', () => {
  const g = go(receive(wipes, 5), 'post', A), l = e.pointing(g.id, 'lot', 'source')[0], to = (a, ...lots) => e.create(A, 'stock_transfer', { reason: 'r', date: T, lines: lots.map((x) => ({ lot: x.id, area: a.id, location: 'S' })) });
  refuses(() => go(to(main, l), 'post', A), /released stock only/); refuses(() => go(to(area('Goods receipt'), l, l), 'post', A), /listed twice/); go(to(area('Goods receipt'), l), 'post', A); assert.equal(e.get(l.id).data.area, area('Goods receipt').id);
  const i = e.pointing(l.id, 'inspection', 'lot')[0]; e.update(U.inspector, i.id, { date: T, sample: 5, defects: 0, tests: [{ characteristic: 'Seal', spec: 'Whole', method: 'Visual', measured: 'Whole', result: 'Pass' }] }); go(i, 'accept', U.inspector); refuses(() => go(to(cold, l), 'post', A), /may go down to 2 °C/); assert.ok(call('/api/stores').wrong.some((x) => x.lot === l.id && /put it away/.test(x.why)));
});
test('first expired goes first, and expired stock is never offered', () => {
  const l = c.pointing(glue.id, 'lot', 'item').filter((x) => x.status === 'released'); const g = go(receive(glue, 3, {}, { expiry: addDays(T, 200) }), 'post', A), n = e.pointing(g.id, 'lot', 'source')[0]; c.setStatus(n.id, 'released'); assert.equal(fefo(c, glue.id, T)[0].id, n.id); c.patch(n.id, { expiry: addDays(T, -1) }, 'test'); assert.ok(!fefo(c, glue.id, T).some((x) => x.id === n.id)); assert.equal(stockOf(c, glue.id, T).expired, 3); assert.equal(fefo(c, glue.id, T)[0].id, l[0].id);
});
test('a count is blind, needs a reason for each difference, and books against the time of counting', () => {
  const [a, b] = e.all('lot', 'released').filter((l) => l.data.qty > 5), s = e.create(A, 'count_sheet', { kind: 'Cycle count', date: T, lines: [{ lot: a.id, counted: a.data.qty }, { lot: b.id }] }); assert.equal(e.get(s.id).data.lines[0].book, undefined); refuses(() => go(s, 'submit', A), /is not counted/);
  const was = b.data.qty; e.update(A, s.id, { lines: [{ lot: a.id, counted: a.data.qty }, { lot: b.id, counted: was - 2 }] }); go(s, 'submit', A); assert.equal(e.get(s.id).data.lines[1].diff, -2); refuses(() => go(s, 'approve'), /differs by -2/); go(s, 'return'); e.update(A, s.id, { lines: [{ lot: a.id, counted: a.data.qty }, { lot: b.id, counted: was - 2, reason: 'Used for a trial' }] }); go(s, 'submit', A); c.move(b.id, -1, 'scrap', s.id); go(s, 'approve'); assert.equal(qty(b), was - 3); assert.equal(qty(a), a.data.qty);
  const f = e.create(A, 'count_sheet', { kind: 'Full count of an area', area: cold.id, date: T, lines: [{ lot: a.id, counted: 1 }] }); refuses(() => go(f, 'submit', A), /lies in this area and is not on the sheet/); e.runTool(A, f.id, 'due'); assert.ok(e.get(f.id).data.lines.length > 1);
});
test('dispatch: suggested lots stay in the order, and a serial number ships once', () => {
  const so = e.all('sales_order').find((s) => s.status === 'accepted'), lot = c.pointing(item('FS-100').id, 'lot', 'item').filter((l) => l.status === 'released' && l.data.qty > 1).at(-1), used = e.all('unit')[0].data.serial, ship = { date: T, consignee: 'c', carrier: 'c', packaging: 'Pass', transport: 't' };
  if (!so) return; const x = e.create(A, 'dispatch', { order: so.id, ...ship, lines: [{ lot: lot.id, qty: 1, serials: used }] }); refuses(() => go(x, 'post', A), /was already shipped/); e.runTool(A, x.id, 'pick'); const l = e.get(x.id).data.lines; assert.ok(l.length && l.every((y) => e.get(y.lot).status === 'released' && y.qty <= e.get(y.lot).data.qty));
});
test('reorder advice counts what is on the way and what is promised', () => {
  const x = reorder(c, T).find((r) => r.item === wipes.id); assert.equal(x.free, x.released + x.quarantine + x.onOrder - x.wanted); assert.ok(!reorder(c, T).some((r) => r.item === item('FS-100').id));
});
test('department home, stock card and lot file respect the role', () => {
  const b = call('/api/stores'), lot = e.all('lot')[0]; assert.equal(b.loop.length, 5); assert.ok(b.wrong.every((x) => x.to), 'every misplaced lot has an area that suits it'); assert.ok(b.areas.find((a) => a.title === 'Finished goods store').late); const v = call(`/api/record/${item('CMP-110').id}`).stores; assert.equal(v.ledger[0].balance, v.stock.released + v.stock.quarantine + v.stock.blocked);
  const pr = makePrinter(e); for (const n of ['stores_stock', 'stores_levels', `item_${wipes.id}`, `lot_${lot.id}`]) for (const format of ['pdf', 'xlsx', 'csv']) assert.ok(pr.report(B, n, { format }).data.length > 100); assert.ok(pr.report(B, `lot_${lot.id}`, { format: 'zip' }).data.length > 5000); refuses(() => pr.report(B, `item_${lot.id}`, {}), /Unknown report/); refuses(() => pr.report(B, `item_${wipes.id}`, { format: 'zip' }), /Unknown file format/);
});
