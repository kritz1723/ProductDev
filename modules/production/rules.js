// Production: what stops a step, and what follows from it. The guards also run in the browser demo.
import { addMonths, round, sum } from '../../shared/calc.js';
import { allYes, lineSum, need, past, yes } from '../../shared/checks.js';
import { reportBreakdown } from '../maintenance/rules.js';
import { openChecks, openInspection, settleLot } from '../qc/rules.js';
import { checkGaps, commercialBom, lotOf, materials, oee, releaseList, stepProblems } from './logic.js';

export const derive = {
  work_order(d) { for (const o of d.operations ?? []) if (o.param && o.value !== undefined && (o.min !== undefined || o.max !== undefined)) o.result = (o.min === undefined || o.value >= o.min) && (o.max === undefined || o.value <= o.max) ? o.result ?? 'Pass' : 'Fail'; },
  shift_log(d) { const x = oee(d); for (const k of ['availability', 'performance', 'quality', 'oee']) if (x[k] === undefined) delete d[k]; else d[k] = x[k]; },
  label_control(d) { if ([d.issued, d.used, d.spoiled, d.returned].every((x) => x !== undefined)) d.difference = round(d.issued - d.used - d.spoiled - d.returned); else delete d.difference; },
};

export const guards = {
  'work_order.release': (c, r, fail) => {
    const bom = c.get(r.data.bom); if (bom.status !== 'approved') fail(`Device master record ${bom.number} rev ${bom.rev} is no longer current`);
    for (const s of bom.data.route) if (s.validation) { const v = c.current(s.validation); if (!v) fail(`Step ${s.step}: process validation is not approved`); else if (past(v.data.revalidate, c.today)) fail(`Step ${s.step}: process revalidation is overdue`); }
  },
  'work_order.start': (c, r, fail) => { if (!c.pointing(r.id, 'line_clearance', 'work_order').some((l) => l.status === 'completed')) fail('Line clearance has not been signed'); if (!c.issued(r.id).some((x) => x.qty > 0)) fail('No material has been issued'); },
  'work_order.complete': (c, r, fail) => {
    const d = r.data, bom = c.get(d.bom), made = round(d.good + d.scrap);
    if (!(made > 0) || made > d.qty) fail(`Good plus scrap must be between 1 and the planned ${d.qty}`);
    if (d.scrap > 0 && sum(d.scrap_reasons ?? [], (x) => x.qty) !== d.scrap) fail(`The reasons cover ${sum(d.scrap_reasons ?? [], (x) => x.qty)} of ${d.scrap} scrapped units`);
    if (!yes(d.labels)) fail('Labels are not reconciled'); if (past(c.today, d.made)) fail('Date of manufacture is in the future');
    for (const s of bom.data.route) { const o = d.operations.find((x) => x.step === s.step && x.operation === s.operation); if (!o) fail(`Step ${s.step} ${s.operation} is missing`); else stepProblems(c, s, o).forEach(fail); }
    for (const o of d.operations) if (!bom.data.route.some((s) => s.step === o.step && s.operation === o.operation)) stepProblems(c, null, o).forEach(fail);
    for (const m of materials(c, r)) { if (m.short) fail(`${c.get(m.item).title}: ${m.issued} issued, ${m.need} needed`); if (m.extra) fail(`${c.get(m.item).title} is not in the master record: return it to stock`); }
    checkGaps(c, r).forEach(fail); releaseList(c, r).find((x) => x.label === 'Labels reconciled').stop.forEach(fail);
  },
  'work_order.batch_release': (c, r, fail) => { for (const x of releaseList(c, r)) x.stop.forEach(fail); },
  'work_order.cancel': (c, r, fail) => { if (c.issued(r.id).some((x) => x.qty > 0)) fail('Return the issued material first'); },
  'line_clearance.complete': allYes(['c_previous', 'c_clean', 'c_documents', 'c_materials']),
  'label_control.submit': (c, r, fail) => { const d = r.data; if (d.first !== 'Pass') fail('The first label does not match the order: raise a nonconformity'); if (!yes(d.destroyed)) fail('Destroy spoiled and left-over printed labels first'); if (d.difference < 0) fail('More labels are used, spoiled and returned than were issued'); if (d.difference > 0 && !d.reason) fail(`${d.difference} labels are not accounted for: say why`); },
  'shift_log.complete': (c, r, fail) => { const x = oee(r.data); if (x.lost + x.pause > r.data.planned_min) fail('The stops are longer than the shift'); if (x.performance > 100) fail(`Speed is ${x.performance} %: the best time for one unit is set too long`); },
  'process_validation.submit': need((d) => [d.iq, d.oq, d.pq].every((x) => x === 'Pass'), 'IQ, OQ and PQ must all pass'),
  'sterilization.submit': (c, r, fail) => { if (r.data.outcome !== 'Pass' || r.data.indicator !== 'Pass' || r.data.parameters.some((p) => p.result !== 'Pass')) fail('The cycle did not pass: raise a nonconformity'); const v = c.get(r.data.validation); if (v.data.kind !== 'Sterilization') fail('The linked validation is not a sterilization validation'); if (past(v.data.revalidate, r.data.date)) fail('Sterilization validation had expired'); },
  'environment.complete': need((d) => d.readings.every((x) => x.result === 'Pass') || d.action, 'Say what was done about the failed reading'),
  'rework.approve': (c, r, fail) => { const n = c.get(r.data.nc); if (n.data.lot !== r.data.lot) fail('Lot differs from the nonconformity'); if (n.status !== 'disposed' || n.data.disposition !== 'Rework') fail('The nonconformity has no approved rework disposition'); },
};

