// Guided workflows of the demo: chains of work across departments, each step done by the right person.
// Steps are data, so the screen can explain them, a visitor can do them by hand, and the tests can run them all.
import { addDays, today } from '../shared/calc.js';
import { toBlocks } from '../shared/sheet.js';
import { pickForSale, pickForWork } from '../modules/stores/logic.js';
import { CHANGE_Q } from '../modules/regulatory/sets.js';

export const PASSWORD = 'demo-password-1';
const A = 'author', B = 'approver', O = 'operator', I = 'inspector';
/** make: a new record. on + act: a workflow step on a record of this run. fill: what is entered before that step. */
const make = (by, type, text, data) => ({ by, type, text, data }), act = (by, on, action, text, fill) => ({ by, on, action, text, fill }), enter = (by, on, text, fill) => ({ by, on, text, fill });
const send = (on, text) => act(A, on, 'submit', text), approve = (on, text) => act(B, on, 'approve', text);
const readings = (t, x) => (t.min === undefined && t.max === undefined ? 'Conforms' : Array.from({ length: 5 }, (_, i) => +(((t.min ?? 0) + (t.max ?? 1)) / 2 + (i - 2) * ((t.max ?? 1) - (t.min ?? 0)) * 0.03).toFixed(3)).join(' '));
const tested = (serial) => (x, r) => ({ date: x.today, defects: 0, tests: r.data.tests.map((t) => ({ ...t, instrument: t.min !== undefined || t.max !== undefined ? x.tool(serial).id : undefined, measured: readings(t), result: 'Pass' })) });
const inspectionOf = (from) => (x) => { const r = x.made(from); return r && x.e.pointing(r.id, 'inspection', from === 'grn' ? 'source' : 'lot')[0]; };
const batch = (x) => { const w = x.made('work_order'); return w && x.e.pointing(w.id, 'lot', 'source')[0]; };

