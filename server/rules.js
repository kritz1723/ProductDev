// Cross-department rules. `guards` stop a step and say why; `effects` carry its consequences to other departments.
import { toBlocks } from '../shared/sheet.js';
import { addDays, addMonths, sum, round } from './util.js';
import { allYes, authorised, competent, lineSum, past, yes } from '../shared/checks.js';
import { mgmtInputs, analysisInputs, traceForward } from './reports.js';
// Departments that already live in their own folder bring their own rules.
import * as design from '../modules/design/rules.js';
import * as qms from '../modules/qms/rules.js';
import * as production from '../modules/production/rules.js';
import * as qc from '../modules/qc/rules.js';
import * as maintenance from '../modules/maintenance/rules.js';
import * as purchase from '../modules/purchase/rules.js';
import * as stores from '../modules/stores/rules.js';
import { MODULES } from './modules/index.js';


/* ---------- shared logic ---------- */
const { settleLot } = qc;
const raiseComplaint = (c, d) => c.create('complaint', { received: c.today, harm: 'Unknown', due: addDays(c.today, c.settings.complaintDays), ...d }, { note: 'Raised by the system from a field report' });
const assignTraining = (c, emp, d) => {
  const dup = c.pointing(emp, 'training', 'employee').some((t) => ['assigned', 'delivered'].includes(t.status) && ((d.course && t.data.course === d.course) || (d.document && t.data.document === d.document)));
  if (!dup) c.create('training', { employee: emp, due: addDays(c.today, 30), ...d });
};

/* ---------- derived fields ---------- */
const money = (d) => { d.net = round(sum(d.lines ?? [], (l) => l.qty * l.price)); d.total = Math.round(d.net * (1 + (d.tax ?? 0) / 100) * 100) / 100; };
const total = (d) => { d.total = sum(d.lines ?? [], (l) => l.amount); };
const set = (d, k, v) => { if (Number.isFinite(v)) d[k] = round(v); else delete d[k]; };
export const derive = {
  invoice: money, supplier_bill: money, expense: total, budget: total,
  cost_of_quality(d) { d.total = sum(['prevention', 'appraisal', 'internal', 'external'], (k) => d[k]); set(d, 'pct', d.sales ? Math.round(d.total / d.sales * 10000) / 100 : NaN); },
  ...design.derive, ...qms.derive, ...production.derive, ...qc.derive, ...maintenance.derive, ...purchase.derive, ...stores.derive,
};

/* ---------- guards ---------- */
const refsApproved = (keys) => (c, r, fail) => { for (const k of keys) for (const id of r.data[k] ?? []) { const x = c.get(id); if (x.status !== 'approved') fail(`${x.number} must be approved and current`); } };

export const guards = {
  ...design.guards, ...qms.guards, ...production.guards, ...qc.guards, ...maintenance.guards, ...purchase.guards, ...stores.guards,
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
  // Regulatory, clinical
  'registration.activate': (c, r, fail) => { if (past(r.data.expires, c.today)) fail('The certificate has expired'); if (!c.current(r.data.device)) fail('The medical device file must be approved'); },
  'recall.close': (c, r, fail) => { for (const x of r.data.consignees) { const n = c.get(x.customer).title; if (!x.notified || !x.acknowledged) fail(`${n} has not been notified and acknowledged`); if ((x.accounted ?? 0) < x.qty) fail(`${n}: ${x.qty - (x.accounted ?? 0)} units not accounted for`); } },
  'clinical_investigation.start': (c, r, fail) => { for (const s of r.data.sites) if (!s.ethics) fail(`${s.site}: ethics approval date is missing`); },
  // Service, application support
  'installation.complete': (c, r, fail) => { for (const x of r.data.checks) if (x.result !== 'Pass') fail(`Check "${x.check}" did not pass`); },
  'service_request.complete': (c, r, fail) => { if (r.data.test !== 'Pass') fail('The unit did not pass its safety and function test'); for (const p of r.data.parts ?? []) if (c.get(p.lot).status !== 'released' || past(c.get(p.lot).data.expiry, c.today)) fail(`Part lot ${c.get(p.lot).data.lot_no} cannot be used`); },
  'rma.submit': (c, r, fail) => { if (r.data.decontaminated === 'No') fail('Decontaminate the product first'); },
  'demo_unit.loan': (c, r, fail) => { if (!yes(r.data.decontaminated)) fail('Decontaminate the unit first'); if (!yes(r.data.checked)) fail('The safety check has not passed'); if (r.data.return_due < r.data.loaned) fail('Return date is before the loan date'); },
  'it_system.activate': (c, r, fail) => { if (yes(r.data.qms_use) && !(r.data.validation && c.current(r.data.validation))) fail('Software used in the QMS must be validated first'); },
};

/* ---------- effects ---------- */
const credit = (c, invoice, amount) => { const i = c.get(invoice), paid = round((i.data.paid ?? 0) + amount); c.patch(invoice, { paid }); if (paid >= i.data.total) c.setStatus(invoice, 'paid', 'Settled in full'); };
const complaintFrom = (pick) => (c, r) => { if (yes(r.data.is_complaint)) raiseComplaint(c, { ...pick(r.data, c), source: r.id }); };

