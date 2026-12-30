// Stores: what is on hand and usable, what to order, pick, count and put away, and whether an area suits a lot. Runs on the server and in the browser demo.
import { addDays, months, round, sum } from '../../shared/calc.js';
import { instrumentProblem, lite, lineSum, onOrder, past, shipped, standing, yes } from '../../shared/checks.js';

export const AREAS = ['Goods receipt and quarantine', 'Released stock', 'Finished goods', 'Blocked stock'];
export const VERDICTS = ['Not affected', 'Inspect again', 'Affected'];
const MADE = ['Sub-assembly', 'Finished device'], LOW_LIFE = 90;
const ids = (l) => l.map((x) => x.id), live = (l) => l.filter((r) => r.status !== 'void'), days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), one = (n) => Math.round(n * 10) / 10;
export const serials = (s) => (s ?? '').split(/[\s,;]+/).filter(Boolean);

/* ---------- quantities ---------- */
export const usable = (lot, on) => lot.status === 'released' && lot.data.qty > 0 && !past(lot.data.expiry, on);
/** Usable lots of an item: the one that expires first goes first, then the oldest. */
export const fefo = (c, item, on) => c.pointing(item, 'lot', 'item').filter((l) => usable(l, on)).sort((a, b) => (a.data.expiry ?? '9999').localeCompare(b.data.expiry ?? '9999') || a.id - b.id);
export function stockOf(c, item, on) {
  const l = c.pointing(item, 'lot', 'item').filter((x) => x.data.qty > 0), of = (f) => sum(l.filter(f), (x) => x.data.qty), free = l.filter((x) => usable(x, on));
  return { released: sum(free, (x) => x.data.qty), quarantine: of((x) => x.status === 'quarantine'), blocked: of((x) => ['hold', 'rejected'].includes(x.status)), expired: of((x) => x.status === 'released' && past(x.data.expiry, on)), onOrder: onOrder(c, item), next: free.map((x) => x.data.expiry).filter(Boolean).sort()[0], lots: l.length };
}
/** Takes what is wanted from the lots in order. free: what is left of each lot, shared between several orders. */
function take(c, item, want, on, free = {}) { const out = []; for (const l of fefo(c, item, on)) { if (want <= 0) break; const qty = Math.min(want, (free[l.id] ??= l.data.qty)); if (qty > 0) { out.push({ lot: l.id, qty }); free[l.id] = round(free[l.id] - qty); want = round(want - qty); } } return { lines: out, short: Math.max(0, want) }; }
/** Lots for everything a work order still needs. */
export function pickForWork(c, wo, on, free) {
  const have = c.issued(wo.id), out = { lines: [], short: [] };
  for (const x of c.get(wo.data.bom).data.components) { const t = take(c, x.item, round(x.qty * wo.data.qty - (have.find((n) => n.item === x.item)?.qty ?? 0)), on, free); out.lines.push(...t.lines); if (t.short) out.short.push({ item: x.item, qty: t.short }); }
  return out;
}
/** Lots for everything a sales order still waits for. */
export function pickForSale(c, so, on, free) {
  const out = { lines: [], short: [] };
  for (const item of new Set(so.data.lines.map((l) => l.item))) { const t = take(c, item, round(sum(so.data.lines.filter((l) => l.item === item), (l) => l.qty) - shipped(c, so.id, item)), on, free); out.lines.push(...t.lines); if (t.short) out.short.push({ item, qty: t.short }); }
  return out;
}
/** What open work orders still take from the store, by item. */
export function reserved(c) { const out = {}; for (const w of c.all('work_order')) if (['released', 'in_progress'].includes(w.status)) { const have = c.issued(w.id); for (const x of c.get(w.data.bom).data.components) out[x.item] = round((out[x.item] ?? 0) + Math.max(0, x.qty * w.data.qty - (have.find((n) => n.item === x.item)?.qty ?? 0))); } return out; }
/** Bought items at or under their reorder level, after what is promised to work orders and what is on the way. */
export function reorder(c, on) {
  const promised = reserved(c);
  return c.all('item', 'active').filter((i) => !MADE.includes(i.data.kind) && i.data.min_stock > 0).map((i) => { const s = stockOf(c, i.id, on), wanted = promised[i.id] ?? 0, free = round(s.released + s.quarantine + s.onOrder - wanted); return { item: i.id, ...s, wanted, free, level: i.data.min_stock, suggest: free > i.data.min_stock ? 0 : Math.max(i.data.order_qty ?? i.data.min_stock, round(i.data.min_stock - free)) }; });
}
/** Every movement of an item with the balance after it, oldest first. */
export function ledger(c, item) {
  let balance = 0; return c.pointing(item, 'lot', 'item').flatMap((l) => c.moves(l.id).map((m) => ({ ...m, lot: l.id }))).sort((a, b) => a.at.localeCompare(b.at) || (a.id ?? 0) - (b.id ?? 0)).map((m) => ({ at: m.at, kind: m.kind, qty: m.qty, lot: m.lot, ref: m.ref_id, balance: (balance = round(balance + m.qty)) }));
}

