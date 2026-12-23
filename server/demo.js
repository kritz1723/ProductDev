// Builds a fictional company by driving the real workflow, so the demo also proves that departments connect.
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createEngine } from './engine.js';
import { MODULES } from './modules/index.js';
import { today, addDays, addMonths } from './util.js';

export const PASSWORD = 'demo-password-1';
export function seed(path) {
  const e = createEngine(path), T = today(), d = (n) => addDays(T, n), U = {};
  const mk = (username, name, roles, admin) => { U[username] = e.auth.create(null, { username, name, password: PASSWORD, role_ids: roles.map((n) => e.rbac.byName(n).id), admin }, false); };
  const every = ['Sample: all departments']; e.rbac.save(null, 0, { name: every[0], description: 'One person covering every department in the sample company.', grants: Object.fromEntries(MODULES.map((m) => [m.key, 'VCEAXP'])), caps: ['raise', 'audit', 'settings'] });
  e.settings.set(null, { company: 'FlowSure Medical (sample)', address: 'Plant 1, sample address' });
  mk('admin', 'System Administrator', [], true);
  mk('author', 'Asha Author', every); mk('approver', 'Vikram Approver', every); // cover every department in the demo
  mk('operator', 'Omar Operator', ['Production staff']); mk('inspector', 'Ines Inspector', ['Quality Control staff']); mk('auditor', 'Anil Auditor', ['QMS / Quality Assurance staff']);
  const A = U.author, B = U.approver;
  const add = (type, data, u = A) => e.create(u, type, data);
  const go = (r, action, u = A, comment) => e.transition(u, r.id ?? r, action, { password: PASSWORD, comment });
  const put = (r, data, u = A) => e.update(u, r.id ?? r, data);
  const appr = (type, data) => { const r = add(type, data); go(r, 'submit'); return go(r, 'approve', B); };
  const act = (type, data) => go(add(type, data), 'activate', B);
  const last = (type) => e.all(type).at(-1);

  // Management and QMS
  appr('policy', { title: 'Quality policy', statement: 'We make infusion devices that are safe, effective and compliant, and we keep improving the effectiveness of our quality system.', scope: 'Design, manufacture, distribution and servicing of infusion pumps and sterile infusion sets.', exclusions: 'Implantable device requirements (7.5.9.2): no implantable devices.', effective: d(-300) });
  const sop = (t) => `# 1 Purpose\nThis document defines how we handle ${t.toLowerCase()}, so that every site works the same way.\n# 2 Scope\nAll products and all departments.\n# 3 Responsibilities\n- Process owner: keeps this document current\n- Department managers: make sure staff are trained before they do the work\n# 4 Procedure\n1. Open the record in the system on the day the need is found.\n2. Assess the risk to patients, users and compliance.\n3. Complete every required field and attach the evidence.\n4. Send it for independent approval.\n# 5 Records\n- Kept in the system for the lifetime of the device, never less than the legal minimum\n`;
  const deptDocs = [['Quality manual', 'QM-01', 'Quality manual', 'qa', ['4.2.2', '4.1', '4.2.1']], ['Control of documents and records', 'SOP-01', 'Procedure (SOP)', 'qa', ['4.2.4', '4.2.5']], ['Design and development', 'SOP-02', 'Procedure (SOP)', 'rnd', ['7.3.1', '7.3.2', '7.3.9', '7.3.10']], ['Purchasing and supplier control', 'SOP-03', 'Procedure (SOP)', 'purchase', ['7.4.1', '7.4.2', '7.4.3']], ['Nonconforming product', 'SOP-04', 'Procedure (SOP)', 'qa', ['8.3.1', '8.3.4']], ['Corrective and preventive action', 'SOP-05', 'Procedure (SOP)', 'qa', ['8.5.2', '8.5.3']], ['Complaints and vigilance', 'SOP-06', 'Procedure (SOP)', 'qa', ['8.2.2', '8.2.3']], ['Internal audit', 'SOP-07', 'Procedure (SOP)', 'qa', ['8.2.4']]];
  const docs = deptDocs.map(([title, code, level, department, clauses]) => appr('document', { title, code, level, department, clauses, purpose: `Defines how we handle ${title.toLowerCase()}.`, content: sop(title), change_summary: 'First issue', review_by: d(500) }));
  const wi = appr('document', { title: 'Pump final assembly', code: 'WI-10', level: 'Work instruction', department: 'production', purpose: 'Assembly steps, torque settings and checks.', change_summary: 'First issue', train: ['production'], review_by: d(20) });
  add('document', { title: 'Cleanroom gowning', code: 'WI-11', level: 'Work instruction', department: 'production', purpose: 'Gowning for ISO 7 area.', change_summary: 'First issue', review_by: d(365) });
  [['Complete CAPAs on time', 'qa', '% closed by due date', 95, '%'], ['First-pass yield, pump line', 'production', 'Good / started', 97, '%'], ['Deliver on time', 'commercial', '% shipped by due date', 95, '%']].forEach(([title, department, measure, target, unit]) => { const o = act('objective', { title, department, measure, target, unit, direction: 'At or above target', owner: A.id, due: d(180) }); put(o, { results: [{ period: 'Q1', actual: target - 3 }, { period: 'Q2', actual: target + 1 }] }); });
  const pm = appr('process_map', { title: 'Purchasing', department: 'purchase', owner: A.id, inputs: 'Requisitions, specifications', outputs: 'Verified purchased product', risk: 'High', controls: 'Approved suppliers, incoming inspection', kpi: 'Incoming lots accepted', outsourced: 'No', documents: [docs[3].id] });
  go(add('process_monitoring', { process: pm.id, period: 'Q3', target: 95, actual: 96.4, met: 'Yes' }), 'complete');
  const csv = appr('software_validation', { title: 'MedQMS 0.1 (demo)', use: 'QMS', risk: 'High', intended_use: 'Electronic quality and operations records.', tests: [{ requirement: 'Approval needs an independent signature', test: 'Author tries to approve', evidence: 'npm test', result: 'Pass' }], conclusion: 'Example only. Each company validates its own installation.', review_by: d(365) });
  act('it_system', { title: 'MedQMS', version: '0.1', owner: A.id, qms_use: 'Yes', validation: csv.id, health_data: 'Yes', backup: 'Nightly copy, quarterly restore test' });
  [['ISO 13485', '2016'], ['ISO 14971', '2019'], ['IEC 60601-1', 'Ed. 3.2'], ['IEC 62366-1', '2015+A1:2020']].forEach(([title, edition], i) => appr('requirement', { title, edition, markets: ['India', 'European Union'], gap: 'No open gaps.', review_by: d(i ? 200 : 25) }));

  // HR
  const course = (title, kind, validity) => appr('course', { title, kind, content: `Theory and supervised practice: ${title.toLowerCase()}.`, effectiveness: 'Observed work and test of 80 % or more', validity });
  const cGmp = course('GMP and ISO 13485 awareness', 'QMS / GMP', 12), cAsm = course('Pump assembly', 'Process skill', 24), cSeal = course('Pouch sealing', 'Process skill', 12), cIns = course('Inspection techniques', 'Inspection skill', 24);
  const job = (title, department, courses) => appr('job', { title, department, responsibilities: `${title} duties as described in procedures.`, education: 'Relevant diploma or experience', courses: courses.map((x) => x.id) });
  const jOp = job('Assembly operator', 'production', [cGmp, cAsm, cSeal]), jQc = job('QC inspector', 'qc', [cGmp, cIns]), jEng = job('Design engineer', 'rnd', [cGmp]);
  const emp = (name, department, j, user) => act('employee', { name, department, job: j.id, joined: d(-400), education: 'On file', user });
  const eOp = emp('Omar Operator', 'production', jOp, U.operator.id), eOp2 = emp('Priya Nair', 'production', jOp), eQc = emp('Ines Inspector', 'qc', jQc, U.inspector.id), eEng = emp('Lena Engineer', 'rnd', jEng), eInd = emp('Ravi Reviewer', 'qa', jQc);
  const train = (who, skip = () => false) => { for (const t of e.pointing(who.id, 'training', 'employee')) if (!skip(t)) { put(t, { date: d(-60), trainer: 'Vikram Approver', method: 'On the job' }, B); go(t, 'deliver', B); put(t, { effective: 'Yes', score: 92, evidence: 'Test paper and observation' }, B); go(t, 'confirm', A); } };
  train(eOp); train(eQc); train(eEng); train(eInd); train(eOp2, (t) => t.data.course === cSeal.id);
  appr('org_role', { title: 'Management representative', kind: 'Management representative', employee: eInd.id, responsibilities: 'QMS processes, reporting, awareness', authority: 'Stop shipment, access to top management', effective: d(-300) });

  // Marketing to R&D
  const study = appr('market_study', { title: 'Infusion therapy in small hospitals', method: 'Interviews', population: '24 nurses in 8 hospitals', date: d(-290), needs: [{ need: 'Start an infusion quickly', kano: 'Performance', importance: 5 }, { need: 'Clear alarms', kano: 'Must-have', importance: 5 }], findings: 'Speed of set-up and alarm clarity matter most.' });
  const brief = appr('product_brief', { title: 'FlowSure compact infusion pump', research: [study.id], intended_use: 'Controlled intravenous delivery of fluids in hospitals.', users: 'Nurses in wards and emergency rooms', markets: ['India', 'European Union'], volume: 4000, target_cost: 180, launch: d(-60), business_case: 'Growing demand in small hospitals.' });
  const dev = appr('device', { name: 'FlowSure infusion pump', model: 'FS-100', description: 'Volumetric infusion pump with safety alarms.', intended_use: 'Controlled intravenous delivery of fluids to adults in hospitals.', risk_class: 'Class IIb / C', udi_di: '08901234567894', sterile: 'No', implantable: 'No', installation: 'Yes', servicing: 'Yes', labelling: 'Label LBL-100, IFU-100', specifications: 'SPEC-100', manufacturing: 'DMR for FS-100', measuring: 'Inspection plans for FS-100', documents: [wi.id] });
  const dp = add('design_project', { title: 'FlowSure FS-100', brief: brief.id, device: dev.id, owner: A.id, team: [{ employee: eEng.id, role: 'Design' }], target: d(-60), resources: 'Mechanical, electronics, software and usability skills', traceability: 'Trace matrix in this record', milestones: ['Planning', 'Inputs', 'Outputs', 'Verification', 'Validation', 'Transfer'].map((phase, i) => ({ phase, planned: d(-270 + i * 40) })) });
  const P = { project: dp.id };
  const review = (phase) => appr('design_review', { ...P, phase, date: d(-100), participants: 'R&D, QA, production, regulatory', independent: eInd.id, reviewed: `${phase} deliverables`, decision: 'Proceed', issues: [{ issue: 'Minor wording', action: 'Corrected', closed: 'Yes' }] });
  const gate = (phase, action) => { review(phase); go(dp, action, B); };
  gate('Planning', 'to_inputs');
  const n1 = appr('user_need', { ...P, title: 'Start an infusion in under a minute', rationale: 'Interviews', user_group: 'Nurses', research: [study.id] }), n2 = appr('user_need', { ...P, title: 'Know at once when something is wrong', rationale: 'Interviews', user_group: 'Nurses' });
  const di = (title, kind, criteria, needs) => appr('design_input', { ...P, title, kind, criteria, needs: needs.map((n) => n.id) });
  const i1 = di('Flow accuracy', 'Performance', 'Within ±5 % from 1 to 999 mL/h', [n1]), i2 = di('Set-up in five steps or fewer', 'Usability', 'Mean set-up time under 60 s', [n1]), i3 = di('Occlusion alarm', 'Risk control', 'Alarm within 10 s at 100 kPa, 60 dB or more at 1 m', [n2]);
  const rk = (hazard, sequence, situation, harm, s, p, dt, control, rs, rp, more = {}) => appr('risk', { ...P, hazard, analysis: 'Hazard analysis', sequence, situation, harm, severity: s, probability: p, detection: dt, control_type: 'Protective measure', control, requirements: [i3.id], r_severity: rs, r_probability: rp, new_risks: 'No', ...more });
  rk('Line occlusion', 'Kinked line, pressure builds', 'No drug delivered', 'Delayed therapy', 4, 4, 3, 'Pressure sensor with alarm', 4, 1); rk('Over-infusion', 'Free flow when the door opens', 'Bolus delivered', 'Overdose', 5, 3, 3, 'Anti-free-flow clamp', 5, 1); rk('Battery failure', 'Aged battery', 'Pump stops in transport', 'Interrupted therapy', 4, 3, 2, 'Battery gauge and 30 min warning', 4, 2);
  gate('Inputs', 'to_outputs');
  const o = (title, kind, inputs) => appr('design_output', { ...P, title, kind, inputs: inputs.map((x) => x.id), description: title, acceptance: 'As per specification', essential: 'Yes', file_ref: 'PLM FS-100 rev B' });
  o('Pump mechanism drawing', 'Drawing', [i1]); o('User interface software', 'Software', [i2, i3]); o('Occlusion sensor specification', 'Specification', [i3]);
  gate('Outputs', 'to_verification');
  const test = (type, data) => { const r = add(type, { ...P, method: 'Protocol on file', criteria: 'All units within limits', sample: 30, rationale: '95 % confidence / 90 % reliability with zero failures needs 29 units', ...data }); go(r, 'submit'); return go(r, 'verify', B); };
  const res = (result) => ({ date: d(-130), result, outcome: 'Pass' });
  test('verification', { title: 'Flow accuracy test', inputs: [i1.id], interface: 'Not applicable', ...res('Worst case 2.8 %') }); test('verification', { title: 'Set-up time and alarm bench test', inputs: [i2.id, i3.id], interface: 'Yes', ...res('Mean 41 s; alarm in 6.2 s, 64 dB') });
  gate('Verification', 'to_validation');
  test('validation', { title: 'Summative usability study', needs: [n1.id, n2.id], kind: 'Usability (IEC 62366-1)', product_used: 'Pilot batch from production line', ...res('No use errors with potential harm') });
  gate('Validation', 'to_transfer');
  const dt = appr('design_transfer', { ...P, c_outputs: 'Yes', c_capability: 'Yes', c_process: 'Yes', c_suppliers: 'Yes', c_training: 'Yes', c_inspection: 'Yes', c_service: 'Yes', pilot: 'PILOT-01' });
  gate('Transfer', 'close');
  const reg = (market, number, exp) => act('registration', { device: dev.id, market, number, authority: market === 'India' ? 'CDSCO' : 'Notified body', issued: d(-80), expires: d(exp) });
  reg('India', 'DEMO-IN-001', 900); reg('European Union', 'DEMO-EU-001', 22);
  appr('clinical_evaluation', { device: dev.id, claims: 'Accurate infusion', state_of_art: 'Volumetric pumps ±5 %', equivalence: 'No', benefit_risk: 'Benefits outweigh residual risks.', gaps: 'Transport use', next: d(300) });
  // A second project in an early phase shows live gate blockers.
  const dp2 = add('design_project', { title: 'FlowSure Link gateway', device: dev.id, owner: A.id, team: [{ employee: eEng.id, role: 'Lead' }], target: d(240), resources: 'Software and cybersecurity', traceability: 'Trace matrix', milestones: [{ phase: 'Planning', planned: d(10) }] });
  appr('design_review', { project: dp2.id, phase: 'Planning', date: T, participants: 'R&D, QA, IT', independent: eInd.id, reviewed: 'Plan', decision: 'Proceed' }); go(dp2, 'to_inputs', B);
  const nn = appr('user_need', { project: dp2.id, title: 'See pump status at the nurse station', rationale: 'Feedback', user_group: 'Nurses' }); add('design_input', { project: dp2.id, title: 'Status latency', needs: [nn.id], kind: 'Performance', criteria: 'Under 5 s' }); add('user_need', { project: dp2.id, title: 'Works with the hospital network', rationale: 'Feedback' });

  // Equipment
  const equip = (name, serial, kind, cal) => { const q = add('equipment', { name, serial, kind, location: 'Plant 1', calibrate: cal ? 'Yes' : 'No', cal_months: cal ? 12 : undefined, pm_months: 6, product_effect: 'Affects product conformity' }); if (cal) go(add('calibration', { equipment: q.id, date: d(cal), by: 'Accredited lab', certificate: `C-${serial}`, standard: 'National standard', points: [{ nominal: '10', found: '10.01', tolerance: '±0.05', result: 'Pass' }], outcome: 'Pass', usable: 'Yes' }), 'complete'); return go(q, 'activate', B); };
  const torque = equip('Torque driver', 'TD-01', 'Production', -100), flow = equip('Flow analyser', 'FA-01', 'Measuring', -40), cal = equip('Digital caliper', 'DC-02', 'Measuring', -345); equip('Assembly bench', 'AB-01', 'Production');
  const pmo = add('maintenance_order', { title: 'Six-month service', equipment: torque.id, kind: 'Preventive', due: d(-5) }); put(pmo, { done: d(-6), by: 'Maintenance', work: 'Cleaned and lubricated', requalify: 'No' }); go(pmo, 'complete');
  add('maintenance_order', { title: 'Bench light flickers', equipment: last('equipment').id, kind: 'Breakdown', due: d(3) }, U.operator);

  // Items, plans, DMR
  const item = (code, name, kind, criticality, x = {}) => act('item', { code, name, kind, uom: 'pcs', revision: 'B', criticality, sterile: 'No', storage: '15 to 30 °C', min_stock: 100, ...x });
  const motor = item('CMP-110', 'Stepper motor', 'Component', 'Critical'), pcb = item('CMP-120', 'Control board', 'Component', 'Critical'), house = item('CMP-130', 'Housing set', 'Component', 'Major'), label = item('LBL-100', 'UDI label', 'Label', 'Major'), pump = item('FS-100', 'FlowSure infusion pump', 'Finished device', 'Critical', { device: dev.id });
  const plan = (it, stage, chars, aql) => appr('inspection_plan', { item: it.id, stage, sampling: aql ? 'AQL (ISO 2859-1, level II, normal)' : '100 %', aql, rationale: 'Based on criticality', characteristics: chars.map(([characteristic, spec, method, min, max]) => ({ characteristic, spec, method, min, max })) });
  plan(motor, 'Incoming', [['Shaft diameter', '5.00 ± 0.02 mm', 'Caliper', 4.98, 5.02], ['Visual', 'No damage', 'Visual']], '0.65'); plan(pcb, 'Incoming', [['Function test', 'Pass on tester', 'Tester']], '0.65'); plan(house, 'Incoming', [['Wall thickness', '2.0 ± 0.1 mm', 'Caliper', 1.9, 2.1]], '1.5'); plan(label, 'Incoming', [['Print and code', 'Readable, matches master', 'Scanner']], '1.0');
  plan(pump, 'Final', [['Flow error at 100 mL/h', '±5 %', 'Flow analyser', -5, 5], ['Occlusion alarm time', '≤ 10 s', 'Flow analyser', 0, 10], ['Electrical safety', 'IEC 60601-1 routine test', 'Safety tester'], ['Label and UDI', 'Correct', 'Scanner']]);
  const bom = appr('bom', { title: 'FS-100 device master record', item: pump.id, purpose: 'Commercial', transfer: dt.id, components: [[motor, 1], [pcb, 1], [house, 1], [label, 2]].map(([i, qty]) => ({ item: i.id, qty })), route: [{ step: 10, operation: 'Assemble mechanism', document: wi.id, course: cAsm.id }, { step: 20, operation: 'Fit control board', document: wi.id, course: cAsm.id }, { step: 30, operation: 'Label and pack', course: cGmp.id }] });

  // Purchase to stores to QC
  const supplier = (name, criticality, score, x = {}) => { const s = add('supplier', { name, criticality, kind: 'Component', scope: 'Per specification', address: 'On file', method: 'On-site audit', score, agreement: 'Yes', next_eval: d(200), ...x }); return go(s, 'approve', B); };
  const s1 = supplier('Precision Motion Ltd', 'Critical', 88), s2 = supplier('Circuit Works', 'Critical', 91, { next_eval: d(18) }), s3 = supplier('PlastiForm', 'Major', 76); add('supplier', { name: 'NewSeal Packaging', criticality: 'Major', kind: 'Component', scope: 'Pouches', address: 'On file' });
  const inspect = (ins, ok = true, note) => { put(ins, { date: T, defects: ok ? 0 : 4, tests: ins.data.tests.map((t) => ({ ...t, instrument: t.min !== undefined ? (ins.data.stage === 'Final' ? flow.id : cal.id) : undefined, measured: t.min !== undefined ? String(ok ? (t.min + t.max) / 2 : t.max + 0.05) : 'Conforms', result: 'Pass' })) }, U.inspector); return go(ins, ok ? 'accept' : 'reject', U.inspector, note); };
  const buy = (sup, lines, bad) => {
    const L = lines.map(([i, qty, price]) => ({ item: i.id, qty, price, spec: `${i.data.code} rev ${i.data.revision}` }));
    const po = go(add('purchase_order', { supplier: sup.id, due: d(2), lines: L, requirements: 'Certificate of conformity per lot', c_change: 'Yes' }), 'issue', B);
    const g = go(add('grn', { po: po.id, date: T, delivery_note: `DN-${po.id}`, condition: 'Good', certificate: 'Yes', lines: L.map((l, i) => ({ item: l.item, qty: l.qty, supplier_lot: `SL${po.id}${i}`, location: `A-0${i + 1}` })) }), 'post');
    for (const x of e.pointing(g.id, 'inspection', 'source')) inspect(x, !bad, bad);
    return po;
  };
  const po1 = buy(s1, [[motor, 200, 22]]); buy(s2, [[pcb, 200, 41]]); buy(s3, [[house, 120, 9], [label, 600, 0.2]]); buy(s3, [[house, 80, 9]], 'Wall thickness 2.15 mm on 4 units, limit 2.10 mm');
  const bill = add('supplier_bill', { supplier: s1.id, bill_no: 'PM-7781', po: po1.id, date: T, due: d(30), currency: 'INR', tax: 18, lines: [{ item: motor.id, qty: 200, price: 22 }] }); go(bill, 'approve', B);
  add('requisition', { title: 'Housing replenishment', needed: d(14), lines: [{ item: house.id, qty: 300 }] });

  // Commercial, tendering
  const cust = (name, kind, market) => act('customer', { name, kind, market, address: 'On file', records: kind === 'Distributor' ? 'Yes' : 'Not a distributor' });
  const c1 = cust('City General Hospital', 'Hospital', 'India'), c2 = cust('MedEuro Distribution', 'Distributor', 'European Union'), c3 = cust('Pacific Clinics', 'Clinic', 'Japan');
  const checks = { r_defined: 'Yes', r_differences: 'None', r_regulatory: 'Yes', r_training: 'Yes', r_capability: 'Yes' };
  const order = (c, qty, price) => add('sales_order', { customer: c.id, po_no: `C-${c.id}-${qty}`, due: d(12), lines: [{ item: pump.id, qty, price }], ...checks });
  const so1 = go(order(c1, 40, 650), 'accept', B), so2 = go(order(c2, 60, 590), 'accept', B); order(c3, 10, 700); // the last one is blocked: no authorisation for Japan
  add('opportunity', { title: '200 pumps for state hospitals', customer: c1.id, device: dev.id, value: 120000, probability: 40, expected: d(60), owner: A.id }); go(add('opportunity', { title: 'Ward refurbishment', customer: c2.id, device: dev.id, value: 48000, probability: 60, expected: d(35), owner: B.id }), 'qualify');
  const tn = add('tender', { title: 'State health mission: 500 infusion pumps', reference: 'SHM/2026/114', customer: c1.id, market: 'India', closes: d(9), device: dev.id, value: 300000, security: 6000, owner: B.id, g_eligible: 'Yes', g_spec: 'Yes', g_capacity: 'Yes', g_margin: 'Yes' }); go(tn, 'go', B); put(tn, { compliance: [{ clause: '4.1', requirement: 'Accuracy ±5 %', comply: 'Complies', evidence: 'VER-0001' }, { clause: '4.7', requirement: 'Battery 8 h', comply: 'Deviation', evidence: '6 h' }], checklist: [{ document: 'ISO 13485 certificate', ready: 'Yes' }, { document: 'Manufacturer authorisation', ready: 'No' }], bid_value: 285000 });
  add('guarantee', { tender: tn.id, kind: 'Bid security (EMD)', bank: 'Demo Bank BG-55', amount: 6000, expires: d(28) });

  // Production, release, dispatch, invoice
  const build = (lot, qty, scrap, so) => {
    const wo = go(add('work_order', { bom: bom.id, qty, lot_no: lot, order: so?.id, due: d(8) }), 'release', B), m = add('material_issue', { work_order: wo.id, direction: 'Issue', lines: [{ lot: e.all('lot', 'released')[0].id, qty: 1 }] });
    e.runTool(A, m.id, 'fefo'); go(m, 'post');
    go(add('line_clearance', { work_order: wo.id, area: 'Line 1', c_previous: 'Yes', c_clean: 'Yes', c_documents: 'Yes', c_materials: 'Yes', date: T }, U.inspector), 'complete', U.inspector); go(wo, 'start', U.operator);
    const w = e.get(wo.id); put(wo, { made: T, good: qty - scrap, scrap, labels: 'Yes', serials: `${lot}-001 to ${qty - scrap}`, operations: w.data.operations.map((x, i) => ({ ...x, operator: i === 1 ? eOp2.id : eOp.id, equipment: i ? undefined : torque.id, date: T, params: i ? '' : '1.2 N·m', result: 'Pass' })) }, U.operator);
    return go(wo, 'complete', U.operator);
  };
  const w1 = build('FS100-26-001', 50, 2, so1), fin = (lot) => e.all('lot').find((l) => l.data.lot_no === lot);
  inspect(e.pointing(fin('FS100-26-001').id, 'inspection', 'lot')[0]); go(w1, 'batch_release', B);
  build('FS100-26-002', 40, 0, so2); // waits for final inspection
  const sn = Array.from({ length: 40 }, (_, i) => `FS26${String(i + 1).padStart(4, '0')}`);
  const ds = go(add('dispatch', { order: so1.id, date: T, lines: [{ lot: fin('FS100-26-001').id, qty: 40, serials: sn.join(' ') }], consignee: 'City General Hospital, stores', carrier: 'MedExpress ME-3321', packaging: 'Pass', transport: '15 to 30 °C' }), 'post');
  const inv = add('invoice', { customer: c1.id, dispatch: ds.id, date: T, due: d(30), currency: 'INR', tax: 12 }); e.runTool(A, inv.id, 'from_dispatch'); go(inv, 'issue', B); go(add('receipt', { invoice: inv.id, date: T, amount: 15000, reference: 'NEFT-11' }), 'complete');
  const pl = add('production_plan', { title: 'Next month', from: T, to: d(30), demand: [{ item: pump.id, qty: 150 }] }); e.runTool(A, pl.id, 'mrp');

  // Application support, service, complaint, CAPA
  const units = e.all('unit');
  for (const u of units.slice(0, 3)) go(add('installation', { unit: u.id, date: T, engineer: 'Field engineer', agent: 'No', checks: [{ check: 'Power on self test', criteria: 'No error', result: 'Pass' }], training: '6 nurses', accepted_by: 'Ward manager', next_service: d(180) }), 'complete');
  go(add('user_training', { customer: c1.id, device: dev.id, unit: units[0].id, date: T, trainer: 'Application specialist', ifu: 'IFU-100 rev B', users: [{ name: 'Nurse A', role: 'Nurse', competent: 'Yes' }], topics: 'Set-up, alarms, cleaning' }), 'complete');
  add('app_ticket', { question: 'How do we set a KVO rate?', customer: c1.id, device: dev.id, received: T, due: d(2) });
  add('demo', { customer: c3.id, device: dev.id, date: d(6), specialist: 'Application specialist' });
  const sv = add('service_request', { unit: units[1].id, kind: 'Corrective', problem: 'Occlusion alarm too quiet', reported: T, due: d(4) }); put(sv, { done: T, engineer: 'Field engineer', findings: 'Speaker connector loose', work: 'Connector reseated and tested', test: 'Pass', is_complaint: 'Yes', complaint_reason: 'Alleges a performance deficiency' }); go(sv, 'complete');
  const cm = last('complaint'); put(cm, { harm: 'Could have caused harm', valid: 'Yes', reportable: 'Yes', report_reason: 'A quiet alarm could lead to serious harm if it recurs', investigate: 'Yes' }); go(cm, 'assess');
  const nc = e.all('nc')[0]; put(nc, { evaluation: 'Mould wear at supplier', disposition: 'Return to supplier', justification: 'Out of specification, not usable', capa_needed: 'Yes' }); go(nc, 'dispose', B);
  const cp = last('capa'); put(cp, { owner: A.id, sources: [nc.id, cm.id], title: 'Housing wall thickness and loose speaker connector' }); go(cp, 'open', B); put(cp, { whys: [{ why: 'Why is the wall too thick?', because: 'Mould insert is worn', evidence: 'Supplier report' }, { why: 'Why was wear not seen?', because: 'No mould life limit', evidence: 'Supplier maintenance plan' }], causes: [{ m: 'Machine', cause: 'Worn insert', verdict: 'Root cause' }, { m: 'Method', cause: 'No wear check', verdict: 'Contributing' }, { m: 'Material', cause: 'Resin change', verdict: 'Ruled out' }] });
  for (const [title, category, severity] of [['Scratched housing', 'Cosmetic', 'Minor'], ['Missing signature on form', 'Documentation', 'Minor'], ['Label smudged', 'Labelling', 'Major'], ['Label misaligned', 'Labelling', 'Minor']]) { const n = add('nc', { title, origin: 'In-process', category, severity, description: title, containment: 'Segregated', due: d(20) }, U.operator); go(n, 'raise', U.operator); if (category !== 'Labelling') { put(n, { evaluation: 'Isolated case', disposition: 'No product affected', justification: 'Corrected at once', capa_needed: 'No' }); go(n, 'dispose', B); put(n, { closure: 'Checked' }); go(n, 'close', B); } }
  const au = go(add('audit', { title: 'Purchasing audit', kind: 'Internal', department: 'purchase', clauses: ['7.4.1', '7.4.3'], planned: d(-10), lead: U.auditor.id, scope: 'SOP-03' }), 'start', B); put(au, { done: d(-8), findings: [{ clause: '7.4.1', grade: 'Minor', finding: 'One supplier file has no re-evaluation record' }, { clause: '7.4.3', grade: 'Good practice', finding: 'Clear incoming flow' }], summary: 'Effective with one minor finding' }, U.auditor); go(au, 'report', U.auditor);
  add('audit', { title: 'Production audit', kind: 'Internal', department: 'production', clauses: ['7.5.1', '7.5.8'], planned: d(20), lead: U.auditor.id, scope: 'Line 1' });
  add('complaint', { summary: 'Carton damaged on arrival', received: d(-35), customer: c2.id, description: 'Outer carton dented, device unaffected', harm: 'None', due: d(-3) });
  go(add('feedback', { summary: 'Nurses like the quick set-up', customer: c1.id, device: dev.id, source: 'Field visit', date: T, nps: 9, detail: 'Fast start praised', is_complaint: 'No', risk_input: 'No' }), 'complete');
  go(add('cost_of_quality', { period: 'Q3', prevention: 12000, appraisal: 9000, internal: 4000, external: 2500, sales: 600000 }), 'complete');
  add('ehs_incident', { title: 'Slip near the wash area', kind: 'Near miss', date: d(-2), location: 'Wash area', immediate: 'Floor dried and marked', due: d(5) }, U.operator);
  go(add('environment', { room: 'Assembly room 1', iso_class: 'ISO 8', date: T, readings: [{ parameter: 'Temperature', limit: '18 to 25 °C', actual: '21.4', result: 'Pass' }, { parameter: 'Humidity', limit: '30 to 60 %', actual: '44', result: 'Pass' }] }), 'complete');
  // Pages: working tables that feed controlled documents
  const sheet = (name, cells, f = [], w = []) => ({ t: 'sheet', name, head: true, cols: cells[0].map((_, i) => ({ w: w[i] ?? 140, f: f[i] ?? '' })), cells });
  const rank = add('page', { title: 'Supplier risk ranking', department: 'purchase', tags: 'suppliers, risk', content: [{ t: 'h', l: 1, x: 'How suppliers are ranked' }, { t: 'p', x: 'Score = effect on the device × chance of a problem. The score sets how closely we control the supplier.\n- 15 or more: audit every year\n- 8 to 14: audit every two years\n- Below 8: review records only' },
    sheet('Supplier ranking', [['Supplier group', 'Effect (1-5)', 'Chance (1-5)', 'Score', 'Control'], ...[['Housings', 4, 3], ['Pressure sensors', 5, 2], ['Motors', 5, 3], ['Cartons', 2, 2], ['Sterile tubing sets', 5, 4]].map(([n, x, y], i) => [n, `${x}`, `${y}`, `=B${i + 2}*C${i + 2}`, `=IF(D${i + 2}>=15,"Audit yearly",IF(D${i + 2}>=8,"Audit every 2 years","Review records"))`]), ['Average', '=ROUND(AVERAGE(B2:B6),1)', '=ROUND(AVERAGE(C2:C6),1)', '=ROUND(AVERAGE(D2:D6),1)', '=COUNTIF(E2:E6,"Audit yearly")&" yearly audits"']], [], [190, 110, 110, 90, 190])] });
  add('page', { title: 'CAPA cost tracker', department: 'qa', tags: 'capa, cost', content: [{ t: 'p', x: 'Money spent on open corrective actions this quarter.' }, sheet('Costs', [['Item', 'Qty', 'Unit cost', 'Amount'], ['Mould insert', '1', '1800', '=B2*C2'], ['Inspection hours', '24', '35', '=B3*C3'], ['Connector clips', '500', '0.42', '=B4*C4'], ['Total', '', '', '=SUM(D2:D4)']], ['', '0', '0.00', '0.00'], [200, 90, 110, 120])] });
  add('document', { title: 'Supplier control plan', code: 'WI-07', level: 'Work instruction', department: 'purchase', clauses: ['7.4.1'], purpose: 'Sets how often each supplier group is audited.', sources: [rank.id], content: [{ t: 'h', l: 1, x: '1 Purpose' }, { t: 'p', x: 'This instruction sets how often each supplier group is audited.' }, { t: 'h', l: 1, x: '2 Audit frequency' }, { ...rank.data.content[2], from: `Copied from ${rank.number} rev 1 on ${T}` }, { t: 'h', l: 1, x: '3 Records' }, { t: 'p', x: '- Audit report in the audit register\n- Supplier evaluation' }], change_summary: 'First issue', review_by: d(700) });
  const mr = add('mgmt_review', { title: 'Half-year management review', held: d(5), period: 'Last six months', attendees: 'Management, department heads' }); e.runTool(A, mr.id, 'compile');
  return e;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.env.DB_PATH ?? 'data/demo.db';
  if (!/demo/.test(path)) { console.error('Demo data is only written to a database with "demo" in its name.'); process.exit(1); }
  for (const x of ['', '-wal', '-shm']) rmSync(path + x, { force: true });
  seed(path);
  console.log(`Demo ready. Start it with: DB_PATH=${path} npm start\nSign in as author, approver, operator, inspector, auditor or admin. Password: ${PASSWORD}`);
}
