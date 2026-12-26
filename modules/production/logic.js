// Production: what a batch, a line and a month add up to. Runs on the server and in the browser demo.
// `c` offers get(id), all(type, status), pointing(id, type, field), current(id) and issued(work order).
import { addDays, months, round, sum } from '../../shared/calc.js';
import { competent, conceded, instrumentProblem, lite, openNc, past, standing, yes } from '../../shared/checks.js';

export const SCRAP = ['Dimension', 'Function', 'Appearance', 'Labelling', 'Material fault', 'Handling damage', 'Set-up or test piece', 'Other'];
export const SHIFTS = ['Morning', 'Afternoon', 'Night', 'Day'];
export const STOPS = ['Set-up or changeover', 'Breakdown', 'No material', 'No operator', 'Waiting for quality', 'Cleaning', 'Planned break', 'Other'];
export const PHASES = [['draft', 'Planned'], ['released', 'Released'], ['in_progress', 'In progress'], ['completed', 'Release check'], ['closed', 'Released for sale']];
const OFF = ['void', 'cancelled'], ids = (l) => l.map((x) => x.id), live = (l) => l.filter((r) => !OFF.includes(r.status)), pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : undefined);

/* ---------- line performance ---------- */
/** OEE = availability x speed x good share. Planned breaks do not count as lost time. */
export function oee({ planned_min, ideal_s, good, scrap, stops = [] }) {
  const pause = sum(stops.filter((s) => s.reason === 'Planned break'), (s) => s.minutes), lost = sum(stops.filter((s) => s.reason !== 'Planned break'), (s) => s.minutes);
  const plan = planned_min - pause, run = plan - lost, made = (good ?? 0) + (scrap ?? 0);
  if (!(plan > 0) || !(run > 0) || !(ideal_s > 0) || !(made > 0)) return { lost, pause };
  const a = run / plan, p = (made * ideal_s) / 60 / run, q = (good ?? 0) / made;
  return { lost, pause, availability: pct(a, 1), performance: pct(p, 1), quality: pct(q, 1), oee: pct(a * p * q, 1) };
}
/** The pace at which one unit has to leave the line, and the people it takes. */
export const takt = ({ minutes, demand, work_s }) => (minutes > 0 && demand > 0 ? { seconds: round((minutes * 60) / demand), people: work_s > 0 ? Math.ceil(round((work_s * demand) / (minutes * 60))) : undefined } : null);