/* ---------- areas and conditions ---------- */
export const limitsOf = (d) => [d.t_min !== undefined || d.t_max !== undefined ? `${d.t_min ?? 'any'} to ${d.t_max ?? 'any'} °C` : '', d.h_min !== undefined || d.h_max !== undefined ? `${d.h_min ?? 0} to ${d.h_max ?? 100} %RH` : ''].filter(Boolean).join(', ');
/** Why a lot may not lie in an area. */
export function areaProblem(area, item, status) {
  const a = area.data, i = item.data, out = [];
  if (i.t_min !== undefined && a.t_min < i.t_min) out.push(`${area.title} may go down to ${a.t_min} °C, ${item.title} needs ${i.t_min} °C or more`);
  if (i.t_max !== undefined && a.t_max > i.t_max) out.push(`${area.title} may reach ${a.t_max} °C, ${item.title} allows ${i.t_max} °C`);
  if (i.h_max !== undefined && (a.h_max ?? 100) > i.h_max) out.push(`${area.title} may reach ${a.h_max ?? 100} %RH, ${item.title} allows ${i.h_max} %RH`);
  if (['Released stock', 'Finished goods'].includes(a.kind) && status !== 'released') out.push(`${area.title} is for released stock only`);
  if (a.kind === 'Blocked stock' && ['released', 'quarantine'].includes(status)) out.push(`${area.title} is for blocked stock only`);
  return out;
}
/** Released lots that still lie in quarantine, lots that may not lie where they are, and lots without an area. */
export const misplaced = (c, list = c.all('lot')) => { const named = c.all('storage_area', 'active').length > 0; return list.filter((l) => l.data.qty > 0).flatMap((l) => { if (!l.data.area) return named ? [{ lot: l.id, why: 'No storage area named' }] : []; const a = c.get(l.data.area), why = l.status === 'released' && a.data.kind === AREAS[0] ? 'Released: put it away' : areaProblem(a, c.get(l.data.item), l.status)[0]; return why ? [{ lot: l.id, area: a.id, why, urgent: l.status !== 'released' }] : []; }); };
const kindFor = (c, lot) => (lot.status === 'quarantine' ? AREAS[0] : lot.status !== 'released' ? AREAS[3] : MADE.includes(c.get(lot.data.item).data.kind) ? AREAS[2] : AREAS[1]);
/** The area a lot belongs in: the right kind, with limits that suit the item. */
export const placeFor = (c, lot) => c.all('storage_area', 'active').find((a) => a.data.kind === kindFor(c, lot) && !areaProblem(a, c.get(lot.data.item), lot.status).length);
const seen = (d) => ({ low: Math.min(...[d.temperature, d.t_low].filter(Number.isFinite)), high: Math.max(...[d.temperature, d.t_high].filter(Number.isFinite)), rh: d.humidity });
const outside = (x, l) => x.low < l.t_min || x.high > l.t_max || x.rh < l.h_min || x.rh > l.h_max;
export function judgeLog(d, area) { delete d.within; delete d.limits; if (!area) return; d.limits = limitsOf(area.data); if (Number.isFinite(d.temperature)) d.within = outside(seen(d), area.data) ? 'No' : 'Yes'; }
/** Condition logs of an area, oldest first. */
export const logsOf = (c, area) => c.pointing(area, 'storage_log', 'area').filter((x) => x.status === 'completed').sort((a, b) => a.data.date.localeCompare(b.data.date) || a.id - b.id);
/** What a log outside the limits touches. An item with its own limits is judged by those, any other by the limits of the area. */
export function touched(c, log) {
  const x = seen(log.data), area = c.get(log.data.area), own = (d) => ['t_min', 't_max', 'h_max'].some((k) => d[k] !== undefined), text = [Number.isFinite(x.low) && (x.low === x.high ? `${x.low} °C` : `${x.low} to ${x.high} °C`), x.rh !== undefined && `${x.rh} %RH`].filter(Boolean).join(', ');
  const lots = c.pointing(area.id, 'lot', 'area').filter((l) => l.data.qty > 0 && l.status !== 'rejected').filter((l) => { const d = c.get(l.data.item).data; return outside(x, own(d) ? d : area.data); }).map((l) => { const d = c.get(l.data.item).data; return { lot: l.id, limit: own(d) ? limitsOf(d) : `Area: ${limitsOf(area.data)}` }; });
  return { found: text, from: logsOf(c, area.id).filter((l) => l.id !== log.id && l.data.date <= log.data.date && yes(l.data.within)).at(-1)?.data.date, lots };
}
/** When the next log of an area is due. */
export const nextLog = (c, area) => { const last = logsOf(c, area.id).at(-1); return last ? addDays(last.data.date, area.data.every) : area.created_at.slice(0, 10); };

