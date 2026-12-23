// Cross-department rules. `guards` stop a step and say why; `effects` carry its consequences to other departments.
import { toBlocks } from '../shared/sheet.js';
import { addDays, addMonths, sum, round, empty } from './util.js';
import { samplingPlan } from './sampling.js';
import { mgmtInputs, analysisInputs, traceForward, RISK_HIGH } from './reports.js';

const yes = (v) => v === 'Yes';
const past = (d, on) => !!d && d < on;
const lineSum = (c, type, refId, field, status, item, key = 'qty') => sum(c.pointing(refId, type, field).filter((r) => [].concat(status).includes(r.status)).flatMap((r) => r.data.lines).filter((l) => l.item === item), (l) => l[key]);

/* ---------- shared logic ---------- */
/** Same record in any revision. */
const same = (c, a, b) => !!a && !!b && c.get(a).number === c.get(b).number;
const authorised = (c, device, market, on) => c.all('registration', 'active').some((r) => same(c, r.data.device, device) && r.data.market === market && !past(r.data.expires, on));
const competent = (c, emp, course, on) => c.pointing(emp, 'training', 'employee').some((t) => t.status === 'completed' && same(c, t.data.course, course) && t.data.date <= on && !past(t.data.expires, on));
const openNc = (c, id) => c.pointing(id, 'nc').filter((n) => (n.data.lot === id || n.data.source === id) && ['evaluation', 'disposed'].includes(n.status));
const issuedNet = (c, wo) => c.db.all("SELECT json_extract(r.data,'$.item') item, -sum(m.qty) q FROM moves m JOIN records r ON r.id=m.lot_id WHERE m.parent_id=? AND m.kind IN ('issue','return to stock') GROUP BY 1", wo).map((x) => ({ item: x.item, qty: round(x.q) }));
const instrumentProblem = (c, id, on) => {
  const e = c.get(id);
  if (e.status !== 'active') return `${e.number} ${e.title} is not in service`;
  if (yes(e.data.calibrate) && (!e.data.cal_due || e.data.cal_due < on)) return `${e.number} ${e.title} is out of calibration (due ${e.data.cal_due ?? 'never done'})`;
};
/** The single place that decides what status a lot may have. */
export function settleLot(c, id, note) {
  const lot = c.get(id);
  const recalled = c.pointing(id, 'recall', 'lots').some((r) => r.status === 'active');
  const status = (() => {
    if (recalled || openNc(c, id).some((n) => n.data.lot === id)) return 'hold';
    const ins = c.pointing(id, 'inspection', 'lot').filter((i) => i.data.stage !== 'In-process' && i.status !== 'void');
    if (!ins.length || ins.some((i) => i.status === 'draft')) return 'quarantine';
    const last = ins.at(-1);
    const conceded = last.status === 'rejected' && c.pointing(last.id, 'nc', 'source').some((n) => n.status === 'closed' && n.data.disposition === 'Use as is (concession)');
    if (last.status === 'rejected' && !conceded) return 'rejected';
    const src = lot.data.source && c.get(lot.data.source);
    if (src?.type === 'work_order' && src.status !== 'closed') return src.status === 'rejected' ? 'rejected' : 'quarantine';
    return 'released';
  })();
  return c.setStatus(id, status, note);
}
function openInspection(c, lotId, stage, source) {
  const lot = c.get(lotId), planStage = stage === 'Re-inspection' ? (c.get(lot.data.source ?? lotId).type === 'work_order' ? 'Final' : 'Incoming') : stage;
  const plan = c.pointing(lot.data.item, 'inspection_plan', 'item').filter((p) => p.status === 'approved' && p.data.stage === planStage).at(-1);
  const qty = lot.data.qty ?? 0, s = plan && sampleFor(plan, qty);
  return c.create('inspection', {
    stage, lot: lotId, source, plan: plan?.id, sample: s?.sample, sampling: s && `${plan.data.sampling}: inspect ${s.sample} of ${qty}, accept on ${s.accept} defective`,
    tests: plan?.data.characteristics.map(({ characteristic, spec, min, max }) => ({ characteristic, spec, min, max })),
  }, { note: `For ${c.get(source).number}` });
}
export function sampleFor(plan, qty) {
  const whole = Math.max(1, Math.ceil(qty));
  if (plan.data.sampling === '100 %') return { sample: whole, accept: 0 };
  if (plan.data.sampling === 'Fixed sample') return { sample: Math.min(plan.data.fixed, whole), accept: 0 };
  return samplingPlan(whole, plan.data.aql);
}
const raiseNc = (c, d) => c.create('nc', { severity: 'Major', category: 'Other', containment: 'Lot identified and blocked by the system.', due: addDays(c.today, c.settings.ncDays), ...d }, { status: 'evaluation', note: 'Raised by the system' });
const raiseComplaint = (c, d) => c.create('complaint', { received: c.today, harm: 'Unknown', due: addDays(c.today, c.settings.complaintDays), ...d }, { note: 'Raised by the system from a field report' });
const assignTraining = (c, emp, d) => {
  const dup = c.pointing(emp, 'training', 'employee').some((t) => ['assigned', 'delivered'].includes(t.status) && ((d.course && t.data.course === d.course) || (d.document && t.data.document === d.document)));
  if (!dup) c.create('training', { employee: emp, due: addDays(c.today, 30), ...d });
};