/* ---------- one batch ---------- */
export const lotOf = (c, wo) => c.all('lot').find((l) => l.data.source === wo);
const inRange = (s, v) => (s.min === undefined || v >= s.min) && (s.max === undefined || v <= s.max);
/** What is wrong with one step of the batch record. s: the step in the master record, o: what was recorded. */
export function stepProblems(c, s, o) {
  const n = `Step ${s?.step ?? o?.step}`, out = []; if (!o?.operator || !o.date || !o.result) return [`${n}: operator, date and result are needed`];
  if (o.result !== 'Pass') return [`${n} failed: raise a nonconformity or rework before completing`];
  const emp = c.get(o.operator); if (emp.status !== 'active') out.push(`${n}: ${emp.title} is not an active employee`);
  if (s?.course && !competent(c, o.operator, s.course, o.date)) out.push(`${n}: ${emp.title} is not trained for ${c.get(s.course).title}`);
  if (o.equipment) { const p = instrumentProblem(c, o.equipment, o.date); if (p) out.push(`${n}: ${p}`); }
  if (s?.param && (s.min !== undefined || s.max !== undefined)) { if (o.value === undefined) out.push(`${n}: ${s.param} is not recorded`); else if (!inRange(s, o.value)) out.push(`${n}: ${s.param} is ${o.value}, outside ${s.min ?? '…'} to ${s.max ?? '…'}`); }
  return out;
}
/** Material against the master record: needed for what was made (or planned), issued, and what is left over. */
export function materials(c, wo) {
  const bom = c.get(wo.data.bom), net = c.issued(wo.id), counted = wo.data.good !== undefined && wo.data.scrap !== undefined, made = counted ? round(wo.data.good + wo.data.scrap) : wo.data.qty;
  const per = {}; for (const x of bom.data.components) per[x.item] = round((per[x.item] ?? 0) + x.qty);
  return [...new Set([...Object.keys(per).map(Number), ...net.map((x) => x.item)])].map((item) => { const need = round((per[item] ?? 0) * made), issued = net.find((x) => x.item === item)?.qty ?? 0; return { item, per: per[item] ?? 0, need, issued, short: round(Math.max(0, need - issued)), over: round(Math.max(0, issued - need)), extra: !per[item] }; }).filter((m) => m.per || m.issued);
}
const labelsOf = (c, wo) => c.get(wo.data.bom).data.components.map((x) => x.item).filter((id) => c.get(id).data.kind === 'Label');
/** Labels of this batch that nobody has reconciled yet. */
const labelGaps = (c, wo) => { const l = live(c.pointing(wo.id, 'label_control', 'work_order')); return [...new Set(labelsOf(c, wo))].filter((id) => !l.some((x) => x.data.label === id && x.status === 'completed')).map((id) => `${c.get(id).title}: no checked reconciliation`).concat(l.filter((x) => x.status !== 'completed').map((x) => `${x.number} is not checked yet`)); };
/** In-process checks that still stand in the way. A failed check is settled by a concession or by a later accepted check of the same thing. */
export function checkGaps(c, wo) {
  const l = live(c.pointing(wo.id, 'process_check', 'work_order'));
  return l.flatMap((x) => (x.status === 'draft' ? [`${x.number} ${x.data.name} is not finished`] : x.status === 'rejected' && !conceded(c, x.id) && !l.some((y) => y.id > x.id && y.status === 'accepted' && y.data.name === x.data.name) ? [`${x.number} ${x.data.name} failed and is not settled`] : []));
}
export const batchNcs = (c, wo, lot) => [...new Map([...(lot ? openNc(c, lot.id) : []), ...openNc(c, wo.id), ...c.pointing(wo.id, 'process_check', 'work_order').flatMap((x) => openNc(c, x.id))].map((x) => [x.number, x])).values()];

/** Everything that has to be right before a batch may be sold. The release step and the screen use the same list. */
export function releaseList(c, wo) {
  const bom = c.get(wo.data.bom), it = c.get(bom.data.item), lot = lotOf(c, wo.id), d = wo.data, done = ['completed', 'closed', 'rejected'].includes(wo.status);
  const ins = lot ? c.pointing(lot.id, 'inspection', 'lot').filter((i) => i.status !== 'void') : [], last = ins.at(-1), passed = !ins.some((i) => i.status === 'draft') && (last?.status === 'accepted' || (last?.status === 'rejected' && conceded(c, last.id)));
  const item = (label, stop, note) => ({ label, ok: !stop.length, stop, note });
  const steps = bom.data.route.flatMap((s) => stepProblems(c, s, (d.operations ?? []).find((o) => o.step === s.step && o.operation === s.operation)));
  return [
    item('Every step done and passed', done ? [] : steps, `${(d.operations ?? []).filter((o) => o.result === 'Pass').length} of ${bom.data.route.length} steps`),
    item('In-process checks accepted', checkGaps(c, wo)),
    item('Material used matches the master record', materials(c, wo).filter((m) => m.short).map((m) => `${c.get(m.item).title}: ${m.issued} issued, ${m.need} needed`)),
    item('Labels reconciled', done && !c.pointing(wo.id, 'label_control', 'work_order').length && yes(d.labels) ? [] : labelGaps(c, wo)),
    item('Manufacture completed and signed', done ? [] : ['Manufacture is not completed'], d.good !== undefined ? `${d.good} good, ${d.scrap ?? 0} scrap` : undefined),
    item('Final inspection accepted', passed ? [] : ['Final inspection is not accepted']),
    item('No open nonconformity', batchNcs(c, wo, lot).map((n) => `${n.number} is still open`)),
    ...(yes(it.data.sterile) ? [item('Sterilization accepted', c.pointing(wo.id, 'sterilization', 'work_orders').some((s) => s.status === 'approved') ? [] : ['No accepted sterilization batch covers this lot'])] : []),
    item('Made to a commercial master record of an approved device', [...(bom.data.purpose !== 'Commercial' ? ['Pilot batches cannot be released for sale'] : []), ...(it.data.kind === 'Finished device' && !(it.data.device && c.current(it.data.device)) ? ['The medical device file is not approved'] : [])]),
  ];
}
/** The complete device history record of one batch. */
export function batchRecords(c, id) {
  const wo = c.get(id), lot = lotOf(c, id), out = [id, wo.data.bom], add = (l) => out.push(...ids(l.filter((x) => x.status !== 'void')));
  for (const [t, f] of [['line_clearance', 'work_order'], ['material_issue', 'work_order'], ['process_check', 'work_order'], ['label_control', 'work_order'], ['shift_log', 'work_order'], ['sterilization', 'work_orders']]) add(c.pointing(id, t, f));
  if (lot) { out.push(lot.id); for (const t of ['inspection', 'rework', 'retained_sample', 'certificate']) add(c.pointing(lot.id, t, 'lot')); }
  for (const x of [...out]) if (['inspection', 'process_check'].includes(c.get(x).type)) add(c.pointing(x, 'retest', 'result'));
  for (const x of [...out]) if (['work_order', 'lot', 'inspection', 'process_check'].includes(c.get(x).type)) add(c.pointing(x, 'nc').filter((n) => n.data.lot === x || n.data.source === x));
  return [...new Set(out)];
}