/* ---------- counting ---------- */
/** How often a lot is counted: the more an item matters to safety, the more often. */
export const COUNT_DAYS = { Critical: 90, Major: 180, Minor: 365 };
const countsOf = (c, lot) => [...c.pointing(lot, 'count_sheet').filter((s) => s.data.lines.some((l) => l.lot === lot && l.counted !== undefined)), ...c.pointing(lot, 'stock_adjust', 'lot')].filter((s) => s.status === 'approved').map((s) => s.data.date).sort();
export const countDue = (c, lot) => addDays(countsOf(c, lot.id).at(-1) ?? lot.created_at.slice(0, 10), COUNT_DAYS[c.get(lot.data.item).data.criticality]);
/** Differences of a sheet, once the book quantity is known. */
export function judgeCount(d) { for (const l of d.lines ?? []) if (l.counted !== undefined && l.book !== undefined) l.diff = round(l.counted - l.book); else delete l.diff; }
export function accuracy(sheets) { const l = sheets.flatMap((s) => s.data.lines).filter((x) => x.diff !== undefined); return { lots: l.length, right: l.filter((x) => !x.diff).length, rate: l.length ? one((l.filter((x) => !x.diff).length / l.length) * 100) : undefined }; }

/** Reorder level, safety stock and order quantity from use and delivery time. */
export function reorderPoint({ use, days: lead, worst, daysWorst, cost, price, keep }) {
  if (![use, lead, worst, daysWorst].every((x) => Number.isFinite(x) && x >= 0)) return { problem: 'Enter use and delivery time.' }; if (worst < use || daysWorst < lead) return { problem: 'The highest value cannot be under the normal one.' };
  const safety = Math.ceil(round(worst * daysWorst - use * lead)); return { safety, level: Math.ceil(round(use * lead + safety)), ...(cost > 0 && price > 0 && keep > 0 && use > 0 && { order: Math.round(Math.sqrt((2 * use * 250 * cost) / (price * keep / 100))) }) };
}