/* ---------- design control ---------- */
export function designStatus(c, id) {
  const of = (type) => c.pointing(id, type, 'project').filter((r) => !['void', 'superseded', 'obsolete'].includes(r.status));
  const ok = (r) => ['approved', 'completed'].includes(r.status), d = { needs: of('user_need'), inputs: of('design_input'), outputs: of('design_output'), verifications: of('verification'), validations: of('validation'), risks: of('risk'), reviews: of('design_review'), transfers: of('design_transfer') };
  const hit = (list, field, x) => list.filter((r) => ok(r) && (r.data[field] ?? []).includes(x.id));
  const passed = (list, field, x) => { const h = hit(list, field, x); return h.length > 0 && h.at(-1).data.outcome === 'Pass'; };
  const trace = d.inputs.map((i) => ({ input: i.id, needs: i.data.needs ?? [], outputs: hit(d.outputs, 'inputs', i).map((r) => r.id), verifications: hit(d.verifications, 'inputs', i).map((r) => r.id), verified: passed(d.verifications, 'inputs', i) }));
  const needTrace = d.needs.map((n) => ({ need: n.id, inputs: d.inputs.filter((i) => (i.data.needs ?? []).includes(n.id)).map((r) => r.id), validations: hit(d.validations, 'needs', n).map((r) => r.id), validated: passed(d.validations, 'needs', n) }));
  const label = (x) => `${c.get(x).number} "${c.get(x).title}"`;
  const reviewed = (phase) => { const r = d.reviews.filter((x) => x.data.phase === phase && ok(x)).at(-1); return !!r && r.data.decision !== 'Repeat review' && (r.data.issues ?? []).every((i) => i.closed === 'Yes'); };
  const drafts = (list) => list.filter((r) => !ok(r)).map((r) => `${r.number} is not approved yet`);
  const review = (phase) => (reviewed(phase) ? [] : [`${phase} design review must be approved with all issues closed`]);
  const gates = {
    planning: () => review('Planning'),
    inputs: () => [...(d.needs.length ? [] : ['At least one user need is needed']), ...(d.inputs.length ? [] : ['At least one design input is needed']), ...drafts(d.needs), ...drafts(d.inputs), ...needTrace.filter((n) => !n.inputs.length).map((n) => `User need ${label(n.need)} has no design input`), ...(d.risks.length ? [] : ['Risk analysis has not started']), ...review('Inputs')],
    outputs: () => [...drafts(d.inputs), ...drafts(d.outputs), ...trace.filter((t) => !t.outputs.length).map((t) => `Design input ${label(t.input)} has no approved output`), ...review('Outputs')],
    verification: () => [...drafts(d.inputs), ...drafts(d.outputs), ...trace.filter((t) => !t.outputs.length).map((t) => `Design input ${label(t.input)} has no approved output`), ...trace.filter((t) => !t.verified).map((t) => `Design input ${label(t.input)} has no passed verification`), ...review('Verification')],
    validation: () => [...gates.verification().filter((m) => !m.includes('review')), ...needTrace.filter((t) => !t.validated).map((t) => `User need ${label(t.need)} has no passed validation`), ...drafts(d.risks), ...review('Validation')],
    transfer: () => [...(d.transfers.some(ok) ? [] : ['Design transfer record must be approved']), ...review('Transfer')],
  };
  return { ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.map((r) => r.id)])), trace, needTrace, gate: (s) => gates[s]?.() ?? [] };
}

/* ---------- derived fields ---------- */
const money = (d) => { d.net = round(sum(d.lines ?? [], (l) => l.qty * l.price)); d.total = Math.round(d.net * (1 + (d.tax ?? 0) / 100) * 100) / 100; };
const total = (d) => { d.total = sum(d.lines ?? [], (l) => l.amount); };
const set = (d, k, v) => { if (Number.isFinite(v)) d[k] = round(v); else delete d[k]; };
export const derive = {
  invoice: money, supplier_bill: money, expense: total, budget: total,
  cost_of_quality(d) { d.total = sum(['prevention', 'appraisal', 'internal', 'external'], (k) => d[k]); set(d, 'pct', d.sales ? Math.round(d.total / d.sales * 10000) / 100 : NaN); },
  risk(d) { set(d, 'score', d.severity * d.probability); set(d, 'rpn', d.severity * d.probability * d.detection); set(d, 'r_score', d.r_severity * d.r_probability); },
  supplier_eval(d) { set(d, 'total', d.quality * 0.5 + d.delivery * 0.3 + d.service * 0.2); },
  inspection(d) {
    for (const t of d.tests ?? []) if (t.measured !== undefined && (t.min !== undefined || t.max !== undefined)) {
      const n = Number(t.measured);
      if (Number.isFinite(n)) t.result = (t.min === undefined || n >= t.min) && (t.max === undefined || n <= t.max) ? 'Pass' : 'Fail';
    }
  },
};

/* ---------- guards ---------- */
const need = (test, msg) => (c, r, fail) => { if (!test(r.data, c, r)) fail(msg); };
const allYes = (keys) => (c, r, fail) => { for (const k of keys) if (r.data[k] === 'No') fail(`A check is answered "No": resolve it first (${k.replace(/^[a-z]_/, '')})`); };
const refsApproved = (keys) => (c, r, fail) => { for (const k of keys) for (const id of r.data[k] ?? []) { const x = c.get(id); if (x.status !== 'approved') fail(`${x.number} must be approved and current`); } };
const gate = (c, r, fail) => designStatus(c, r.id).gate(r.status).forEach(fail);

