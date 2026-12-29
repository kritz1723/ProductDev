// Maintenance and calibration: when equipment may be used, and what follows when it may not. The guards also run in the browser demo.
import { addDays, addMonths, empty } from '../../shared/calc.js';
import { instrumentProblem, past, raiseNc, same, yes } from '../../shared/checks.js';
import { openInspection, settleLot } from '../qc/rules.js';
import { assessment, calibrations, judgePoints, openOrders, plansFor, stillOut } from './logic.js';

export const derive = { calibration: judgePoints };

const future = (c, d, fail) => { if (past(c.today, d)) fail('Date is in the future'); };
export const guards = {
  'equipment.activate': (c, r, fail) => {
    const d = r.data; if (yes(d.calibrate)) { if (!d.cal_months) fail('Calibration interval is missing'); if (!d.cal_due || past(d.cal_due, c.today)) fail('Record a valid calibration first'); }
    if (yes(d.qualify) && !d.qualified) fail('Qualify the equipment first'); if (d.hold) fail(`${d.hold}. Calibrate or qualify it first`);
    for (const o of openOrders(c, r.id)) if (yes(o.data.stopped)) fail(`${o.number} ${o.title} is not completed`);
  },
  'equipment.retire': (c, r, fail) => { for (const x of c.pointing(r.id, 'oot', 'equipment')) if (['draft', 'review'].includes(x.status)) fail(`${x.number} is not decided yet`); },
  'qualification.submit': (c, r, fail) => { future(c, r.data.date, fail); r.data.tests.forEach((t) => { if (t.result !== 'Pass') fail(`${t.test}: ${t.result === 'Fail' ? 'failed' : 'no result'}`); }); },
  'facility.submit': (c, r, fail) => { if (r.data.result !== 'Pass') fail('The qualification failed: raise a nonconformity'); if (r.data.next <= r.data.date) fail('The next date has to be later than the qualification'); },
  'maintenance_plan.submit': (c, r, fail) => { for (const id of r.data.equipment) if (c.get(id).status === 'retired') fail(`${c.get(id).number} is retired`); },
  'maintenance_order.start': (c, r, fail) => { if (c.get(r.data.equipment).status === 'retired') fail('The equipment is retired'); },
  'maintenance_order.complete': (c, r, fail) => {
    const d = r.data; future(c, d.done, fail); for (const t of d.tasks ?? []) { if (!t.result) fail(`${t.task}: no result`); else if (t.result === 'Fail' && !t.found) fail(`${t.task} failed: say what was found`); }
    if (d.kind === 'Breakdown') { if (empty(d.downtime)) fail('Downtime (h) is required for a breakdown'); if (!d.cause) fail('Cause is required for a breakdown'); }
    if (d.c_clean === 'No') fail('Remove tools and parts and clean the area first'); if (d.c_test === 'No') fail('Test the function first');
  },
  'equipment_check.complete': (c, r, fail) => { future(c, r.data.date, fail); if (!r.data.checks?.length) fail('Load or enter the checks'); for (const t of r.data.checks ?? []) if (!t.result) fail(`${t.check}: no result`); },
  'calibration_plan.submit': (c, r, fail) => { for (const p of r.data.points) if (!(p.tol > 0)) fail(`${p.nominal}: the tolerance has to be above 0`); },
  'calibration.complete': (c, r, fail) => {
    const d = r.data, e = c.get(d.equipment); future(c, d.date, fail); if (!d.points?.length) { fail('Enter the points'); return; }
    if (yes(e.data.calibrate) && !e.data.cal_months) fail('The instrument has no calibration interval');
    if (d.place === 'Outside lab' && !d.certificate) fail('Certificate no. is required from an outside lab'); if (d.place === 'Own lab' && !d.standards?.length) fail('Name the standards you used');
    for (const s of d.standards ?? []) { if (s === d.equipment) fail('An instrument cannot be its own standard'); const p = instrumentProblem(c, s, d.date); if (p) fail(p); }
    for (const p of d.points) if (!Number.isFinite(p.found)) fail(`${p.what ? `${p.what} ` : ''}${p.nominal}: the as-found value is missing`);
    for (const p of d.points) if (p.u !== undefined && p.u >= p.tol) fail(`${p.nominal}: the uncertainty is as large as the tolerance`);
    const plan = plansFor(c, 'calibration_plan', d.equipment).at(-1); for (const p of plan?.data.points ?? []) if (!d.points.some((x) => x.nominal === p.nominal && (x.what ?? '') === (p.what ?? '') && x.tol === p.tol)) fail(`${p.what ? `${p.what} ` : ''}${p.nominal} ±${p.tol} from ${plan.number} is missing`);
    if (yes(d.usable)) for (const p of stillOut(d)) fail(`${p.nominal} is still outside the tolerance, so the instrument is not usable`);
    if (d.new_months && !d.new_why) fail('Say why the interval changes'); if (d.new_months && !yes(e.data.calibrate)) fail('This equipment has no calibration interval');
    if (d.outcome === 'Fail' && !d.impact) fail('Say what was done at once');
  },
  'oot.submit': (c, r, fail) => { for (const u of r.data.uses ?? []) { const n = c.get(u.record).number; if (!u.verdict) fail(`${n}: no decision`); else if (!u.reason) fail(`${n}: no reason`); else if (c.get(u.record).type === 'calibration') continue; else if (u.verdict !== 'Not affected' && !u.lot) fail(`${n} has no lot yet: settle it in that record first, then decide "Not affected"`); else if (u.verdict === 'Inspect again' && !(c.get(u.lot).data.qty > 0)) fail(`${n}: nothing of lot ${c.get(u.lot).data.lot_no} is left in stock to inspect. Decide "Affected" and weigh a recall`); } },
};