export const FLOWS = [
  { id: 'document', title: 'Write and approve a document', about: 'A work instruction is written, approved by a second person and trained. Quality and Human Resources work on the same record chain.', steps: [
    make(A, 'document', 'Write the work instruction', (x) => ({ title: 'Handling of returned pumps', code: `WI-${50 + x.e.all('document').length}`, level: 'Work instruction', department: 'service', clauses: ['8.3.1'], purpose: 'Keeps returned pumps apart from good stock until they are clean and checked.', content: toBlocks('# 1 Purpose\nReturned pumps can be dirty or faulty. This instruction keeps them away from good stock.\n# 2 Procedure\n1. Put the pump in the red box and write the serial number on the tag.\n2. Clean the pump as the manual describes.\n3. Open a service request before the pump goes to the workshop.'), change_summary: 'First issue', train: ['qa'], review_by: x.day(700) })),
    send('document', 'Send it for review'), approve('document', 'Approve it. The author cannot do this. The system then assigns the training'),
    act(B, 'training', 'deliver', 'Record the training', (x) => ({ date: x.today, trainer: 'Vikram Approver', method: 'Read and understand' })),
    enter(B, 'training', 'Write down whether the training worked', () => ({ effective: 'Yes', score: 95, evidence: 'Five questions, all answered correctly' })), act(A, 'training', 'confirm', 'Confirm the training as a second person')] },
  { id: 'buy', title: 'Buy and receive material', about: 'From a request to released stock. Goods stay in quarantine until Quality Control accepts them.', steps: [
    make(A, 'requisition', 'Ask for 20 stepper motors', (x) => ({ title: 'Stepper motors for the next batch', needed: x.day(14), lines: [{ item: x.item('CMP-110').id, qty: 20 }] })), send('requisition', 'Send the request for review'), approve('requisition', 'Approve the request'),
    make(A, 'purchase_order', 'Write the order to an approved supplier', (x) => ({ supplier: x.named('supplier', 'Precision Motion Ltd').id, requisition: x.made('requisition')?.id, due: x.day(7), lines: [{ item: x.item('CMP-110').id, qty: 20, price: 22, spec: 'CMP-110 rev B' }], requirements: 'Certificate of conformity per lot', c_change: 'Yes' })), act(B, 'purchase_order', 'issue', 'Approve and issue the order'),
    make(A, 'grn', 'Receive the goods', (x) => ({ po: x.made('purchase_order')?.id, date: x.today, delivery_note: 'DN-2041', condition: 'Good', certificate: 'Yes', lines: [{ item: x.item('CMP-110').id, qty: 20, supplier_lot: `SL-${x.since}`, area: x.area('Goods receipt').id, location: 'Shelf 2' }] })), act(A, 'grn', 'post', 'Post the receipt. A lot in quarantine and an inspection appear'),
    act(I, inspectionOf('grn'), 'accept', 'Measure the sample and accept the lot', tested('DC-02')),
    make(A, 'stock_transfer', 'Put the released lot away', (x) => ({ reason: 'Put away', date: x.today, lines: [{ lot: x.made('lot')?.id, area: x.area('Main store').id, location: 'A-04' }] })), act(A, 'stock_transfer', 'post', 'Post the move')] },
  { id: 'build', title: 'Build and release a batch', about: 'Five pumps from work order to batch release. Material, training, instruments and labels are checked on the way.', steps: [
    make(A, 'work_order', 'Plan five pumps', (x) => ({ bom: x.e.all('bom', 'approved')[0].id, qty: 5, lot_no: `FS100-D${x.e.all('work_order').length + 1}`, due: x.day(7), line: 'Line 1' })), act(B, 'work_order', 'release', 'Release the order to the line'),
    make(A, 'material_issue', 'Pick the parts, oldest expiry first', (x) => ({ work_order: x.made('work_order')?.id, direction: 'Issue', lines: x.made('work_order') ? pickForWork(x.c, x.made('work_order'), x.today).lines : [] })), act(A, 'material_issue', 'post', 'Issue the parts to the line'),
    make(I, 'line_clearance', 'Check that the line is empty and clean', (x) => ({ work_order: x.made('work_order')?.id, area: 'Line 1', c_previous: 'Yes', c_clean: 'Yes', c_documents: 'Yes', c_materials: 'Yes', date: x.today })), act(I, 'line_clearance', 'complete', 'Sign the line clearance'),
    act(O, 'work_order', 'start', 'Start the work'), act(I, 'process_check', 'accept', 'Check the first units', tested('DC-02')),
    make(O, 'label_control', 'Print 12 labels and count what was used', (x) => ({ work_order: x.made('work_order')?.id, label: x.item('LBL-100').id, revision: 'B', data: `Lot ${x.made('work_order')?.data.lot_no}, UDI with lot and date`, issued: 12, used: 10, spoiled: 1, returned: 1, destroyed: 'Yes', first: 'Pass' })), act(O, 'label_control', 'submit', 'Send the label count for checking'), act(I, 'label_control', 'verify', 'Check the label count'),
    act(O, 'work_order', 'complete', 'Record who did each operation, then finish', (x, r) => ({ made: x.today, good: 5, scrap: 0, labels: 'Yes', serials: `${r.data.lot_no}-001 to 005`, operations: r.data.operations.map((o, i) => ({ ...o, operator: x.named('employee', 'Omar Operator').id, equipment: i ? undefined : x.tool('TD-01').id, date: x.today, value: o.min !== undefined ? +((o.min + o.max) / 2).toFixed(2) : undefined, result: 'Pass' })) })),
    act(I, (x) => batch(x) && x.e.pointing(batch(x).id, 'inspection', 'lot')[0], 'accept', 'Do the final inspection', tested('FA-01')), act(B, 'work_order', 'batch_release', 'Review the batch record and release the batch')] },
  { id: 'sell', title: 'Take an order and ship it', about: 'From the customer order to money in the bank. Only released pumps can leave, and only to a market with a valid authorisation.', steps: [
    make(A, 'sales_order', 'Enter the order and review it', (x) => ({ customer: x.named('customer', 'City General Hospital').id, po_no: `CGH-${x.since}`, due: x.day(10), lines: [{ item: x.item('FS-100').id, qty: 3, price: 650 }], r_defined: 'Yes', r_differences: 'None', r_regulatory: 'Yes', r_training: 'Yes', r_capability: 'Yes' })), act(B, 'sales_order', 'accept', 'Accept the order'),
    make(A, 'dispatch', 'Pick released pumps and pack them', (x) => ({ order: x.made('sales_order')?.id, date: x.today, lines: x.made('sales_order') ? pickForSale(x.c, x.made('sales_order'), x.today).lines.map((l) => ({ ...l, serials: Array.from({ length: l.qty }, (_, i) => `D${x.since}-${l.lot}-${i + 1}`).join(' ') })) : [], consignee: 'City General Hospital, stores', carrier: 'MedExpress ME-4410', packaging: 'Pass', transport: '15 to 30 °C' })), act(A, 'dispatch', 'post', 'Post the dispatch. Each pump gets its own device history'),
    make(A, 'invoice', 'Write the invoice', (x) => ({ customer: x.named('customer', 'City General Hospital').id, dispatch: x.made('dispatch')?.id, date: x.today, due: x.day(30), currency: 'INR', tax: 12, lines: [{ description: 'FS-100 FlowSure infusion pump', qty: 3, price: 650 }] })), act(B, 'invoice', 'issue', 'Issue the invoice'),
    make(A, 'receipt', 'Record the payment', (x) => ({ invoice: x.made('invoice')?.id, date: x.today, amount: 2184, reference: 'NEFT-204' })), act(A, 'receipt', 'complete', 'Book the payment')] },
  { id: 'complaint', title: 'Solve a complaint for good', about: 'A complaint is judged for reporting, its cause is found and removed in a CAPA, and the customer gets an answer.', steps: [
    make(A, 'complaint', 'Write down what the customer said', (x) => ({ summary: 'Door latch hard to close', received: x.today, customer: x.named('customer', 'City General Hospital').id, item: x.item('FS-100').id, description: 'Two nurses report that the pump door needs a second push.', category: 'Performance', harm: 'None', due: x.day(30) })),
    act(A, 'complaint', 'assess', 'Decide whether it must be reported and investigated', () => ({ valid: 'Yes', q_device: 'Yes', q_serious: 'No', q_recur: 'No', reportable: 'No', report_reason: 'The pump does not start with an open door, so no harm is possible.', investigate: 'Yes' })),
    make(A, 'capa', 'Open a corrective action', (x) => ({ title: 'Door latch hard to close', kind: 'Corrective', sources: [x.made('complaint')?.id], statement: 'In 2 of 40 pumps at one hospital the door needs a second push.', correction: 'Both latches cleaned and greased on site.', risk: 'Low', owner: x.user(A), due: x.day(60), method: 'Short (5-Why and actions)' })), act(B, 'capa', 'open', 'Agree to start the investigation'),
    act(A, 'capa', 'plan', 'Find the root cause with 5-Why', () => ({ whys: [{ path: 'Why it happened', why: 'Why is the latch stiff?', because: 'It has no grease', evidence: 'Both latches were dry' }, { path: 'Why it happened', why: 'Why is there no grease?', because: 'The work instruction does not ask for it', evidence: 'WI-10, step 4' }, { path: 'Why it was not found', why: 'Why was it not seen at final inspection?', because: 'The closing force is not measured' }], root_cause: 'The work instruction has no step for greasing the latch.', escape_cause: 'Final inspection does not look at the closing force.', proof: 'Ten latches with grease closed at the first push, ten without did not.', extent: 'All pumps of the last two batches can be affected.' })),
    act(A, 'capa', 'implemented', 'Carry out the actions', (x) => ({ actions: [{ action: 'Add greasing to the work instruction', who: x.user(A), due: x.today, done: x.today, evidence: 'New revision approved' }, { action: 'Check the closing force at final inspection', who: x.user(I), due: x.today, done: x.today, evidence: 'Inspection plan updated' }], adverse: 'The grease is already used in the pump and does not reach the patient side.', criteria: 'No stiff latch in 50 pumps', check_on: x.today, before_bad: 2, before_n: 40 })),
    act(B, 'capa', 'close', 'Check that it worked, then close', () => ({ after_bad: 0, after_n: 50, result: 'No stiff latch in 50 pumps.', effective: 'Yes' })),
    act(B, 'complaint', 'close', 'Answer the customer and close the complaint', (x) => ({ investigation: 'Latch without grease.', cause: 'Missing step in the work instruction', correction: 'Latches greased on site', capa: x.made('capa')?.id, reply: 'We have greased both latches and changed our assembly instruction. Thank you for telling us.' }))] },
  { id: 'change', title: 'Change the design', about: 'A design change is judged for its effect on function, regulation, risk and pumps in the field before anyone may use it.', steps: [
    make(A, 'design_change', 'Describe the change', (x) => ({ title: 'Longer door latch', device: x.e.all('device', 'approved')[0].id, reason: 'Nurses with gloves need more grip.', significance: 'Minor' })),
    act(A, 'design_change', 'submit', 'Judge every effect, then send it for review', () => ({ i_function: 'None: the door sensor stays the same.', i_regulatory: 'No new approval needed. Note in the technical file.', i_wip: 'Used from the next batch.', i_delivered: 'Pumps in the field stay as they are.', i_risk: 'No new hazard. The risk of an open door gets smaller.', i_realization: 'New mould insert, same assembly.', verify: 'No', validate: 'No' })), approve('design_change', 'Approve the change')] },
  { id: 'repair', title: 'Report and repair a breakdown', about: 'An operator reports a fault, Maintenance repairs it, and the equipment is checked before it is used again.', steps: [
    make(O, 'maintenance_order', 'Report the breakdown', (x) => ({ title: 'Compressor makes a loud noise', equipment: x.tool('AC-01').id, kind: 'Breakdown', due: x.day(1), failed: x.today })), act(A, 'maintenance_order', 'start', 'Start the repair'),
    act(A, 'maintenance_order', 'complete', 'Record the repair and sign it', (x) => ({ done: x.today, by: 'Site maintenance', work: 'Tightened the belt guard and tested it for ten minutes.', cause: 'Wear', downtime: 0.5, requalify: 'No', c_clean: 'Yes', c_test: 'Yes', product: 'No' })),
    make(O, 'equipment_check', 'Check it before use', (x) => ({ equipment: x.tool('AC-01').id, date: x.today, checks: [{ check: 'Pressure gauge', limit: '5.5 to 6.5 bar', found: '6.0 bar', result: 'Pass' }] })), act(O, 'equipment_check', 'complete', 'Sign the check')] },
  { id: 'change', title: 'Check a change with the authorities', about: 'A product change is checked against the rules of India, the EU and the US. The system says who has to approve first and who has to be told.', steps: [
    make(A, 'design_change', 'Propose a design change', (x) => ({ title: 'Louder alarm speaker', device: x.named('device', 'FlowSure infusion pump').id, reason: 'Nurses could not hear the alarm in a loud ward', significance: 'Minor' })),
    make(A, 'reg_change', 'Open the regulatory change check', (x) => ({ title: 'Louder alarm speaker', device: x.named('device', 'FlowSure infusion pump').id, source: x.made('design_change') ? [x.made('design_change').id] : undefined, description: 'A speaker with 6 dB more output. Same place, same supplier.', planned: x.day(60) })),
    act(A, 'reg_change', 'submit', 'Answer the thirteen questions and send it for review', () => ({ ...Object.fromEntries(CHANGE_Q.map(([k]) => [k, k === 'q_design' ? 'Yes' : 'No'])), reasons: 'The alarm is a safety function, so the design change touches safety.' })),
    approve('reg_change', 'Approve the decision. The list of authorities appears'),
    act(B, 'reg_change', 'complete', 'Record the answers of the authorities and close the check', (x, r) => ({ used: x.today, actions: (r.data.actions ?? []).map((a) => ({ ...a, done: x.today, reference: 'SAMPLE-REF' })) }))] },
];

