import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  stages: { 'Plan and make': ['production_plan', 'work_order', 'line_clearance', 'rework'], 'Process control': ['process_validation', 'sterilization', 'environment'] },
  key: 'production', name: 'Production', purpose: 'Controlled manufacture with a complete device history record.',
  types: {
    work_order: {
      name: 'Work order / batch record', prefix: 'WO', clauses: ['7.5.1', '7.5.8', '7.5.9', '8.2.6'], desc: 'The device history record: materials, operations, operators, equipment, yield and release.', titleT: '{bom} · {lot_no}', due: 'due', panel: 'work_order',
      sections: {
        Order: [ref('bom', 'Device master record', 'bom', { req: 1, l: 1, states: ['approved'] }), num('qty', 'Planned qty', { req: 1, min: 1, l: 1 }), text('lot_no', 'Lot number', { req: 1, l: 1, unique: 1 }), ref('order', 'For sales order', 'sales_order'), date('due', 'Due', { req: 1, l: 1 })],
        Execution: [date('made', 'Date of manufacture'), table('operations', 'Operations', [num('step', 'Step', { req: 1 }), text('operation', 'Operation', { req: 1 }), ref('course', 'Skill needed', 'course'), ref('validation', 'Process validation', 'process_validation'), ref('operator', 'Operator', 'employee'), ref('equipment', 'Equipment', 'equipment'), date('date', 'Date'), text('params', 'Parameters / notes'), select('result', 'Result', PF)]), num('good', 'Good qty', { min: 0 }), num('scrap', 'Scrap qty', { min: 0 }), text('serials', 'Serial numbers'), select('labels', 'Labels and UDI reconciled', YN)],
      },
      flow: {
        initial: 'draft',
        states: { draft: st('Planned', 'open', ['Order']), released: st('Released to floor', 'open'), in_progress: st('In progress', 'open', ['Execution']), completed: st('Awaiting batch release', 'open'), closed: st('Batch released', 'done'), rejected: st('Batch rejected', 'bad'), cancelled: st('Cancelled', 'off') },
        transitions: [tr('release', 'Release to floor', 'draft', 'released', { by: ['manager'], sign: 'Release to production' }), tr('start', 'Start (line clearance needed)', 'released', 'in_progress'), tr('complete', 'Complete manufacture', 'in_progress', 'completed', { needs: ['made', 'operations', 'good', 'scrap', 'labels'], sign: 'Production completion' }), tr('batch_release', 'Batch release', 'completed', 'closed', { by: ['qa:manager'], sign: 'Release for distribution', independent: true }), tr('reject', 'Reject batch', 'completed', 'rejected', { by: ['qa:manager'], sign: 'Rejection', comment: true }), tr('cancel', 'Cancel', ['draft', 'released'], 'cancelled', { by: ['manager'], comment: true })],
      },
    },
    production_plan: {
      name: 'Production plan & MRP', prefix: 'PPL', clauses: ['7.1', '7.5.1'], desc: 'Demand from open sales orders, exploded through the DMR into material shortages.',
      tools: [{ id: 'demand', label: 'Load open order demand' }, { id: 'mrp', label: 'Run MRP' }],
      sections: { Plan: [text('title', 'Plan', { req: 1 }), date('from', 'From', { req: 1, l: 1 }), date('to', 'To', { req: 1, l: 1 }), table('demand', 'Devices to build', [ref('item', 'Item', 'item', { req: 1 }), num('qty', 'Qty', { req: 1, min: 0.0001 })])], 'MRP result': [table('materials', 'Material need', [ref('item', 'Item', 'item'), num('need', 'Needed'), num('stock', 'Released stock'), num('incoming', 'In quarantine / on order'), num('shortage', 'Shortage')]), area('notes', 'Notes')] },
      flow: flows.approval({ needs: ['demand', 'materials'] }),
    },
    line_clearance: {
      name: 'Line clearance & cleanliness', prefix: 'LCL', clauses: ['7.5.2', '7.5.8', '6.4.2'], desc: 'No mix-ups, clean area, right documents before start.', titleT: '{work_order}',
      sections: { Check: [ref('work_order', 'Work order', 'work_order', { req: 1, l: 1 }), text('area', 'Line / area', { req: 1, l: 1 }), select('c_previous', 'Previous product and labels removed', YN, { req: 1 }), select('c_clean', 'Area and equipment clean', YN, { req: 1 }), select('c_documents', 'Correct documents at point of use', YN, { req: 1 }), select('c_materials', 'Materials identified and released', YN, { req: 1 }), date('date', 'Date', { req: 1, l: 1 })] },
      flow: flows.log({ done: 'Cleared' }), also: ['qc'],
    },
    process_validation: {
      name: 'Process validation', prefix: 'PV', clauses: ['7.5.6', '7.5.7'], desc: 'IQ / OQ / PQ for special processes, including sterilization and sealing, with revalidation date.', expiry: 'revalidate',
      sections: { Protocol: [text('title', 'Process', { req: 1 }), select('kind', 'Kind', ['Special process', 'Sterilization', 'Sterile barrier sealing', 'Cleaning', 'Production software'], { req: 1, l: 1 }), refs('equipment', 'Equipment', 'equipment'), area('criteria', 'Acceptance criteria', { req: 1 }), area('statistics', 'Statistical method and sample size rationale', { req: 1 }), area('parameters', 'Validated parameter ranges', { req: 1 })], Report: [select('iq', 'IQ', PF), select('oq', 'OQ', PF), select('pq', 'PQ', PF), num('cpk', 'Process capability Cpk'), area('conclusion', 'Conclusion'), date('revalidate', 'Revalidate by', { l: 1 })] },
      flow: flows.approval({ by: ['qa:manager'], done: 'Validated', needs: ['iq', 'oq', 'pq', 'conclusion', 'revalidate'] }),
    },
    sterilization: {
      name: 'Sterilization batch', prefix: 'STE', clauses: ['7.5.5', '7.5.7'], desc: 'Process parameters traceable to each production batch.', titleT: 'Cycle {cycle}',
      sections: { Cycle: [text('cycle', 'Cycle no.', { req: 1 }), refs('work_orders', 'Work orders in load', 'work_order', { req: 1 }), ref('validation', 'Validated process', 'process_validation', { req: 1, states: ['approved'] }), ref('supplier', 'Contract sterilizer', 'supplier'), select('method', 'Method', ['Ethylene oxide', 'Gamma', 'E-beam', 'Steam', 'Other'], { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), table('parameters', 'Parameters', [text('parameter', 'Parameter', { req: 1 }), text('limits', 'Limits', { req: 1 }), text('actual', 'Actual', { req: 1 }), select('result', 'Result', PF, { req: 1 })], { req: 1 }), select('indicator', 'Biological indicator / dose result', PF, { req: 1 }), select('outcome', 'Outcome', PF, { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['qa:manager', 'qc:manager'], revise: false, done: 'Accepted' }),
    },
    rework: {
      name: 'Rework order', prefix: 'RWK', clauses: ['8.3.4'], desc: 'Approved instruction, adverse effect assessment, then re-inspection.', titleT: '{nc}',
      sections: { Instruction: [ref('nc', 'Nonconformity', 'nc', { req: 1, l: 1 }), ref('lot', 'Lot', 'lot', { req: 1, l: 1 }), num('qty', 'Qty', { req: 1, min: 0.0001 }), area('instruction', 'Rework instruction', { req: 1 }), area('adverse', 'Possible adverse effect of rework on product', { req: 1 })], Execution: [ref('operator', 'Done by', 'employee'), date('date', 'Date'), area('result', 'Result')] },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', ['Instruction']), approved: st('Approved, do rework', 'open', ['Execution']), completed: st('Completed', 'done'), void: st('Void', 'off') }, transitions: [tr('approve', 'Approve instruction', 'draft', 'approved', { by: ['qa:manager'], sign: 'Approval', independent: true }), tr('complete', 'Complete rework', 'approved', 'completed', { needs: ['operator', 'date', 'result'], sign: 'Performed by' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    environment: {
      name: 'Environment monitoring', prefix: 'ENV', clauses: ['6.4.1', '6.4.2'], desc: 'Cleanroom particles, viable counts, pressure, temperature and humidity.', titleT: '{room}', also: ['qc', 'maintenance'],
      sections: { Reading: [text('room', 'Room / zone', { req: 1 }), text('iso_class', 'Cleanliness class', { l: 1 }), date('date', 'Date', { req: 1, l: 1 }), table('readings', 'Readings', [select('parameter', 'Parameter', ['Particles ≥0.5 µm', 'Particles ≥5 µm', 'Viable count', 'Differential pressure', 'Temperature', 'Humidity', 'ESD'], { req: 1 }), text('limit', 'Limit', { req: 1 }), text('actual', 'Actual', { req: 1 }), select('result', 'Result', PF, { req: 1 })], { req: 1 }), area('action', 'Action if failed')] },
      flow: flows.log(),
    },
  },
};