/* ---------- one record ---------- */
export const VIEWS = ['item', 'lot', 'count_sheet', 'stock_adjust', 'grn', 'stock_transfer', 'material_issue', 'dispatch', 'storage_area', 'storage_log', 'excursion'];
export function storesView(c, t, r, guards) {
  const v = standing(c, t, r, guards), d = r.data, on = c.today; v.today = on;
  if (r.type === 'item') {
    const lots = c.pointing(r.id, 'lot', 'item').filter((l) => l.data.qty > 0), log = ledger(c, r.id), out = -sum(log.filter((m) => ['issue', 'return to stock', 'dispatch', 'service'].includes(m.kind) && m.at.slice(0, 10) >= addDays(on, -90)), (m) => m.qty), stock = stockOf(c, r.id, on);
    Object.assign(v, { stock, wanted: reserved(c)[r.id] ?? 0, month: one(out / 3), lasts: out > 0 ? Math.round((stock.released / out) * 90) : undefined, order: reorder(c, on).find((x) => x.item === r.id && x.suggest)?.suggest, lots: lots.sort((a, b) => (a.data.expiry ?? '9999').localeCompare(b.data.expiry ?? '9999') || a.id - b.id).map((l) => ({ lot: l.id, qty: l.data.qty, expiry: l.data.expiry, area: l.data.area, place: l.data.location, expired: past(l.data.expiry, on) })), ledger: log.reverse().slice(0, 300) });
  }
  if (r.type === 'lot') { const a = d.area && c.get(d.area); Object.assign(v, { usable: usable(r, on), why: r.status !== 'released' ? null : past(d.expiry, on) ? 'It has expired' : !d.qty ? 'Nothing is left' : null, left: d.expiry && days(on, d.expiry), place: a ? areaProblem(a, c.get(d.item), r.status) : [], holds: ids([...c.pointing(r.id, 'nc', 'lot').filter((n) => ['draft', 'evaluation', 'disposed'].includes(n.status)), ...c.pointing(r.id, 'excursion').filter((x) => ['draft', 'review'].includes(x.status)), ...c.pointing(r.id, 'recall', 'lots').filter((x) => x.status === 'active')]), count: d.qty > 0 ? countDue(c, r) : undefined }); }
  if (r.type === 'grn') { const po = c.get(d.po); v.lines = [...new Set(po.data.lines.map((l) => l.item))].map((i) => { const o = sum(po.data.lines.filter((l) => l.item === i), (l) => l.qty), before = sum(c.pointing(po.id, 'grn', 'po').filter((g) => g.status === 'posted' && g.id < r.id).flatMap((g) => g.data.lines).filter((l) => l.item === i), (l) => l.qty), now = sum(d.lines.filter((l) => l.item === i), (l) => l.qty); return { item: i, ordered: o, before, now, left: round(Math.max(0, o - before - now)) }; }); v.lots = ids(c.pointing(r.id, 'lot', 'source')); v.checks = ids(c.pointing(r.id, 'inspection', 'source')); v.daysLate = days(po.data.due, d.date); }
  if (['material_issue', 'dispatch'].includes(r.type) && !v.closed && d.direction !== 'Return to stock') v.earlier = d.lines.flatMap((l) => { const lot = c.get(l.lot), first = fefo(c, lot.data.item, on)[0]; return first && !d.lines.some((x) => x.lot === first.id) && (first.data.expiry ?? '9999') < (lot.data.expiry ?? '9999') ? [{ lot: l.lot, first: first.id, expiry: first.data.expiry }] : []; });
  if (r.type === 'dispatch') v.units = c.pointing(r.id, 'unit', 'dispatch').length;
  if (r.type === 'storage_area') { const logs = logsOf(c, r.id).slice(-40), here = c.pointing(r.id, 'lot', 'area').filter((l) => l.data.qty > 0), wrong = misplaced(c, here); Object.assign(v, { limits: limitsOf(d), due_log: r.status === 'active' ? nextLog(c, r) : undefined, logs: logs.map((l) => ({ id: l.id, date: l.data.date, ...seen(l.data), within: l.data.within })), lots: here.map((l) => ({ lot: l.id, qty: l.data.qty, place: l.data.location, why: wrong.find((m) => m.lot === l.id)?.why })), excursions: ids(live(c.pointing(r.id, 'excursion', 'area'))) }); }
  if (r.type === 'storage_log') { v.excursions = ids(live(c.pointing(r.id, 'excursion', 'log'))); v.touches = d.within === 'No' && !v.closed ? touched(c, r).lots.map((l) => l.lot) : []; v.problem = d.equipment ? instrumentProblem(c, d.equipment, d.date) ?? null : null; }
  if (r.type === 'excursion') { v.waiting = (d.lots ?? []).filter((x) => !x.verdict).length; v.ncs = ids(live(c.pointing(r.id, 'nc', 'source'))); }
  if (r.type === 'count_sheet') Object.assign(v, accuracy([r]), { open: d.lines ? d.lines.filter((l) => l.counted === undefined).length : 0, off: (d.lines ?? []).filter((l) => l.diff).map((l) => ({ lot: l.lot, diff: l.diff, reason: l.reason })) });
  if (r.type === 'stock_adjust') v.diff = d.book === undefined ? undefined : round(d.counted - d.book);
  return v;
}
/** Ids a view mentions, so that the reader gets their names. */
export const storesIds = (v) => [...['holds', 'checks', 'excursions', 'ncs', 'touches'].flatMap((k) => v[k] ?? []), ...(v.lines ?? []).map((x) => x.item), ...['lots', 'off', 'earlier', 'ledger'].flatMap((k) => (Array.isArray(v[k]) ? v[k] : [])).flatMap((x) => (typeof x === 'number' ? [x] : [x.lot, x.area, x.first, x.ref])), ...(v.logs ?? []).map((x) => x.id)].filter(Boolean);
/** Everything about one lot: where it came from, what was checked and decided, where it went. */
export function lotRecords(c, id) {
  const lot = c.get(id), src = lot.data.source && c.get(lot.data.source), out = [id, src?.id, src?.data.po, src?.data.bom], add = (l) => out.push(...ids(live(l)));
  for (const t of ['inspection', 'nc', 'rework', 'retained_sample', 'certificate', 'excursion', 'stock_adjust', 'count_sheet', 'stock_transfer', 'recall', 'label_control']) add(c.pointing(id, t)); out.push(...c.moves(id).map((m) => m.ref_id)); for (const x of [...new Set(out)]) if (x && c.get(x).type === 'inspection') add(c.pointing(x, 'retest', 'result'));
  return [...new Set(out.filter(Boolean))];
}