/* ---------- one record ---------- */
export const VIEWS = ['work_order', 'production_plan', 'line_clearance', 'label_control', 'shift_log', 'process_validation', 'sterilization', 'rework', 'environment'];
export function prodView(c, t, r, guards) {
  const v = standing(c, t, r, guards);
  if (r.type === 'production_plan') v.boms = (r.data.demand ?? []).map((d) => ({ ...d, bom: commercialBom(c, d.item)?.id }));
  if (r.type === 'process_validation') v.used = ids(c.all('bom', 'approved').filter((b) => b.data.route.some((s) => s.validation && c.get(s.validation).number === r.number)));
  if (r.type !== 'work_order') return v;
  const bom = c.get(r.data.bom), lot = lotOf(c, r.id), on = c.today, staff = r.status === 'in_progress' ? c.all('employee', 'active') : [], kit = r.status === 'in_progress' ? c.all('equipment', 'active').filter((x) => ['Production', 'Measuring', 'Test software'].includes(x.data.kind)) : [], of = (type, f = 'work_order') => ids(live(c.pointing(r.id, type, f)));
  return Object.assign(v, {
    steps: bom.data.route.map((s) => { const i = (r.data.operations ?? []).findIndex((x) => x.step === s.step && x.operation === s.operation), o = r.data.operations?.[i]; return { ...s, i, did: o ?? null, problems: o?.result ? stepProblems(c, s, o) : [], people: staff.filter((e) => !s.course || competent(c, e.id, s.course, on)).map((e) => e.id) }; }),
    kit: kit.map((x) => ({ id: x.id, problem: instrumentProblem(c, x.id, on) ?? null })),
    materials: materials(c, r), release: releaseList(c, r), lot: lot?.id ?? null, labels: labelsOf(c, r), ncs: ids(batchNcs(c, r, lot)),
    clearances: of('line_clearance'), reconciled: of('label_control'), checks: of('process_check'), issues: of('material_issue'), logs: of('shift_log'), loads: of('sterilization', 'work_orders'),
    inspections: lot ? ids(c.pointing(lot.id, 'inspection', 'lot').filter((x) => x.status !== 'void')) : [], kept: lot ? ids(c.pointing(lot.id, 'retained_sample', 'lot').filter((x) => x.status !== 'void')) : [], certificates: lot ? ids(c.pointing(lot.id, 'certificate', 'lot').filter((x) => x.status !== 'void')) : [],
  });
}
/** Ids a view mentions, so that the reader gets their names. */
export const prodIds = (v) => [...['clearances', 'reconciled', 'checks', 'issues', 'logs', 'loads', 'inspections', 'kept', 'certificates', 'ncs', 'used', 'labels'].flatMap((k) => v[k] ?? []), v.lot, ...(v.materials ?? []).map((m) => m.item), ...(v.kit ?? []).map((x) => x.id), ...(v.boms ?? []).flatMap((b) => [b.item, b.bom]), ...(v.steps ?? []).flatMap((s) => [s.document, s.course, s.validation, s.did?.operator, s.did?.equipment, ...s.people])].filter(Boolean);
export const commercialBom = (c, item) => c.pointing(item, 'bom', 'item').filter((b) => b.status === 'approved' && b.data.purpose === 'Commercial').at(-1);