export const guards = {
  // Management, HR
  'training.deliver': (c, r, fail) => {
    if (!r.data.course && !r.data.document) fail('Choose a course or a document');
    if (past(c.today, r.data.date)) fail('Training date is in the future');
    const own = c.get(r.data.employee).data.user === c.user.id;
    if (!own && !c.has('hr', 'member') && !c.has(c.get(r.data.employee).data.department, 'manager')) fail('Signed by the trainee, HR or the department manager');
  },
  'training.confirm': (c, r, fail) => { if (!yes(r.data.effective)) fail('Effectiveness is not "Yes"'); if (c.get(r.data.employee).data.user === c.user.id) fail('You cannot confirm your own training'); },
  // Marketing, commercial, tendering
  'promo.submit': (c, r, fail) => { r.data.claims.forEach((x) => { if (!yes(x.in_scope)) fail(`Claim "${x.claim}" is outside the approved intended use`); }); },
  'sales_order.accept': (c, r, fail) => {
    allYes(['r_defined', 'r_differences', 'r_regulatory', 'r_training', 'r_capability'])(c, r, fail);
    const cust = c.get(r.data.customer); if (cust.status !== 'active') fail('Customer is not active');
    for (const l of r.data.lines) {
      const it = c.get(l.item); if (it.status !== 'active') fail(`${it.title} is not active`);
      if (it.data.kind === 'Finished device' && !it.data.device) fail(`${it.title} has no medical device file`);
      else if (it.data.device && it.data.kind === 'Finished device' && !authorised(c, it.data.device, cust.data.market, c.today)) fail(`${it.title} has no valid market authorisation for ${cust.data.market}`);
    }
  },
  'sales_order.amend': (c, r, fail) => { if (c.pointing(r.id, 'dispatch', 'order').some((d) => d.status === 'posted')) fail('Goods were already dispatched. Close this order and raise a new one'); },
  'sales_order.cancel': (c, r, fail) => { if (c.pointing(r.id, 'dispatch', 'order').some((d) => d.status === 'posted')) fail('Goods were already dispatched'); },
  'customer_property.return': (c, r, fail) => { if (r.data.condition !== 'Good' && !r.data.reported) fail('Say how the customer was told about the loss or damage'); },
  'tender.go': allYes(['g_eligible', 'g_spec', 'g_capacity', 'g_margin']),
  'tender.submit': (c, r, fail) => {
    if (past(r.data.closes, c.today)) fail('The submission deadline has passed');
    for (const x of r.data.compliance) if (x.comply === 'Does not comply') fail(`Clause ${x.clause}: we do not comply`); else if (x.comply === 'Complies' && !x.evidence) fail(`Clause ${x.clause}: evidence is missing`);
    for (const x of r.data.checklist) if (!yes(x.ready)) fail(`${x.document} is not ready`);
    if (!authorised(c, r.data.device, r.data.market, c.today)) fail(`Device has no valid market authorisation for ${r.data.market}`);
  },
  // Accounts
  'invoice.issue': (c, r, fail) => {
    if (!(r.data.total > 0)) fail('Total must be above zero');
    if (r.data.dispatch) {
      if (c.pointing(r.data.dispatch, 'invoice', 'dispatch').some((i) => i.id !== r.id && ['issued', 'paid', 'written_off'].includes(i.status))) fail('This dispatch is already invoiced');
      if (c.get(c.get(r.data.dispatch).data.order).data.customer !== r.data.customer) fail('Customer differs from the dispatch');
    }
  },
  'receipt.complete': (c, r, fail) => { const i = c.get(r.data.invoice); if (i.status !== 'issued') fail('Invoice is not open'); if (round((i.data.paid ?? 0) + r.data.amount) > i.data.total) fail(`Only ${round(i.data.total - (i.data.paid ?? 0))} is outstanding`); },
  'credit_note.approve': (c, r, fail) => { const i = c.get(r.data.invoice); if (i.data.customer !== r.data.customer) fail('Customer differs from the invoice'); if (i.status !== 'issued') fail('Invoice is not open'); if (round((i.data.paid ?? 0) + r.data.amount) > i.data.total) fail('Credit is more than the outstanding amount'); },
  'supplier_bill.approve': (c, r, fail) => {
    const po = c.get(r.data.po), items = [...new Set(r.data.lines.map((l) => l.item))];
    if (po.data.supplier !== r.data.supplier) fail('Purchase order is for another supplier');
    if (c.pointing(r.data.supplier, 'supplier_bill', 'supplier').some((b) => b.id !== r.id && b.status !== 'void' && b.data.bill_no.toLowerCase() === r.data.bill_no.toLowerCase())) fail('This supplier bill number was already entered');
    for (const it of items) {
      const name = c.get(it).title, ordered = po.data.lines.filter((l) => l.item === it), got = lineSum(c, 'grn', po.id, 'po', 'posted', it), billed = lineSum(c, 'supplier_bill', po.id, 'po', ['approved', 'paid'], it), now = sum(r.data.lines.filter((l) => l.item === it), (l) => l.qty);
      if (!ordered.length) { fail(`${name} is not on the order`); continue; }
      if (round(billed + now) > got) fail(`${name}: billed ${round(billed + now)} but received ${got}`);
      const max = Math.max(...ordered.map((l) => l.price ?? 0)); if (r.data.lines.some((l) => l.item === it && l.price > max)) fail(`${name}: price is above the order price ${max}`);
    }
  },
  // Design
  'design_project.to_inputs': gate, 'design_project.to_outputs': gate, 'design_project.to_verification': gate, 'design_project.to_validation': gate, 'design_project.to_transfer': gate, 'design_project.close': gate,
  'design_output.submit': refsApproved(['inputs']), 'verification.submit': refsApproved(['inputs', 'outputs']), 'validation.submit': refsApproved(['needs']),
  'design_input.submit': refsApproved(['needs']),
  'design_review.submit': (c, r, fail) => {
    const p = c.get(r.data.project), ind = c.get(r.data.independent);
    if ((p.data.team ?? []).some((t) => t.employee === r.data.independent) || (ind.data.user && ind.data.user === p.data.owner)) fail('The independent reviewer is on the project team');
  },
  'risk.submit': (c, r, fail) => { if (r.data.r_score > r.data.score) fail('Residual risk is higher than the initial risk'); if (r.data.r_score >= RISK_HIGH && !r.data.benefit_risk) fail('Residual risk is high: a benefit-risk justification is needed'); if (yes(r.data.new_risks) && !r.data.benefit_risk) fail('Say which risk record covers the new risk (benefit-risk field)'); },
  'risk.approve': (c, r, fail) => { for (const v of r.data.verified_by ?? []) if (c.get(v).data.outcome === 'Fail') fail(`${c.get(v).number} failed, so the control is not proven`); },
  'design_transfer.submit': (c, r, fail) => { allYes(['c_outputs', 'c_capability', 'c_process', 'c_suppliers', 'c_training', 'c_inspection', 'c_service'])(c, r, fail); if (c.get(r.data.project).status !== 'transfer') fail('The project has not reached the transfer phase'); },
  'design_change.submit': (c, r, fail) => { if ((yes(r.data.verify) || yes(r.data.validate)) && empty(r.data.evidence)) fail('Verification or validation evidence is needed'); for (const e of r.data.evidence ?? []) if (c.get(e).status !== 'completed' || c.get(e).data.outcome !== 'Pass') fail(`${c.get(e).number} is not completed with a pass`); },
  'bom.submit': (c, r, fail) => {
    if (r.data.components.some((x) => x.item === r.data.item)) fail('An item cannot contain itself');
    if (r.data.purpose === 'Commercial') {
      if (!r.data.transfer && !r.data.legacy) fail('Link the approved design transfer, or justify a legacy product');
      const it = c.get(r.data.item);
      if (it.data.kind === 'Finished device' && !(it.data.device && c.current(it.data.device))) fail('The medical device file must be approved');
    }
  },
  // Regulatory, clinical
  'registration.activate': (c, r, fail) => { if (past(r.data.expires, c.today)) fail('The certificate has expired'); if (!c.current(r.data.device)) fail('The medical device file must be approved'); },
  'recall.close': (c, r, fail) => { for (const x of r.data.consignees) { const n = c.get(x.customer).title; if (!x.notified || !x.acknowledged) fail(`${n} has not been notified and acknowledged`); if ((x.accounted ?? 0) < x.qty) fail(`${n}: ${x.qty - (x.accounted ?? 0)} units not accounted for`); } },
  'clinical_investigation.start': (c, r, fail) => { for (const s of r.data.sites) if (!s.ethics) fail(`${s.site}: ethics approval date is missing`); },
  // Purchase, stores
  'supplier.approve': (c, r, fail) => { if (r.data.score < 60) fail('Evaluation score is under 60 %'); if (r.data.criticality === 'Critical' && !yes(r.data.agreement)) fail('A critical supplier needs a quality agreement'); if (past(r.data.next_eval, c.today)) fail('Next evaluation date is in the past'); if (past(r.data.cert_expiry, c.today)) fail('Supplier certificate has expired'); },
  'purchase_order.issue': (c, r, fail) => { const s = c.get(r.data.supplier); if (s.status !== 'approved') fail(`${s.title} is not an approved supplier`); if (past(s.data.next_eval, c.today)) fail(`${s.title} is overdue for re-evaluation`); if (r.data.c_change !== 'Yes' && s.data.criticality !== 'Minor') fail('A change notification clause is needed for this supplier'); },
  'purchase_order.cancel': (c, r, fail) => { if (c.pointing(r.id, 'grn', 'po').some((g) => g.status === 'posted')) fail('Goods were already received'); },
  'grn.post': (c, r, fail) => {
    const po = c.get(r.data.po); if (po.status !== 'issued') fail('Purchase order is not open');
    for (const it of new Set(r.data.lines.map((l) => l.item))) {
      const o = sum(po.data.lines.filter((l) => l.item === it), (l) => l.qty), g = round(lineSum(c, 'grn', po.id, 'po', 'posted', it) + sum(r.data.lines.filter((l) => l.item === it), (l) => l.qty));
      if (!o) fail(`${c.get(it).title} is not on the order`); else if (g > o) fail(`${c.get(it).title}: ${g} received against ${o} ordered`);
    }
    for (const l of r.data.lines) if (past(l.expiry, c.today)) fail(`${c.get(l.item).title} has expired`);
  },
  'material_issue.post': (c, r, fail) => {
    const wo = c.get(r.data.work_order), parts = c.get(wo.data.bom).data.components.map((x) => x.item);
    if (!['released', 'in_progress'].includes(wo.status)) fail('Work order is not on the floor');
    const back = r.data.direction !== 'Issue', net = back && issuedNet(c, wo.id);
    for (const l of r.data.lines) {
      const lot = c.get(l.lot);
      if (!parts.includes(lot.data.item)) fail(`${c.get(lot.data.item).title} is not in the device master record`);
      if (!back) { if (lot.status !== 'released') fail(`Lot ${lot.data.lot_no} is not released`); if (past(lot.data.expiry, c.today)) fail(`Lot ${lot.data.lot_no} has expired`); }
      else { const out = -c.db.get("SELECT coalesce(sum(qty),0) q FROM moves WHERE lot_id=? AND parent_id=?", lot.id, wo.id).q; if (sum(r.data.lines.filter((x) => x.lot === l.lot), (x) => x.qty) > round(out)) fail(`Only ${round(out)} of lot ${lot.data.lot_no} was issued to this order`); }
    }
  },
  'dispatch.post': (c, r, fail) => {
    const so = c.get(r.data.order), cust = c.get(so.data.customer); if (so.status !== 'accepted') fail('Sales order is not accepted'); if (cust.status !== 'active') fail('Customer is not active'); if (r.data.packaging !== 'Pass') fail('Packaging and label check did not pass');
    const by = {};
    for (const l of r.data.lines) {
      const lot = c.get(l.lot), it = c.get(lot.data.item); by[it.id] = round((by[it.id] ?? 0) + l.qty);
      if (lot.status !== 'released') fail(`Lot ${lot.data.lot_no} is not released`); if (past(lot.data.expiry, c.today)) fail(`Lot ${lot.data.lot_no} has expired`);
      if (it.data.kind === 'Finished device' && !authorised(c, it.data.device, cust.data.market, c.today)) fail(`${it.title} has no valid market authorisation for ${cust.data.market}`);
      const sn = serials(l.serials); if (sn.length && (sn.length !== l.qty || new Set(sn).size !== sn.length)) fail(`Lot ${lot.data.lot_no}: ${sn.length} serial numbers for ${l.qty} units`);
    }
    for (const [it, q] of Object.entries(by)) { const o = sum(so.data.lines.filter((l) => l.item === +it), (l) => l.qty), s = shipped(c, so.id, +it); if (round(s + q) > o) fail(`${c.get(+it).title}: ${round(s + q)} shipped against ${o} ordered`); }
  },
  'storage_log.complete': need((d) => yes(d.within) || d.action, 'Say what was done about the out-of-limit reading'),
  // Production
  'work_order.release': (c, r, fail) => {
    const bom = c.get(r.data.bom); if (bom.status !== 'approved') fail(`Device master record ${bom.number} rev ${bom.rev} is no longer current`);
    for (const s of bom.data.route) if (s.validation) { const v = c.current(s.validation); if (!v) fail(`Step ${s.step}: process validation is not approved`); else if (past(v.data.revalidate, c.today)) fail(`Step ${s.step}: process revalidation is overdue`); }
  },
  'work_order.start': (c, r, fail) => { if (!c.pointing(r.id, 'line_clearance', 'work_order').some((l) => l.status === 'completed')) fail('Line clearance has not been signed'); if (!issuedNet(c, r.id).some((x) => x.qty > 0)) fail('No material has been issued'); },
  'work_order.complete': (c, r, fail) => {
    const d = r.data, bom = c.get(d.bom), made = round(d.good + d.scrap), net = issuedNet(c, r.id);
    if (!(made > 0) || made > d.qty) fail(`Good plus scrap must be between 1 and the planned ${d.qty}`);
    if (!yes(d.labels)) fail('Labels are not reconciled'); if (past(c.today, d.made)) fail('Date of manufacture is in the future');
    for (const s of bom.data.route) if (!d.operations.some((o) => o.step === s.step && o.operation === s.operation)) fail(`Step ${s.step} ${s.operation} is missing`);
    for (const o of d.operations) {
      const n = `Step ${o.step}`; if (!o.operator || !o.date || !o.result) { fail(`${n}: operator, date and result are needed`); continue; }
      if (o.result !== 'Pass') fail(`${n} failed: raise a nonconformity or rework before completing`);
      const s = bom.data.route.find((x) => x.step === o.step), emp = c.get(o.operator);
      if (emp.status !== 'active') fail(`${n}: ${emp.title} is not an active employee`);
      if (s?.course && !competent(c, o.operator, s.course, o.date)) fail(`${n}: ${emp.title} is not trained for ${c.get(s.course).title}`);
      if (o.equipment) { const p = instrumentProblem(c, o.equipment, o.date); if (p) fail(`${n}: ${p}`); }
    }
    for (const x of bom.data.components) { const want = round(x.qty * made), got = net.find((i) => i.item === x.item)?.qty ?? 0; if (got < want) fail(`${c.get(x.item).title}: ${got} issued, ${want} needed`); }
  },
  'work_order.batch_release': (c, r, fail) => {
    const bom = c.get(r.data.bom), it = c.get(bom.data.item), lot = c.all('lot').find((l) => l.data.source === r.id);
    if (bom.data.purpose !== 'Commercial') fail('Pilot batches cannot be released for sale');
    if (it.data.kind === 'Finished device' && !(it.data.device && c.current(it.data.device))) fail('The medical device file is not approved');
    const ins = c.pointing(lot.id, 'inspection', 'lot').filter((i) => i.data.stage !== 'In-process' && i.status !== 'void'), last = ins.at(-1);
    const conceded = last?.status === 'rejected' && c.pointing(last.id, 'nc', 'source').some((n) => n.status === 'closed' && n.data.disposition === 'Use as is (concession)');
    if (ins.some((i) => i.status === 'draft') || !(last?.status === 'accepted' || conceded)) fail('Final inspection is not accepted');
    for (const n of new Set([...openNc(c, lot.id), ...openNc(c, r.id)].map((x) => x.number))) fail(`${n} is still open`);
    if (yes(it.data.sterile) && !c.pointing(r.id, 'sterilization', 'work_orders').some((s) => s.status === 'approved')) fail('No accepted sterilization batch covers this lot');
  },
  'work_order.cancel': (c, r, fail) => { if (issuedNet(c, r.id).some((x) => x.qty > 0)) fail('Return the issued material first'); },
  'line_clearance.complete': allYes(['c_previous', 'c_clean', 'c_documents', 'c_materials']),
  'process_validation.submit': need((d) => [d.iq, d.oq, d.pq].every((x) => x === 'Pass'), 'IQ, OQ and PQ must all pass'),
  'sterilization.submit': (c, r, fail) => { if (r.data.outcome !== 'Pass' || r.data.indicator !== 'Pass' || r.data.parameters.some((p) => p.result !== 'Pass')) fail('The cycle did not pass: raise a nonconformity'); const v = c.get(r.data.validation); if (v.data.kind !== 'Sterilization') fail('The linked validation is not a sterilization validation'); if (past(v.data.revalidate, r.data.date)) fail('Sterilization validation had expired'); },
  'environment.complete': need((d) => d.readings.every((x) => x.result === 'Pass') || d.action, 'Say what was done about the failed reading'),
  'rework.approve': (c, r, fail) => { const n = c.get(r.data.nc); if (n.data.lot !== r.data.lot) fail('Lot differs from the nonconformity'); if (n.status !== 'disposed' || n.data.disposition !== 'Rework') fail('The nonconformity has no approved rework disposition'); },
  // QC, maintenance
  'inspection_plan.submit': (c, r, fail) => { if (r.data.sampling.startsWith('AQL') && !r.data.aql) fail('Choose an AQL'); if (r.data.sampling === 'Fixed sample' && !r.data.fixed) fail('Enter the fixed sample size'); },
  'inspection.accept': (c, r, fail) => {
    const d = r.data, plan = d.plan && c.get(d.plan); if (past(c.today, d.date)) fail('Inspection date is in the future');
    for (const t of d.tests) { if (!t.result) fail(`${t.characteristic}: no result`); else if (t.result !== 'Pass') fail(`${t.characteristic} failed: reject the lot`); if (t.instrument) { const p = instrumentProblem(c, t.instrument, d.date); if (p) fail(p); } }
    if (plan) {
      for (const x of plan.data.characteristics) if (!d.tests.some((t) => t.characteristic === x.characteristic)) fail(`${x.characteristic} was not tested`);
      const s = sampleFor(plan, c.get(d.lot).data.qty ?? 1); if (d.sample < s.sample) fail(`Sample must be at least ${s.sample}`); if (d.defects > s.accept) fail(`${d.defects} defective units, the plan accepts ${s.accept}`);
    } else if (d.defects > 0) fail('Defective units found and no plan allows any');
  },
  'equipment.activate': (c, r, fail) => { if (!yes(r.data.calibrate)) return; if (!r.data.cal_months) fail('Calibration interval is missing'); if (!r.data.cal_due || past(r.data.cal_due, c.today)) fail('Record a valid calibration first'); },
  'calibration.complete': (c, r, fail) => { if (r.data.points.some((p) => p.result === 'Fail') !== (r.data.outcome === 'Fail')) fail('Outcome does not match the point results'); if (r.data.outcome === 'Fail' && !r.data.impact) fail('Assess the validity of earlier results'); if (past(c.today, r.data.date)) fail('Date is in the future'); if (yes(c.get(r.data.equipment).data.calibrate) && !c.get(r.data.equipment).data.cal_months) fail('The instrument has no calibration interval'); },
  // QMS
  'change_request.close': (c, r, fail) => { for (const t of r.data.tasks) if (!yes(t.done)) fail(`Task "${t.task}" is not done`); },
  'nc.dispose': (c, r, fail) => {
    const d = r.data; if (d.lot && d.disposition === 'No product affected') fail('A lot is linked, so choose what happens to it'); if (!d.lot && d.disposition !== 'No product affected') fail('No lot is linked to this disposition');
    if (d.lot && d.qty > (c.get(d.lot).data.qty ?? 0)) fail('Affected quantity is more than the stock on hand');
  },
  'nc.close': (c, r, fail) => {
    if (r.data.disposition !== 'Rework') return;
    const rw = c.pointing(r.id, 'rework', 'nc').filter((x) => x.status === 'completed').at(-1); if (!rw) { fail('Rework is not completed'); return; }
    if (!c.pointing(rw.id, 'inspection', 'source').some((i) => i.status === 'accepted')) fail('Re-inspection after rework is not accepted');
  },
  'capa.implemented': (c, r, fail) => { r.data.actions.forEach((a) => { if (!a.done || !a.evidence) fail(`Action "${a.action}" needs a done date and evidence`); }); },
  'capa.close': (c, r, fail) => { if (!yes(r.data.effective)) fail('Not effective: send it back to investigation'); if (c.today < r.data.check_on) fail(`The effectiveness check is planned for ${r.data.check_on}`); },
  'audit.start': (c, r, fail) => {
    if (r.data.kind === 'Internal') { if (!r.data.department) fail('Choose the audited department'); else { if (c.deptsOf(r.data.lead)[r.data.department]) fail('The lead auditor belongs to the audited department'); } }
    if (r.data.kind === 'Supplier' && !r.data.supplier) fail('Choose the supplier');
  },
  'audit.report': (c, r, fail) => { if (c.user.id !== r.data.lead) fail('The lead auditor signs the report'); },
  'audit.close': (c, r, fail) => { for (const x of c.pointing(r.id, 'capa', 'sources')) if (!['closed', 'void'].includes(x.status)) fail(`${x.number} is still open`); },
  'complaint.assess': (c, r, fail) => { const d = r.data; if (!yes(d.investigate) && !d.no_investigation) fail('Say why no investigation is needed'); if (['Serious injury', 'Death'].includes(d.harm) && !yes(d.reportable) && !c.has('regulatory', 'manager')) fail('Only the regulatory manager can decide that serious harm is not reportable'); },
  'complaint.close': (c, r, fail) => {
    const d = r.data; if (yes(d.investigate) && (!d.investigation || !d.cause)) fail('Investigation and cause are needed');
    if (yes(d.reportable)) { const v = c.pointing(r.id, 'vigilance', 'complaint'); if (!v.length || v.some((x) => x.status === 'draft')) fail('The vigilance report has not been sent'); }
  },
  // Service, application support
  'installation.complete': (c, r, fail) => { for (const x of r.data.checks) if (x.result !== 'Pass') fail(`Check "${x.check}" did not pass`); },
  'service_request.complete': (c, r, fail) => { if (r.data.test !== 'Pass') fail('The unit did not pass its safety and function test'); for (const p of r.data.parts ?? []) if (c.get(p.lot).status !== 'released' || past(c.get(p.lot).data.expiry, c.today)) fail(`Part lot ${c.get(p.lot).data.lot_no} cannot be used`); },
  'rma.submit': (c, r, fail) => { if (r.data.decontaminated === 'No') fail('Decontaminate the product first'); },
  'demo_unit.loan': (c, r, fail) => { if (!yes(r.data.decontaminated)) fail('Decontaminate the unit first'); if (!yes(r.data.checked)) fail('The safety check has not passed'); if (r.data.return_due < r.data.loaned) fail('Return date is before the loan date'); },
  'it_system.activate': (c, r, fail) => { if (yes(r.data.qms_use) && !(r.data.validation && c.current(r.data.validation))) fail('Software used in the QMS must be validated first'); },
};