/* ---------- department home ---------- */
/** brief(r): the record as the reader may see it. */
export function storesBoard(c, { today, brief = lite }) {
  const names = {}, N = (id) => { names[id] ??= brief(c.get(id)); return id; }, all = c.all('lot').filter((l) => l.data.qty > 0), free = {}, pick = (p) => ({ lines: p.lines.map((l) => ({ lot: N(l.lot), qty: l.qty })), short: p.short.map((s) => ({ item: N(s.item), qty: s.qty })) });
  const levels = reorder(c, today), left = (p, i) => round(sum(p.data.lines.filter((l) => l.item === i), (l) => l.qty) - lineSum(c, 'grn', p.id, 'po', 'posted', i)), date = (p) => p.data.confirmed ?? p.data.due;
  const work = c.all('work_order').filter((w) => ['released', 'in_progress'].includes(w.status)).sort((a, b) => a.data.due.localeCompare(b.data.due)).map((w) => ({ ...brief(w), due: w.data.due, late: w.data.due < today, ...pick(pickForWork(c, w, today, free)) })).filter((w) => w.lines.length || w.short.length);
  const sales = c.all('sales_order', 'accepted').sort((a, b) => a.data.due.localeCompare(b.data.due)).map((s) => ({ ...brief(s), due: s.data.due, late: s.data.due < today, consignee: [c.get(s.data.customer).title, c.get(s.data.customer).data.address].join(', '), ...pick(pickForSale(c, s, today, free)) }));
  const lotRow = (l) => ({ lot: N(l.id), item: N(l.data.item), qty: l.data.qty, expiry: l.data.expiry, area: l.data.area && N(l.data.area), place: l.data.location, status: l.status }), age = (l) => (l.data.expiry ? days(today, l.data.expiry) : Infinity);
  const areas = c.all('storage_area', 'active').map((a) => { const last = logsOf(c, a.id).at(-1), due = nextLog(c, a); return { ...brief(a), kind: a.data.kind, limits: limitsOf(a.data), lots: all.filter((l) => l.data.area === a.id).length, last: last && { date: last.data.date, temperature: last.data.temperature, humidity: last.data.humidity, within: last.data.within }, due, late: due < today, equipment: a.data.equipment }; });
  const sheets = c.all('count_sheet').filter((s) => s.status === 'approved'), due = all.map((l) => ({ ...lotRow(l), due: countDue(c, l) })).filter((x) => x.due <= addDays(today, 14)).sort((a, b) => a.due.localeCompare(b.due)), wrong = misplaced(c).map((x) => { const to = placeFor(c, c.get(x.lot)); return { ...x, lot: N(x.lot), area: x.area && N(x.area), kind: kindFor(c, c.get(x.lot)), to: to && N(to.id) }; }), exc = c.all('excursion').filter((x) => ['draft', 'review'].includes(x.status));
  const expected = c.all('purchase_order', 'issued').map((p) => ({ ...brief(p), due: date(p), late: date(p) < today, lines: [...new Set(p.data.lines.map((l) => l.item))].map((i) => ({ item: N(i), qty: left(p, i) })).filter((l) => l.qty > 0) })).sort((a, b) => a.due.localeCompare(b.due)), q = all.filter((l) => l.status === 'quarantine');
  return {
    today, names, loop: [{ label: 'Receive', note: 'Orders on the way', n: expected.length, go: 't-grn' }, { label: 'Check', note: 'Lots in quarantine', n: q.length, go: 't-inspection' }, { label: 'Put away', note: 'Lots in the wrong place', n: wrong.length, go: 't-stock_transfer' }, { label: 'Pick', note: 'Orders waiting for stock', n: work.length + sales.length, go: 't-material_issue' }, { label: 'Count', note: 'Lots due in 14 days', n: due.length, go: 't-count_sheet' }],
    expected, quarantine: q.map((l) => ({ ...lotRow(l), since: days(l.created_at.slice(0, 10), today), stops: c.pointing(l.id, 'inspection', 'lot').filter((i) => i.status === 'draft').map((i) => N(i.id)) })), wrong, work, sales,
    expiring: all.filter((l) => !['rejected'].includes(l.status) && age(l) <= LOW_LIFE).map((l) => ({ ...lotRow(l), left: age(l) })).sort((a, b) => a.left - b.left), blocked: all.filter((l) => ['hold', 'rejected'].includes(l.status)).map(lotRow),
    items: c.all('item', 'active').map((i) => ({ ...brief(i), uom: i.data.uom, level: i.data.min_stock, ...stockOf(c, i.id, today), wanted: levels.find((x) => x.item === i.id)?.wanted ?? 0, suggest: levels.find((x) => x.item === i.id)?.suggest ?? 0 })),
    counts: due, sheets: c.all('count_sheet').filter((s) => ['draft', 'review'].includes(s.status)).map(brief), accuracy: accuracy(sheets.filter((s) => s.data.date >= addDays(today, -365))), months: months(today, 6).map((m) => ({ month: m, ...accuracy(sheets.filter((s) => s.data.date.startsWith(m))) })),
    areas, excursions: exc.map((x) => ({ ...brief(x), due: x.data.due, late: past(x.data.due, today), lots: (x.data.lots ?? []).length, open: (x.data.lots ?? []).filter((l) => !l.verdict).length })),
  };
}