/* ---------- department home ---------- */
const count = (rows, key, val) => Object.entries(rows.reduce((o, x) => { o[x[key]] = round((o[x[key]] ?? 0) + (x[val] ?? 0)); return o; }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
/** brief(r): the record as the reader may see it. types: definitions, guards: the department's rules. */
export function prodBoard(c, { today, types, guards, brief = lite }) {
  const all = live(c.all('work_order')), by = (s) => all.filter((w) => w.status === s), closed = by('closed').filter((w) => w.updated_at.slice(0, 10) >= addDays(today, -30)), late = (w) => w.data.due < today;
  const open = all.filter((w) => ['draft', 'released', 'in_progress', 'completed'].includes(w.status)), since = addDays(today, -90), logs = c.all('shift_log').filter((l) => l.status !== 'void' && l.data.date >= since);
  const orders = open.map((w) => { const v = standing(c, types.work_order, w, guards), route = c.get(w.data.bom).data.route.length; return { ...brief(w), lot: w.data.lot_no, qty: w.data.qty, due: w.data.due, late: late(w), phase: PHASES.findIndex(([k]) => k === w.status), done: (w.data.operations ?? []).filter((o) => o.result === 'Pass').length, route, step: v.next[0]?.label, stop: w.status === 'in_progress' ? releaseList(c, w).slice(0, 4).flatMap((x) => x.stop) : v.next[0]?.problems ?? [] }; }).sort((a, b) => a.due.localeCompare(b.due));
  const made = all.filter((w) => w.data.good !== undefined && w.data.made && ['completed', 'closed', 'rejected'].includes(w.status)), plan = c.all('production_plan').filter((p) => ['draft', 'review', 'approved'].includes(p.status)).at(-1);
  const rooms = {}; for (const x of c.all('environment').filter((r) => r.status === 'completed').sort((a, b) => a.data.date.localeCompare(b.data.date) || a.id - b.id)) rooms[x.data.room.trim().toLowerCase()] = x;
  const lines = {}; for (const l of logs) (lines[l.data.line] ??= []).push(l.data);
  return {
    loop: [{ label: 'Plan', note: 'Not released yet', n: by('draft').length, go: 't-work_order' }, { label: 'Prepare', note: 'Released to the floor', n: by('released').length, go: 't-line_clearance' }, { label: 'Make', note: 'On the line now', n: by('in_progress').length, go: 't-work_order' }, { label: 'Check', note: 'Awaiting batch release', n: by('completed').length, go: 't-inspection' }, { label: 'Release', note: 'In the last 30 days', n: closed.length, go: 't-work_order' }],
    orders,
    plan: plan ? { ...brief(plan), from: plan.data.from, to: plan.data.to, demand: (plan.data.demand ?? []).map((d) => ({ item: brief(c.get(d.item)), qty: d.qty, ordered: sum(open.filter((w) => c.get(w.data.bom).data.item === d.item), (w) => w.data.qty) })), short: (plan.data.materials ?? []).filter((m) => m.shortage > 0).map((m) => ({ item: brief(c.get(m.item)), need: m.need, stock: m.stock, incoming: m.incoming, shortage: m.shortage })) } : null,
    waiting: c.all('sales_order', 'accepted').filter((s) => !all.some((w) => w.data.order === s.id)).map((s) => ({ ...brief(s), due: s.data.due, late: s.data.due < today })),
    validations: c.all('process_validation').filter((p) => ['draft', 'review', 'approved'].includes(p.status)).map((p) => ({ ...brief(p), kind: p.data.kind, due: p.status === 'approved' ? p.data.revalidate : undefined, late: p.status === 'approved' && past(p.data.revalidate, today) })).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')),
    rooms: Object.values(rooms).map((x) => ({ ...brief(x), room: x.data.room, date: x.data.date, failed: x.data.readings.filter((y) => y.result === 'Fail').map((y) => y.parameter) })),
    loads: c.all('sterilization').filter((x) => ['draft', 'review'].includes(x.status)).map((x) => ({ ...brief(x), date: x.data.date })),
    months: months(today, 6).map((m) => { const l = made.filter((w) => w.data.made.startsWith(m)), good = sum(l, (w) => w.data.good), scrap = sum(l, (w) => w.data.scrap); return { month: m, batches: l.length, good, scrap, yield: pct(good, good + scrap) }; }),
    scrap: count(made.flatMap((w) => w.data.scrap_reasons ?? []), 'reason', 'qty'), stops: count(logs.flatMap((l) => l.data.stops ?? []).filter((s) => s.reason !== 'Planned break'), 'reason', 'minutes'),
    lines: Object.entries(lines).map(([line, l]) => { const total = sum(l, (x) => x.planned_min), mean = (k) => { const ok = l.filter((x) => x[k] !== undefined); return ok.length ? Math.round((sum(ok, (x) => x[k] * x.planned_min) / sum(ok, (x) => x.planned_min)) * 10) / 10 : undefined; }; return { line, shifts: l.length, minutes: total, availability: mean('availability'), performance: mean('performance'), quality: mean('quality'), oee: mean('oee') }; }),
    handover: logs.filter((l) => l.data.handover).sort((a, b) => b.data.date.localeCompare(a.data.date) || b.id - a.id).slice(0, 5).map((l) => ({ ...brief(l), date: l.data.date, text: l.data.handover })),
  };
}

/* ---------- printable tables ---------- */
export function prodReport(kind, c, { today, state, typeName, ref }, id) {
  const one = (x) => { const r = x && ref(x); return r ? `${r.number} ${r.title}` : ''; };
  if (kind === 'orders') { const l = live(c.all('work_order')).filter((w) => ['draft', 'released', 'in_progress', 'completed'].includes(w.status)); return { title: 'Open work orders', note: `${l.length} open, ${l.filter((w) => w.data.due < today).length} late on ${today}.`, rows: [['Order', 'Lot', 'Product', 'Planned', 'Steps done', 'Due', 'Status', 'For'], ...l.map((w) => [w.number, w.data.lot_no, one(c.get(w.data.bom).data.item), w.data.qty, `${(w.data.operations ?? []).filter((o) => o.result === 'Pass').length} of ${c.get(w.data.bom).data.route.length}`, w.data.due, state(w), one(w.data.order)])] }; }
  if (kind === 'yield') { const l = c.all('work_order').filter((w) => w.data.good !== undefined && ['completed', 'closed', 'rejected'].includes(w.status)); return { title: 'Yield by batch', note: `${l.length} batches completed up to ${today}.`, rows: [['Order', 'Lot', 'Product', 'Made on', 'Good', 'Scrap', 'Yield %', 'Reasons', 'Status'], ...l.map((w) => [w.number, w.data.lot_no, one(c.get(w.data.bom).data.item), w.data.made, w.data.good, w.data.scrap, pct(w.data.good, w.data.good + w.data.scrap) ?? '', (w.data.scrap_reasons ?? []).map((x) => `${x.reason} ${x.qty}`).join(', '), state(w)])] }; }
  if (kind === 'batch') { const r = c.get(id); return { title: `Batch record: ${r.data.lot_no}`, number: r.number, note: `Device history record of ${r.number}. ${releaseList(c, r).filter((x) => !x.ok).length ? 'Not complete yet.' : 'Every release condition is met.'}`, rows: [['Kind', 'Number', 'Revision', 'Title', 'Status', 'Opened'], ...batchRecords(c, id).map((x) => { const q = ref(x); return [typeName(q.type), q.number, q.rev, q.title, state(q), c.get(x).created_at.slice(0, 10)]; })] }; }
}
