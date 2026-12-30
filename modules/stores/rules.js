// Stores: what may be received, moved, issued, shipped and counted, and what follows. The guards also run in the browser demo.
import { addDays, round, sum } from '../../shared/calc.js';
import { authorised, instrumentProblem, lineSum, past, raiseNc, shipped, yes } from '../../shared/checks.js';
import { openInspection, settleLot } from '../qc/rules.js';
import { areaProblem, countDue, judgeCount, judgeLog, pickForSale, pickForWork, serials, touched } from './logic.js';

const areaOf = (d, c) => d.area && c?.get(d.area);
export const derive = { storage_log: (d, c) => judgeLog(d, areaOf(d, c)), count_sheet: judgeCount,
  /** Which lots lay there is a fact. Only the decision and its reason can be written. */
  excursion(d, c, rec) { if (rec?.data.lots) d.lots = rec.data.lots.map((x) => { const y = (d.lots ?? []).find((l) => l.lot === x.lot) ?? {}; return { lot: x.lot, limit: x.limit, ...(y.verdict && { verdict: y.verdict }), ...(y.reason && { reason: y.reason }) }; }); } };

const future = (c, d, fail) => { if (past(c.today, d)) fail('Date is in the future'); };
const twice = (c, lines, fail) => { const seen = new Set(); for (const l of lines) { if (seen.has(l.lot)) fail(`Lot ${c.get(l.lot).data.lot_no} is listed twice`); seen.add(l.lot); } };
export const guards = {
  'item.activate': (c, r, fail) => { if (r.data.t_min > r.data.t_max) fail('The lowest temperature is above the highest'); },
  'storage_area.activate': (c, r, fail) => { if (r.data.t_min >= r.data.t_max || r.data.h_min >= r.data.h_max) fail('The lower limit has to be under the upper limit'); },
  'storage_area.deactivate': (c, r, fail) => { const n = c.pointing(r.id, 'lot', 'area').filter((l) => l.data.qty > 0).length; if (n) fail(`${n} lots still lie there: move them first`); },
  'grn.post': (c, r, fail) => {
    const po = c.get(r.data.po); if (po.status !== 'issued') fail('Purchase order is not open'); future(c, r.data.date, fail);
    for (const it of new Set(r.data.lines.map((l) => l.item))) {
      const o = sum(po.data.lines.filter((l) => l.item === it), (l) => l.qty), g = round(lineSum(c, 'grn', po.id, 'po', 'posted', it) + sum(r.data.lines.filter((l) => l.item === it), (l) => l.qty));
      if (!o) fail(`${c.get(it).title} is not on the order`); else if (g > o) fail(`${c.get(it).title}: ${g} received against ${o} ordered`);
    }
    if (r.data.condition === 'Damaged' && !r.data.damage) fail('Say what damage was seen');
    for (const l of r.data.lines) {
      const it = c.get(l.item), d = it.data; if (past(l.expiry, c.today)) fail(`${it.title} has expired`);
      if (yes(d.expires) && !l.expiry) fail(`${it.title}: enter the expiry date`); else if (d.min_life && l.expiry && l.expiry < addDays(r.data.date, d.min_life)) fail(`${it.title} expires on ${l.expiry}: less than the ${d.min_life} days we ask for`);
      if (l.area) areaProblem(c.get(l.area), it, 'quarantine').forEach(fail);
    }
  },
  'stock_transfer.post': (c, r, fail) => { future(c, r.data.date, fail); twice(c, r.data.lines, fail); for (const l of r.data.lines) { const lot = c.get(l.lot); if (!(lot.data.qty > 0)) fail(`Nothing is left of lot ${lot.data.lot_no}`); if (c.get(l.area).status !== 'active') fail(`${c.get(l.area).title} is not in use`); areaProblem(c.get(l.area), c.get(lot.data.item), lot.status).forEach((x) => fail(`Lot ${lot.data.lot_no}: ${x}`)); } },
  'material_issue.post': (c, r, fail) => {
    const wo = c.get(r.data.work_order), parts = c.get(wo.data.bom).data.components.map((x) => x.item);
    if (!['released', 'in_progress'].includes(wo.status)) fail('Work order is not on the floor');
    const back = r.data.direction !== 'Issue';
    for (const l of r.data.lines) {
      const lot = c.get(l.lot);
      if (!parts.includes(lot.data.item)) fail(`${c.get(lot.data.item).title} is not in the device master record`);
      if (!back) { if (lot.status !== 'released') fail(`Lot ${lot.data.lot_no} is not released`); if (past(lot.data.expiry, c.today)) fail(`Lot ${lot.data.lot_no} has expired`); }
      else { const out = -sum(c.moves(lot.id).filter((m) => m.parent_id === wo.id), (m) => m.qty); if (sum(r.data.lines.filter((x) => x.lot === l.lot), (x) => x.qty) > round(out)) fail(`Only ${round(out)} of lot ${lot.data.lot_no} was issued to this order`); }
    }
  },
  'dispatch.post': (c, r, fail) => {
    const so = c.get(r.data.order), cust = c.get(so.data.customer); if (so.status !== 'accepted') fail('Sales order is not accepted'); if (cust.status !== 'active') fail('Customer is not active'); if (r.data.packaging !== 'Pass') fail('Packaging and label check did not pass');
    const by = {}, used = new Set();
    for (const l of r.data.lines) {
      const lot = c.get(l.lot), it = c.get(lot.data.item); by[it.id] = round((by[it.id] ?? 0) + l.qty);
      if (lot.status !== 'released') fail(`Lot ${lot.data.lot_no} is not released`); if (past(lot.data.expiry, c.today)) fail(`Lot ${lot.data.lot_no} has expired`);
      if (it.data.kind === 'Finished device' && !authorised(c, it.data.device, cust.data.market, c.today)) fail(`${it.title} has no valid market authorisation for ${cust.data.market}`);
      const sn = serials(l.serials); if (sn.length && (sn.length !== l.qty || new Set(sn).size !== sn.length)) fail(`Lot ${lot.data.lot_no}: ${sn.length} serial numbers for ${l.qty} units`);
      for (const s of sn) { if (used.has(`${it.id}/${s}`)) fail(`Serial number ${s} is listed twice`); used.add(`${it.id}/${s}`); }
    }
    for (const u of used.size ? c.all('unit') : []) if (used.has(`${u.data.item}/${u.data.serial}`)) fail(`Serial number ${u.data.serial} was already shipped`);
    for (const [it, q] of Object.entries(by)) { const o = sum(so.data.lines.filter((l) => l.item === +it), (l) => l.qty), s = shipped(c, so.id, +it); if (round(s + q) > o) fail(`${c.get(+it).title}: ${round(s + q)} shipped against ${o} ordered`); }
  },
  'count_sheet.submit': (c, r, fail) => { future(c, r.data.date, fail); twice(c, r.data.lines, fail); for (const l of r.data.lines) if (l.counted === undefined) fail(`Lot ${c.get(l.lot).data.lot_no} is not counted`); if (r.data.kind !== 'Cycle count') { if (!r.data.area) fail('Choose the area'); else for (const l of c.pointing(r.data.area, 'lot', 'area')) if (l.data.qty > 0 && !r.data.lines.some((x) => x.lot === l.id)) fail(`Lot ${l.data.lot_no} lies in this area and is not on the sheet`); } },
  'count_sheet.approve': (c, r, fail) => { for (const l of r.data.lines) if (l.diff && !l.reason) fail(`Lot ${c.get(l.lot).data.lot_no} differs by ${l.diff}: return the sheet, count again and write the reason`); },
  'storage_log.complete': (c, r, fail) => {
    const d = r.data; future(c, d.date, fail); if (d.t_low > d.temperature || d.t_high < d.temperature) fail('The temperature now has to lie between the lowest and the highest');
    if (c.get(d.area).data.h_max !== undefined && d.humidity === undefined) fail('This area has a humidity limit: enter the humidity');
    if (d.equipment) { const p = instrumentProblem(c, d.equipment, d.date); if (p) fail(p); } if (d.within === 'No' && !d.action) fail('Say what was done about the out-of-limit reading');
  },
  'excursion.void': (c, r, fail) => { if (r.data.lots?.length) fail('Lots lay there: decide for each of them instead'); },
  'excursion.submit': (c, r, fail) => { for (const x of r.data.lots ?? []) { const l = c.get(x.lot), n = `Lot ${l.data.lot_no}`; if (!x.verdict) fail(`${n}: no decision`); else if (!x.reason) fail(`${n}: no reason`); else if (x.verdict === 'Inspect again' && !(l.data.qty > 0)) fail(`${n}: nothing is left to inspect. Decide "Affected"`); } },
};