/* ---------- printable tables ---------- */
export function storesReport(kind, c, { today, state, typeName, ref }, id) {
  const one = (x) => { const r = x && ref(x); return r ? `${r.number} ${r.title}` : ''; }, all = c.all('lot').filter((l) => l.data.qty > 0);
  if (kind === 'stock') return { title: 'Stock by lot', note: `${all.length} lots on hand on ${today}.`, rows: [['Item', 'Lot', 'Supplier lot', 'On hand', 'Unit', 'Status', 'Expiry', 'Area', 'Place'], ...all.sort((a, b) => a.data.item - b.data.item || a.id - b.id).map((l) => [one(l.data.item), l.data.lot_no, l.data.supplier_lot ?? '', l.data.qty, c.get(l.data.item).data.uom, past(l.data.expiry, today) ? `${state(l)}, expired` : state(l), l.data.expiry ?? '', l.data.area ? ref(l.data.area).title : '', l.data.location ?? ''])] };
  if (kind === 'levels') { const l = reorder(c, today), low = l.filter((x) => x.suggest); return { title: 'Reorder levels', note: `${low.length} of ${l.length} bought items at or under their level on ${today}. Free = released + in quarantine + on order - promised to work orders.`, rows: [['Item', 'Released', 'Quarantine', 'On order', 'Promised', 'Free', 'Reorder level', 'Order'], ...l.map((x) => [one(x.item), x.released, x.quarantine, x.onOrder, x.wanted, x.free, x.level, x.suggest || ''])] }; }
  if (kind === 'item') { const r = c.get(id), l = ledger(c, id); return { title: `Stock card: ${r.title}`, number: r.number, note: `${l.length} movements up to ${today}. Balance ${l.at(-1)?.balance ?? 0} ${r.data.uom}.`, rows: [['Date', 'Lot', 'Movement', 'Quantity', 'Balance', 'Record'], ...l.map((m) => [m.at.slice(0, 10), c.get(m.lot).data.lot_no, m.kind[0].toUpperCase() + m.kind.slice(1), m.qty, m.balance, one(m.ref)])] }; }
  if (kind === 'lot') { const r = c.get(id); return { title: `Lot file: ${r.data.lot_no}`, number: r.number, note: `${one(r.data.item)}. ${state(r)}, ${r.data.qty ?? 0} on hand on ${today}.`, rows: [['Kind', 'Number', 'Revision', 'Title', 'Date', 'Status'], ...lotRecords(c, id).map((x) => { const q = ref(x), k = c.get(x); return [typeName(q.type), q.number, q.rev, q.title, k.data.date ?? k.created_at.slice(0, 10), state(q)]; })] }; }
}