/* ---------- effects ---------- */
export const serials = (s) => (s ?? '').split(/[\s,;]+/).filter(Boolean);
const shipped = (c, so, item) => sum(c.pointing(so, 'dispatch', 'order').filter((d) => d.status === 'posted').flatMap((d) => d.data.lines).filter((l) => c.get(l.lot).data.item === item), (l) => l.qty);
const credit = (c, invoice, amount) => { const i = c.get(invoice), paid = round((i.data.paid ?? 0) + amount); c.patch(invoice, { paid }); if (paid >= i.data.total) c.setStatus(invoice, 'paid', 'Settled in full'); };
const complaintFrom = (pick) => (c, r) => { if (yes(r.data.is_complaint)) raiseComplaint(c, { ...pick(r.data, c), source: r.id }); };

export const effects = {
  'page.finalise': (c, r) => { if (r.supersedes) c.setStatus(r.supersedes, 'superseded', `Replaced by revision ${r.rev}`); },
  'mgmt_review.approve': (c, r) => { for (const a of r.data.actions ?? []) c.create('action_item', { title: a.action, owner: a.who, due: a.due, source: r.id }); },
  'employee.activate': (c, r) => {
    for (const k of c.current(r.data.job)?.data.courses ?? []) if (!competent(c, r.id, k, c.today)) assignTraining(c, r.id, { course: k });
    for (const d of c.all('document', 'approved')) if (d.data.train?.includes(r.data.department)) assignTraining(c, r.id, { document: d.id });
  },
  'training.confirm': (c, r) => { const m = r.data.course && c.get(r.data.course).data.validity; if (m) c.patch(r.id, { expires: addMonths(r.data.date, m) }); },
  'training.fail': (c, r) => assignTraining(c, r.data.employee, { course: r.data.course, document: r.data.document }),
  'document.approve': (c, r) => { if (r.data.train) for (const e of c.all('employee', 'active')) if (r.data.train.includes(e.data.department)) assignTraining(c, e.id, { document: r.id }); },
  'feedback.complete': complaintFrom((d) => ({ summary: d.summary, customer: d.customer, description: d.detail })),
  'app_ticket.complete': complaintFrom((d) => ({ summary: d.question, customer: d.customer, description: `${d.question}\n${d.complaint_reason}` })),
  'receipt.complete': (c, r) => credit(c, r.data.invoice, r.data.amount), 'credit_note.approve': (c, r) => credit(c, r.data.invoice, r.data.amount),
  'supplier_eval.approve': (c, r) => { c.patch(r.data.supplier, { score: r.data.total, next_eval: r.data.next_eval }, `Re-evaluation ${r.number}`); if (r.data.decision === 'Suspend') c.setStatus(r.data.supplier, 'suspended', `Re-evaluation ${r.number}`); },
  'grn.post': (c, r) => {
    r.data.lines.forEach((l, i) => {
      const lot = c.create('lot', { item: l.item, lot_no: `${r.number}-${i + 1}`, supplier_lot: l.supplier_lot, expiry: l.expiry, location: l.location, source: r.id });
      c.move(lot.id, l.qty, 'receipt', r.id); openInspection(c, lot.id, 'Incoming', r.id);
    });
    const po = c.get(r.data.po), items = [...new Set(po.data.lines.map((l) => l.item))];
    if (items.every((it) => lineSum(c, 'grn', po.id, 'po', 'posted', it) >= sum(po.data.lines.filter((l) => l.item === it), (l) => l.qty))) c.setStatus(po.id, 'received', 'Fully received');
  },
  'material_issue.post': (c, r) => { const out = r.data.direction === 'Issue'; for (const l of r.data.lines) c.move(l.lot, out ? -l.qty : l.qty, out ? 'issue' : 'return to stock', r.id, r.data.work_order); },
  'stock_adjust.approve': (c, r) => { const diff = round(r.data.counted - (c.get(r.data.lot).data.qty ?? 0)); if (diff) c.move(r.data.lot, diff, 'adjustment', r.id); },
  'dispatch.post': (c, r) => {
    const so = c.get(r.data.order);
    for (const l of r.data.lines) {
      c.move(l.lot, -l.qty, 'dispatch', r.id, r.id); const lot = c.get(l.lot);
      for (const serial of serials(l.serials)) c.create('unit', { serial, item: lot.data.item, lot: l.lot, customer: so.data.customer, dispatch: r.id });
    }
    if ([...new Set(so.data.lines.map((l) => l.item))].every((it) => shipped(c, so.id, it) >= sum(so.data.lines.filter((l) => l.item === it), (l) => l.qty))) c.setStatus(so.id, 'fulfilled', 'Fully dispatched');
  },
  'work_order.release': (c, r) => { c.patch(r.id, { operations: c.get(r.data.bom).data.route.map(({ step, operation, course, validation }) => ({ step, operation, course, validation })) }); },
  'work_order.complete': (c, r) => {
    if (!r.data.good) { c.setStatus(r.id, 'rejected', 'No good units'); return; }
    const bom = c.get(r.data.bom), life = bom.data.shelf_life;
    const lot = c.create('lot', { item: bom.data.item, lot_no: r.data.lot_no, expiry: life && addMonths(r.data.made, life), location: 'Finished goods quarantine', source: r.id });
    c.move(lot.id, r.data.good, 'production', r.id); openInspection(c, lot.id, 'Final', r.id);
  },
  'work_order.batch_release': (c, r) => { const { id } = c.all('lot').find((l) => l.data.source === r.id); c.patch(id, { location: 'Finished goods store' }, `Batch release ${r.number}`); settleLot(c, id, `Batch release ${r.number}`); },
  'work_order.reject': (c, r) => c.setStatus(c.all('lot').find((l) => l.data.source === r.id).id, 'rejected', `Batch rejected ${r.number}`),
  'rework.complete': (c, r) => { openInspection(c, r.data.lot, 'Re-inspection', r.id); },
  'inspection.accept': (c, r) => { if (r.data.stage !== 'In-process') settleLot(c, r.data.lot, `Inspection ${r.number} accepted`); },
  'inspection.reject': (c, r, comment) => {
    raiseNc(c, { title: `Failed ${r.data.stage.toLowerCase()} inspection: ${c.get(r.data.lot).title}`, origin: { Incoming: 'Incoming', 'In-process': 'In-process' }[r.data.stage] ?? 'Final', lot: r.data.lot, source: r.id, description: comment });
    settleLot(c, r.data.lot, `Inspection ${r.number} rejected`);
  },
  'inspection.void': (c, r) => settleLot(c, r.data.lot, `Inspection ${r.number} voided`),
  'calibration.complete': (c, r) => {
    const e = c.get(r.data.equipment);
    if (yes(r.data.usable)) { if (e.data.cal_months) c.patch(e.id, { cal_due: addMonths(r.data.date, e.data.cal_months) }, r.number); } else if (e.status === 'active') c.setStatus(e.id, 'out', `Calibration ${r.number}`);
    if (r.data.outcome === 'Fail') raiseNc(c, { title: `Out of tolerance: ${e.title}`, origin: 'Calibration', source: r.id, description: r.data.impact, containment: 'Instrument adjusted or taken out of service.' });
  },
  'maintenance_order.complete': (c, r) => { const e = c.get(r.data.equipment); if (r.data.kind === 'Preventive' && e.data.pm_months) c.patch(e.id, { pm_due: addMonths(r.data.done, e.data.pm_months) }, r.number); if (yes(r.data.requalify) && e.status === 'active') c.setStatus(e.id, 'out', `${r.number}: requalification needed`); },
  'nc.raise': (c, r) => { if (r.data.lot) settleLot(c, r.data.lot, `${r.number} raised`); },
  'nc.dispose': (c, r) => { if (yes(r.data.capa_needed) && !r.data.capa) { const k = c.create('capa', { title: r.title, kind: 'Corrective', sources: [r.id], statement: r.data.description, risk: { Critical: 'High', Major: 'Medium', Minor: 'Low' }[r.data.severity], owner: c.user.id, due: addDays(c.today, c.settings.capaDays) }); c.patch(r.id, { capa: k.id }); } },
  'nc.close': (c, r) => {
    const { lot, disposition, qty } = r.data; if (!lot) return;
    if (['Scrap', 'Return to supplier'].includes(disposition)) { const q = Math.min(qty ?? Infinity, c.get(lot).data.qty ?? 0); if (q > 0) c.move(lot, -q, disposition === 'Scrap' ? 'scrap' : 'return to supplier', r.id); if (!c.get(lot).data.qty) { c.setStatus(lot, 'rejected', `${r.number}: ${disposition}`); return; } }
    settleLot(c, lot, `${r.number} closed: ${disposition}`);
  },
  'audit.report': (c, r) => {
    const boss = c.managersOf(r.data.kind === 'Supplier' ? 'purchase' : r.data.department)[0]?.id ?? r.data.lead;
    for (const f of r.data.findings ?? []) if (['Major', 'Minor'].includes(f.grade)) c.create('capa', { title: `${f.clause}: ${f.finding}`.slice(0, 480), kind: 'Corrective', sources: [r.id], statement: `Audit finding (${f.grade}) against ${f.clause}: ${f.finding}`, risk: f.grade === 'Major' ? 'High' : 'Medium', owner: boss, due: addDays(c.today, f.grade === 'Major' ? 30 : 60) });
  },
  'complaint.assess': (c, r) => { if (yes(r.data.reportable) && !c.pointing(r.id, 'vigilance', 'complaint').length) c.create('vigilance', { title: r.title, complaint: r.id, aware: r.data.received, description: r.data.description, market: r.data.customer && c.get(r.data.customer).data.market, severity: { Death: 'Death', 'Serious injury': 'Serious deterioration' }[r.data.harm] }); },
  'recall.start': (c, r) => { for (const l of r.data.lots) settleLot(c, l, `${r.number} started`); },
  'recall.close': (c, r) => { for (const l of r.data.lots) c.setStatus(l, 'rejected', `${r.number} closed`); },
  'installation.complete': (c, r) => { c.patch(r.data.unit, { next_service: r.data.next_service }); c.setStatus(r.data.unit, 'installed', r.number); },
  'service_request.complete': (c, r) => {
    for (const p of r.data.parts ?? []) c.move(p.lot, -p.qty, 'service', r.id, r.id);
    const u = c.get(r.data.unit); if (r.data.next_service) c.patch(u.id, { next_service: r.data.next_service });
    if (yes(r.data.is_complaint)) raiseComplaint(c, { summary: r.data.problem, customer: u.data.customer, item: u.data.item, lot: u.data.lot, serial: u.data.serial, source: r.id, description: `${r.data.problem}\n${r.data.findings}` });
  },
  'demo_unit.receive': (c, r) => c.patch(r.id, { customer: null, loaned: null, return_due: null, decontaminated: 'No', checked: 'No' }),
  'security_incident.complete': (c, r) => { if (yes(r.data.patient_safety)) raiseComplaint(c, { summary: r.title, description: r.data.description, harm: 'Could have caused harm', source: r.id }); },
};