/* ---------- planned orders ---------- */
/** Maintenance is due on the earliest open order of a plan. */
const refresh = (c, eq) => { const due = openOrders(c, eq).filter((o) => o.data.plan).map((o) => o.data.due).sort()[0]; c.patch(eq, { pm_due: due ?? null }, 'Maintenance dates'); };
const copy = (plan) => plan.data.tasks.map(({ task, limit }) => ({ task, limit }));
const ofPlan = (c, plan, eq) => openOrders(c, eq).find((o) => o.data.plan && same(c, o.data.plan, plan.id));
const openPlanned = (c, plan, eq, due) => c.create('maintenance_order', { title: plan.title, equipment: eq, kind: 'Preventive', due, plan: plan.id, tasks: copy(plan) }, { note: `Opened by ${plan.number}` });
/** Opens the next order of the plan that is in force now. */
function following(c, r, from) { const plan = r.data.plan && c.current(r.data.plan), eq = r.data.equipment; if (plan?.status === 'approved' && plan.data.equipment.includes(eq) && c.get(eq).status !== 'retired' && !ofPlan(c, plan, eq)) openPlanned(c, plan, eq, addMonths(from, plan.data.months)); refresh(c, eq); }
const stop = (c, id, note, hold) => { if (hold) c.patch(id, { hold }, note); if (c.get(id).status === 'active') c.setStatus(id, 'out', note); };
/** One open breakdown order for each piece of equipment. */
export function reportBreakdown(c, eq, title, { stopped, on = c.today, note } = {}) { if (openOrders(c, eq).some((o) => o.data.kind === 'Breakdown')) return; c.create('maintenance_order', { title, equipment: eq, kind: 'Breakdown', due: addDays(on, 1), failed: on, stopped: stopped ? 'Yes' : 'No' }, { note }); }