/** Helpers a step uses to find records. since: the highest record id when the run began. */
export function kit(e, since) {
  const on = today(), users = e.auth.list(), first = (l, what) => { if (!l[0]) throw new Error(`The sample company has no ${what} any more. "Start over" brings it back.`); return l[0]; };
  const x = { e, since, today: on, day: (n) => addDays(on, n), c: e.makeCtx(users.find((u) => u.username === A)), user: (name) => users.find((u) => u.username === name).id, made: (type) => e.all(type).find((r) => r.id > since && r.status !== 'void' && r.status !== 'cancelled'),
    named: (type, name) => first(e.all(type).filter((r) => r.title === name && !['inactive', 'void'].includes(r.status)), name), item: (code) => first(e.all('item', 'active').filter((r) => r.data.code === code), code), tool: (serial) => first(e.all('equipment', 'active').filter((r) => r.data.serial === serial), serial), area: (name) => first(e.all('storage_area', 'active').filter((r) => r.title === name), name) };
  return x;
}
const filled = (r, want) => Object.keys(want).every((k) => r.data[k] !== undefined);
/** Every step with its record, once there is one, and whether it is done. */
export function progress(e, types, flow, since) {
  const x = kit(e, since);
  return flow.steps.map((s) => {
    if (s.data) { const r = x.made(s.type); return { ...s, record: r?.id, done: !!r }; }
    const r = typeof s.on === 'function' ? s.on(x) : x.made(s.on), label = s.action && r && types[r.type].flow.transitions.find((t) => t.action === s.action).label;
    return { ...s, label, record: r?.id, done: !!r && (label ? !!e.db.get('SELECT 1 x FROM audit WHERE record_id=? AND action=? LIMIT 1', r.id, label) : filled(r, s.fill(x, r))) };
  });
}
/** Does one step with sample data, as the person it belongs to. */
export function perform(e, step, since) {
  const x = kit(e, since), user = e.auth.list().find((u) => u.username === step.by); if (step.data) return e.create(user, step.type, step.data(x));
  return e.db.tx(() => { const r = e.get(step.record); if (step.fill) { const want = step.fill(x, r); e.update(user, r.id, Object.fromEntries(Object.entries(want).filter(([k]) => step.action || r.data[k] === undefined))); } return step.action ? e.transition(user, r.id, step.action, { password: PASSWORD }) : e.get(r.id); });
}