/* ---------- one-click tools ---------- */
const DOC_TEMPLATES = {
  'Quality manual': '# 1 Scope of the QMS\nState the products, sites and activities covered.\n# 2 Exclusions and non-applicable clauses\nList each one with its justification.\n# 3 Organisation and responsibilities\n# 4 Process map\nDescribe how the processes interact.\n# 5 Structure of the documentation\n# 6 Documented procedures\n- Reference each procedure by its code\n',
  'Procedure (SOP)': '# 1 Purpose\n# 2 Scope\n# 3 Definitions\n# 4 Responsibilities\n- Role: what they do\n# 5 Procedure\n1. First step, who does it and what is recorded\n2. Next step\n# 6 Risks and controls\n# 7 Records\n- Record, where it is kept, retention period\n# 8 References\n',
  'Work instruction': '# 1 Purpose\n# 2 Safety and cleanliness\n# 3 Tools, equipment and materials\n- Item and identification\n# 4 Steps\n1. Do this. Limit:\n2. Check this. Limit:\n# 5 Acceptance criteria\n# 6 If something is wrong\nStop, segregate the parts and raise a nonconformity.\n# 7 Records\n',
  'Form / template': '# Form title\n- Field and how to fill it\n# Completed by\n# Reviewed by\n',
  Specification: '# 1 Product and revision\n# 2 Requirements\n- Characteristic, nominal, tolerance, method\n# 3 Packaging, labelling and storage\n# 4 Acceptance\n',
  'External document': '# Source and edition\n# Where it applies\n# How updates are checked\n',
};
export const tools = {
  'document.template': (c, r) => (r.data.content ? {} : { content: toBlocks(DOC_TEMPLATES[r.data.level] ?? DOC_TEMPLATES['Procedure (SOP)']) }),
  'mgmt_review.compile': (c, r) => mgmtInputs(c, r),
  'data_analysis.analyse': (c) => analysisInputs(c),
  'supplier_eval.score': (c, r) => {
    const pos = c.pointing(r.data.supplier, 'purchase_order', 'supplier'), grns = pos.flatMap((p) => c.pointing(p.id, 'grn', 'po').filter((g) => g.status === 'posted').map((g) => ({ g, due: p.data.due })));
    const ins = grns.flatMap(({ g }) => c.pointing(g.id, 'inspection', 'source')).filter((i) => ['accepted', 'rejected'].includes(i.status)), pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : undefined);
    const quality = pct(ins.filter((i) => i.status === 'accepted').length, ins.length), delivery = pct(grns.filter((x) => x.g.data.date <= x.due).length, grns.length);
    return { ...(quality !== undefined && { quality }), ...(delivery !== undefined && { delivery }), comments: `${ins.length} lots inspected, ${grns.length} receipts.${r.data.comments ? `\n${r.data.comments}` : ''}` };
  },
  'recall.consignees': (c, r) => {
    const out = {};
    for (const l of r.data.lots) for (const s of traceForward(c, l).shipments) { const k = `${s.customer}/${s.lot}`; out[k] ??= { customer: s.customer, lot: s.lot, qty: 0 }; out[k].qty = round(out[k].qty + s.qty); }
    return { consignees: Object.values(out) };
  },
  'material_issue.fefo': (c, r) => {
    const wo = c.get(r.data.work_order), bom = c.get(wo.data.bom), net = issuedNet(c, wo.id), lines = [];
    for (const x of bom.data.components) {
      let want = round(x.qty * wo.data.qty - (net.find((n) => n.item === x.item)?.qty ?? 0));
      for (const l of c.pointing(x.item, 'lot', 'item').filter((k) => k.status === 'released' && k.data.qty > 0 && !past(k.data.expiry, c.today)).sort((a, b) => (a.data.expiry ?? '9999').localeCompare(b.data.expiry ?? '9999') || a.id - b.id)) { if (want <= 0) break; const qty = Math.min(want, l.data.qty); lines.push({ lot: l.id, qty }); want = round(want - qty); }
    }
    return { direction: 'Issue', ...(lines.length && { lines }) };
  },
  'production_plan.demand': (c) => {
    const need = {}; for (const so of c.all('sales_order', 'accepted')) for (const l of so.data.lines) need[l.item] = round((need[l.item] ?? 0) + l.qty);
    for (const so of c.all('sales_order', 'accepted')) for (const it of new Set(so.data.lines.map((l) => l.item))) need[it] = round(need[it] - shipped(c, so.id, it));
    return { demand: Object.entries(need).map(([it, q]) => ({ item: +it, qty: round(q - sum(c.pointing(+it, 'lot', 'item').filter((l) => l.status === 'released'), (l) => l.data.qty)) })).filter((x) => x.qty > 0) };
  },
  'production_plan.mrp': (c, r) => {
    const need = {}, explode = (item, qty, path) => {
      const bom = c.pointing(item, 'bom', 'item').filter((b) => b.status === 'approved' && b.data.purpose === 'Commercial').at(-1);
      if (!bom || path.includes(item)) { need[item] = round((need[item] ?? 0) + qty); return; }
      for (const x of bom.data.components) explode(x.item, x.qty * qty, [...path, item]);
    };
    for (const d of r.data.demand ?? []) explode(d.item, d.qty, []);
    return { materials: Object.entries(need).map(([k, n]) => {
      const item = +k, lots = c.pointing(item, 'lot', 'item'), stock = sum(lots.filter((l) => l.status === 'released' && !past(l.data.expiry, c.today)), (l) => l.data.qty);
      const onOrder = sum(c.all('purchase_order', 'issued').flatMap((p) => p.data.lines.filter((l) => l.item === item).map((l) => l.qty)).concat(c.all('purchase_order', 'issued').map((p) => -lineSum(c, 'grn', p.id, 'po', 'posted', item))));
      const incoming = round(Math.max(0, onOrder) + sum(lots.filter((l) => l.status === 'quarantine'), (l) => l.data.qty));
      return { item, need: n, stock, incoming, shortage: round(Math.max(0, n - stock - incoming)) };
    }) };
  },
  'invoice.from_dispatch': (c, r) => {
    if (!r.data.dispatch) return {};
    const d = c.get(r.data.dispatch), so = c.get(d.data.order);
    return { customer: so.data.customer, lines: d.data.lines.map((l) => { const lot = c.get(l.lot), it = c.get(lot.data.item); return { description: `${it.title}, lot ${lot.data.lot_no}`, qty: l.qty, price: so.data.lines.find((x) => x.item === it.id)?.price ?? 0 }; }) };
  },
};