export const effects = {
  'equipment.retire': (c, r) => { for (const o of openOrders(c, r.id)) c.setStatus(o.id, 'void', `${r.number} retired`); },
  'qualification.approve': (c, r) => { c.patch(r.data.equipment, { qualified: r.data.date, hold: null }, r.number); },
  'maintenance_plan.approve': (c, r) => {
    for (const eq of r.data.equipment) { const o = ofPlan(c, r, eq); if (!o) openPlanned(c, r, eq, r.data.start); else if (o.status === 'draft') c.patch(o.id, { plan: r.id, tasks: copy(r) }, `Revision ${r.rev} of ${r.number}`); refresh(c, eq); }
    if (r.supersedes) for (const eq of c.get(r.supersedes).data.equipment) if (!r.data.equipment.includes(eq)) { const o = ofPlan(c, r, eq); if (o) c.setStatus(o.id, 'void', `No longer in ${r.number}`); refresh(c, eq); }
  },
  'maintenance_plan.obsolete': (c, r) => { for (const eq of r.data.equipment) { const o = ofPlan(c, r, eq); if (o) c.setStatus(o.id, 'void', `${r.number} is obsolete`); refresh(c, eq); } },
  'maintenance_order.start': (c, r) => { if (yes(r.data.stopped)) stop(c, r.data.equipment, `${r.number} started`); },
  'maintenance_order.void': (c, r) => { if (r.data.plan) following(c, r, r.data.due); },
  'maintenance_order.complete': (c, r) => {
    const d = r.data; if (yes(d.requalify)) stop(c, d.equipment, `${r.number}: requalification needed`, `Repaired in ${r.number}`); else if (yes(d.stopped)) stop(c, d.equipment, r.number);
    if (yes(d.product)) raiseNc(c, { title: `Product may be affected: ${c.get(d.equipment).title}`, origin: 'In-process', source: r.id, description: d.work, containment: 'Find and set aside what was made on this equipment since it last worked correctly.' });
    if (d.plan) following(c, r, d.done);
  },
  'equipment_check.complete': (c, r) => { const bad = r.data.checks.filter((t) => t.result === 'Fail'); if (!bad.length) return; reportBreakdown(c, r.data.equipment, `Failed check: ${bad.map((t) => t.check).join(', ')}`, { stopped: true, on: r.data.date, note: `From ${r.number}` }); stop(c, r.data.equipment, `${r.number} failed`); },
  'calibration.complete': (c, r) => {
    if (r.data.new_months) c.patch(r.data.equipment, { cal_months: r.data.new_months }, `${r.number}: ${r.data.new_why}`);
    const e = c.get(r.data.equipment), last = calibrations(c, e.id).at(-1), good = yes(last.data.usable);
    if (e.data.cal_months) c.patch(e.id, { cal_due: good ? addMonths(last.data.date, e.data.cal_months) : null, ...(good && last.id === r.id && { hold: null }) }, r.number); if (!good) stop(c, e.id, `Calibration ${last.number}`);
    if (r.data.outcome !== 'Fail') return;
    raiseNc(c, { title: `Out of tolerance: ${e.title}`, origin: 'Calibration', source: r.id, description: r.data.impact, containment: 'Instrument adjusted or taken out of service.' });
    c.create('oot', { calibration: r.id, equipment: e.id, due: addDays(c.today, 14), ...assessment(c, r) }, { note: `Opened by ${r.number}` });
  },
  'oot.approve': (c, r) => {
    // Instruments calibrated with a wrong standard wait for a new calibration
    for (const u of r.data.uses ?? []) { const x = c.get(u.record); if (x.type !== 'calibration' || u.verdict === 'Not affected') continue; const e = c.get(x.data.equipment); if (e.status !== 'retired' && calibrations(c, e.id).at(-1).id === x.id) { c.patch(e.id, { cal_due: null }, r.number); stop(c, e.id, r.number, `Calibrated with a wrong standard (${r.number})`); } }
    const by = (v) => [...new Set((r.data.uses ?? []).filter((u) => u.verdict === v && u.lot).map((u) => u.lot))].filter((x) => c.get(x).status !== 'rejected'), bad = by('Affected');
    for (const lot of bad) { raiseNc(c, { title: `Measured with a faulty instrument: ${c.get(lot).data.lot_no}`, origin: 'Calibration', lot, source: r.id, description: r.data.uses.filter((u) => u.lot === lot && u.verdict === 'Affected').map((u) => `${c.get(u.record).number}: ${u.reason}`).join('\n') }); settleLot(c, lot, `${r.number}: affected`); }
    for (const lot of by('Inspect again')) if (!bad.includes(lot)) { openInspection(c, lot, 'Re-inspection', r.id); settleLot(c, lot, `${r.number}: inspect again`); }
  },
};
export const tools = {
  'calibration.points': (c, r) => { const p = plansFor(c, 'calibration_plan', r.data.equipment).at(-1), old = r.data.points ?? []; return p ? { points: p.data.points.map(({ what, nominal, tol }) => ({ ...old.find((x) => x.nominal === nominal && x.what === what), what, nominal, tol })) } : {}; },
  'equipment_check.load': (c, r) => { const l = plansFor(c, 'maintenance_plan', r.data.equipment).flatMap((p) => p.data.daily ?? []); return l.length ? { checks: l.map(({ check, limit }) => ({ check, limit, ...r.data.checks?.find((x) => x.check === check) })) } : {}; },
  'oot.find': (c, r) => assessment(c, c.get(r.data.calibration), r.data.uses),
};
