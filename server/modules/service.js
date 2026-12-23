import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'service', name: 'Service', icon: 'V', purpose: 'Installation, servicing and returns, analysed for complaints.',
  types: {
    unit: {
      name: 'Installed base', prefix: 'UNT', clauses: ['7.5.9', '7.5.4'], desc: 'Each unit in the field with its lot, customer and next service date.', titleT: 'SN {serial} · {item}', expiry: 'next_service',
      sections: { Unit: [text('serial', 'Serial no.', { req: 1 }), ref('item', 'Device', 'item', { req: 1, l: 1 }), ref('lot', 'Lot', 'lot', { req: 1 }), ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('dispatch', 'Dispatch', 'dispatch'), text('location', 'Location'), date('warranty', 'Warranty until', { l: 1 }), date('next_service', 'Next service due', { l: 1 })] },
      flow: { initial: 'shipped', states: { shipped: st('Shipped', 'open', '*'), installed: st('In use', 'done', '*'), retired: st('Retired', 'off') }, transitions: [tr('retire', 'Retire', ['shipped', 'installed'], 'retired', { comment: true })] },
    },
    installation: {
      name: 'Installation report', prefix: 'INST', clauses: ['7.5.3'], desc: 'Installed and verified against acceptance criteria, with user training.', titleT: '{unit}',
      sections: { Installation: [ref('unit', 'Unit', 'unit', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), text('engineer', 'Installed by', { req: 1 }), select('agent', 'External agent', YN, { req: 1 }), table('checks', 'Acceptance checks', [text('check', 'Check', { req: 1 }), text('criteria', 'Criteria', { req: 1 }), select('result', 'Result', PF, { req: 1 })], { req: 1 }), area('training', 'Users trained', { req: 1 }), text('accepted_by', 'Accepted by (customer)', { req: 1 }), date('next_service', 'Next service due')] },
      flow: flows.log(),
    },
    service_request: {
      name: 'Service visit', prefix: 'SRV', clauses: ['7.5.4', '8.2.2'], desc: 'Preventive and corrective service. Every report is screened for complaints.', titleT: '{unit}: {problem}', open: true, due: 'due',
      sections: { Request: [ref('unit', 'Unit', 'unit', { req: 1, l: 1 }), select('kind', 'Kind', ['Preventive', 'Corrective', 'Field correction', 'Software update'], { req: 1, l: 1 }), text('problem', 'Reported problem or task', { req: 1 }), date('reported', 'Reported', { req: 1 }), date('due', 'Due', { req: 1, l: 1 })], Report: [date('done', 'Done on'), text('engineer', 'Engineer'), area('findings', 'Findings'), area('work', 'Work done'), table('parts', 'Parts replaced', [ref('lot', 'Part lot', 'lot', { req: 1, states: ['released'] }), num('qty', 'Qty', { req: 1, min: 0.0001 })]), select('test', 'Safety and function test after service', PF), select('is_complaint', 'Does this information meet the definition of a complaint?', YN), area('complaint_reason', 'Reason for that decision'), date('next_service', 'Next service due')] },
      flow: { initial: 'draft', states: { draft: st('Open', 'open', '*'), completed: st('Completed', 'done'), void: st('Void', 'off') }, transitions: [tr('complete', 'Complete and sign', 'draft', 'completed', { needs: ['done', 'engineer', 'findings', 'work', 'test', 'is_complaint', 'complaint_reason'], sign: 'Performed by', strict: true }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    rma: {
      name: 'Returned product (RMA)', prefix: 'RMA', clauses: ['8.3.3', '6.4.2', '7.5.2'], desc: 'Decontaminate, identify, keep separate, evaluate.', titleT: '{customer}: {reason}',
      sections: { Return: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('lot', 'Lot', 'lot', { req: 1, l: 1 }), text('serials', 'Serials'), num('qty', 'Qty', { req: 1, min: 0.0001 }), text('reason', 'Reason', { req: 1 }), ref('complaint', 'Complaint', 'complaint'), date('received', 'Received', { req: 1 }), select('decontaminated', 'Decontaminated', ['Yes', 'No', 'Not needed'], { req: 1 }), text('location', 'Segregated at', { req: 1 })], Evaluation: [area('evaluation', 'Evaluation'), select('disposition', 'Disposition', ['Scrap', 'Repair and return', 'Return to manufacturer', 'Keep for investigation'], { l: 1 })] },
      flow: flows.approval({ by: ['qa:manager', 'manager'], revise: false, done: 'Closed', needs: ['evaluation', 'disposition'] }),
    },
  },
};