export const effects = {
  ...design.effects, ...qms.effects, ...production.effects, ...qc.effects, ...maintenance.effects, ...purchase.effects, ...stores.effects,
  'page.finalise': (c, r) => { if (r.supersedes) c.setStatus(r.supersedes, 'superseded', `Replaced by revision ${r.rev}`); },
  'mgmt_review.approve': (c, r) => { for (const a of r.data.actions ?? []) c.create('action_item', { title: a.action, owner: a.who, due: a.due, source: r.id }); },
  'employee.activate': (c, r) => {
    for (const k of c.current(r.data.job)?.data.courses ?? []) if (!competent(c, r.id, k, c.today)) assignTraining(c, r.id, { course: k });
    for (const d of c.all('document', 'approved')) if (d.data.train?.includes(r.data.department)) assignTraining(c, r.id, { document: d.id });
  },
  'training.confirm': (c, r) => { const m = r.data.course && c.get(r.data.course).data.validity; if (m) c.patch(r.id, { expires: addMonths(r.data.date, m) }); },
  'training.fail': (c, r) => assignTraining(c, r.data.employee, { course: r.data.course, document: r.data.document }),
  'document.approve': (c, r) => { qms.effects['document.approve'](c, r); if (r.data.train) for (const e of c.all('employee', 'active')) if (r.data.train.includes(e.data.department)) assignTraining(c, e.id, { document: r.id }); },
  'feedback.complete': complaintFrom((d) => ({ summary: d.summary, customer: d.customer, description: d.detail })),
  'app_ticket.complete': complaintFrom((d) => ({ summary: d.question, customer: d.customer, description: `${d.question}\n${d.complaint_reason}` })),
  'receipt.complete': (c, r) => credit(c, r.data.invoice, r.data.amount), 'credit_note.approve': (c, r) => credit(c, r.data.invoice, r.data.amount),
  'nc.raise': (c, r) => { if (r.data.lot) settleLot(c, r.data.lot, `${r.number} raised`); },
  'nc.dispose': (c, r) => { if (yes(r.data.capa_needed) && !r.data.capa) { const k = c.create('capa', { title: r.title, kind: 'Corrective', sources: [r.id], ...(r.data.severity === 'Critical' && { method: '8D' }), statement: r.data.description, risk: { Critical: 'High', Major: 'Medium', Minor: 'Low' }[r.data.severity], owner: c.user.id, due: addDays(c.today, c.settings.capaDays) }); c.patch(r.id, { capa: k.id }); } purchase.openScar(c, r); },
  'nc.close': (c, r) => {
    const { lot, disposition, qty } = r.data; if (!lot) return;
    if (['Scrap', 'Return to supplier'].includes(disposition)) { const q = Math.min(qty ?? Infinity, c.get(lot).data.qty ?? 0); if (q > 0) c.move(lot, -q, disposition === 'Scrap' ? 'scrap' : 'return to supplier', r.id); if (!c.get(lot).data.qty) { c.setStatus(lot, 'rejected', `${r.number}: ${disposition}`); return; } }
    settleLot(c, lot, `${r.number} closed: ${disposition}`);
  },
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
  ...design.tools, ...qms.tools, ...production.tools, ...qc.tools, ...maintenance.tools, ...purchase.tools, ...stores.tools,
  'audit_program.suggest': (c, r) => qms.tools['audit_program.suggest'](c, r, { departments: MODULES.map((m) => ({ key: m.key, name: m.name, clauses: [...new Set(Object.values(m.types).flatMap((t) => t.clauses))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) })) }),
  'document.template': (c, r) => (r.data.content ? {} : { content: toBlocks(DOC_TEMPLATES[r.data.level] ?? DOC_TEMPLATES['Procedure (SOP)']) }),
  'mgmt_review.compile': (c, r) => mgmtInputs(c, r),
  'data_analysis.analyse': (c) => analysisInputs(c),
  'recall.consignees': (c, r) => {
    const out = {};
    for (const l of r.data.lots) for (const s of traceForward(c, l).shipments) { const k = `${s.customer}/${s.lot}`; out[k] ??= { customer: s.customer, lot: s.lot, qty: 0 }; out[k].qty = round(out[k].qty + s.qty); }
    return { consignees: Object.values(out) };
  },
  'invoice.from_dispatch': (c, r) => {
    if (!r.data.dispatch) return {};
    const d = c.get(r.data.dispatch), so = c.get(d.data.order);
    return { customer: so.data.customer, lines: d.data.lines.map((l) => { const lot = c.get(l.lot), it = c.get(lot.data.item); return { description: `${it.title}, lot ${lot.data.lot_no}`, qty: l.qty, price: so.data.lines.find((x) => x.item === it.id)?.price ?? 0 }; }) };
  },
};