const nowIn = (c, id) => c.get(id).data.qty ?? 0;
export const effects = {
  'grn.post': (c, r) => {
    const bad = [r.data.condition === 'Damaged' && ['Damaged on arrival', `Package damaged: ${r.data.damage}`, 'Packaging'], r.data.certificate === 'No' && ['Certificate missing', 'The certificate did not come with the goods.', 'Documentation']].filter(Boolean);
    r.data.lines.forEach((l, i) => {
      const lot = c.create('lot', { item: l.item, lot_no: `${r.number}-${i + 1}`, supplier_lot: l.supplier_lot, expiry: l.expiry, area: l.area, location: l.location, source: r.id });
      c.move(lot.id, l.qty, 'receipt', r.id); openInspection(c, lot.id, 'Incoming', r.id);
      for (const [title, description, category] of bad) raiseNc(c, { title: `${title}: ${c.get(lot.id).title}`, origin: 'Incoming', category, lot: lot.id, source: r.id, description }); if (bad.length) settleLot(c, lot.id, r.number);
    });
    const po = c.get(r.data.po), items = [...new Set(po.data.lines.map((l) => l.item))];
    if (items.every((it) => lineSum(c, 'grn', po.id, 'po', 'posted', it) >= sum(po.data.lines.filter((l) => l.item === it), (l) => l.qty))) c.setStatus(po.id, 'received', 'Fully received');
  },
  'stock_transfer.post': (c, r) => { for (const l of r.data.lines) c.patch(l.lot, { area: l.area, location: l.location }, `${r.number}: ${r.data.reason}`); },
  'material_issue.post': (c, r) => { const out = r.data.direction === 'Issue'; for (const l of r.data.lines) c.move(l.lot, out ? -l.qty : l.qty, out ? 'issue' : 'return to stock', r.id, r.data.work_order); },
  'dispatch.post': (c, r) => {
    const so = c.get(r.data.order);
    for (const l of r.data.lines) {
      c.move(l.lot, -l.qty, 'dispatch', r.id, r.id); const lot = c.get(l.lot);
      for (const serial of serials(l.serials)) c.create('unit', { serial, item: lot.data.item, lot: l.lot, customer: so.data.customer, dispatch: r.id });
    }
    if ([...new Set(so.data.lines.map((l) => l.item))].every((it) => shipped(c, so.id, it) >= sum(so.data.lines.filter((l) => l.item === it), (l) => l.qty))) c.setStatus(so.id, 'fulfilled', 'Fully dispatched');
  },
  // The book quantity is taken when the count is handed in, so movements before the approval do not spoil the difference.
  'count_sheet.submit': (c, r) => { c.patch(r.id, { lines: r.data.lines.map((l) => ({ ...l, book: nowIn(c, l.lot) })) }, 'Book quantities'); },
  'count_sheet.approve': (c, r) => { for (const l of r.data.lines) if (l.diff) c.move(l.lot, l.diff, 'adjustment', r.id); },
  'stock_adjust.submit': (c, r) => { c.patch(r.id, { book: nowIn(c, r.data.lot) }, 'Book quantity'); },
  'stock_adjust.approve': (c, r) => { const diff = round(r.data.counted - r.data.book); if (diff) c.move(r.data.lot, diff, 'adjustment', r.id); },
  'storage_log.complete': (c, r) => {
    if (r.data.within !== 'No') return; const x = touched(c, r);
    const e = c.create('excursion', { log: r.id, area: r.data.area, from: x.from, to: r.data.date, found: x.found, due: addDays(c.today, 7), lots: x.lots }, { note: `Opened by ${r.number}` }); for (const l of x.lots) settleLot(c, l.lot, `${e.number}: ${x.found}`);
  },
  'excursion.approve': (c, r) => {
    for (const x of r.data.lots ?? []) {
      const lot = c.get(x.lot); if (lot.status === 'rejected') continue;
      if (x.verdict === 'Affected') raiseNc(c, { title: `Stored outside its limits: ${lot.data.lot_no}`, origin: 'Stores', category: 'Material', lot: lot.id, source: r.id, description: `${r.data.found}, limit ${x.limit}. ${x.reason}` });
      if (x.verdict === 'Inspect again' && !c.pointing(lot.id, 'inspection', 'lot').some((i) => i.status === 'draft')) openInspection(c, lot.id, 'Re-inspection', r.id);
      settleLot(c, lot.id, `${r.number}: ${x.verdict.toLowerCase()}`);
    }
  },
};

export const tools = {
  'material_issue.fefo': (c, r) => { const { lines } = pickForWork(c, c.get(r.data.work_order), c.today); return { direction: 'Issue', ...(lines.length && { lines }) }; },
  'dispatch.pick': (c, r) => { const { lines } = pickForSale(c, c.get(r.data.order), c.today); return lines.length ? { lines: lines.map((l) => ({ ...l, serials: r.data.lines.find((x) => x.lot === l.lot && x.qty === l.qty)?.serials })) } : {}; },
  /** Lots already on the sheet stay, with what was counted. */
  'count_sheet.due': (c, r) => {
    const have = r.data.lines ?? [], pool = r.data.kind === 'Cycle count' ? c.all('lot').filter((l) => l.data.qty > 0 && countDue(c, l) <= addDays(c.today, 14)) : r.data.area ? c.pointing(r.data.area, 'lot', 'area').filter((l) => l.data.qty > 0) : [];
    return { lines: [...have, ...pool.filter((l) => !have.some((x) => x.lot === l.id)).map((l) => ({ lot: l.id }))] };
  },
};