export const effects = {
  // A breakdown on a named machine opens a repair order
  'shift_log.complete': (c, r) => { for (const s of r.data.stops ?? []) if (s.reason === 'Breakdown' && s.equipment) reportBreakdown(c, s.equipment, s.note || `Stopped on ${r.data.line}`, { on: r.data.date, note: `From shift log ${r.number}` }); },
  'work_order.release': (c, r) => { c.patch(r.id, { operations: c.get(r.data.bom).data.route.map(({ step, operation, document, course, validation, param, min, max }) => ({ step, operation, document, course, validation, param, min, max })) }); },
  'work_order.start': (c, r) => openChecks(c, r),
  'work_order.complete': (c, r) => {
    if (!r.data.good) { c.setStatus(r.id, 'rejected', 'No good units'); return; }
    const bom = c.get(r.data.bom), life = bom.data.shelf_life;
    const lot = c.create('lot', { item: bom.data.item, lot_no: r.data.lot_no, expiry: life && addMonths(r.data.made, life), location: 'Finished goods quarantine', source: r.id });
    c.move(lot.id, r.data.good, 'production', r.id); openInspection(c, lot.id, 'Final', r.id);
  },
  'work_order.batch_release': (c, r) => { const { id } = lotOf(c, r.id); c.patch(id, { location: 'Finished goods store' }, `Batch release ${r.number}`); settleLot(c, id, `Batch release ${r.number}`); },
  'work_order.reject': (c, r) => c.setStatus(lotOf(c, r.id).id, 'rejected', `Batch rejected ${r.number}`),
  'rework.complete': (c, r) => { openInspection(c, r.data.lot, 'Re-inspection', r.id); },
};

const shipped = (c, so, item) => sum(c.pointing(so, 'dispatch', 'order').filter((d) => d.status === 'posted').flatMap((d) => d.data.lines).filter((l) => c.get(l.lot).data.item === item), (l) => l.qty);
export const tools = {
  'production_plan.demand': (c) => {
    const want = {}; for (const so of c.all('sales_order', 'accepted')) for (const l of so.data.lines) want[l.item] = round((want[l.item] ?? 0) + l.qty);
    for (const so of c.all('sales_order', 'accepted')) for (const it of new Set(so.data.lines.map((l) => l.item))) want[it] = round(want[it] - shipped(c, so.id, it));
    return { demand: Object.entries(want).map(([it, q]) => ({ item: +it, qty: round(q - sum(c.pointing(+it, 'lot', 'item').filter((l) => l.status === 'released'), (l) => l.data.qty)) })).filter((x) => x.qty > 0) };
  },
  'production_plan.mrp': (c, r) => {
    const want = {}, explode = (item, qty, path) => {
      const bom = commercialBom(c, item); if (!bom || path.includes(item)) { want[item] = round((want[item] ?? 0) + qty); return; }
      for (const x of bom.data.components) explode(x.item, x.qty * qty, [...path, item]);
    };
    for (const d of r.data.demand ?? []) explode(d.item, d.qty, []);
    return { materials: Object.entries(want).map(([k, n]) => {
      const item = +k, lots = c.pointing(item, 'lot', 'item'), stock = sum(lots.filter((l) => l.status === 'released' && !past(l.data.expiry, c.today)), (l) => l.data.qty);
      const onOrder = sum(c.all('purchase_order', 'issued').flatMap((p) => p.data.lines.filter((l) => l.item === item).map((l) => l.qty)).concat(c.all('purchase_order', 'issued').map((p) => -lineSum(c, 'grn', p.id, 'po', 'posted', item))));
      const incoming = round(Math.max(0, onOrder) + sum(lots.filter((l) => l.status === 'quarantine'), (l) => l.data.qty));
      return { item, need: n, stock, incoming, shortage: round(Math.max(0, n - stock - incoming)) };
    }) };
  },
};
