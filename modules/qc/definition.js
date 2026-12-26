import { text, area, num, date, select, ref, refs, table, flows, st, tr, YN, PF } from '../../server/dsl.js';
const results = () => [date('date', 'Date'), table('tests', 'Results', [text('characteristic', 'Characteristic', { req: 1 }), text('spec', 'Specification', { req: 1 }), num('min', 'Min'), num('max', 'Max'), ref('instrument', 'Instrument', 'equipment'), text('measured', 'Measured (several values with a space between)'), select('result', 'Result', PF)]), num('defects', 'Defective units found', { min: 0 }), area('notes', 'Notes')];
const decide = (reject) => ({ initial: 'draft', states: { draft: st('To inspect', 'open', '*'), accepted: st('Accepted', 'done'), rejected: st('Rejected', 'bad'), void: st('Void', 'off') }, transitions: [tr('accept', 'Accept', 'draft', 'accepted', { needs: ['date', 'sample', 'tests', 'defects'], sign: 'Acceptance' }), tr('reject', reject, 'draft', 'rejected', { needs: ['date', 'sample', 'tests', 'defects'], sign: 'Rejection', comment: true }), tr('void', 'Void', 'draft', 'void', { by: ['manager'], comment: true })] });
export default {
  stages: { Inspect: ['inspection', 'process_check', 'retest'], 'Prove and keep': ['certificate', 'retained_sample'], 'Plans and methods': ['inspection_plan', 'test_method'] },
  key: 'qc', name: 'Quality Control', purpose: 'Inspection and test at receipt, in process and before release.',
  types: {
    inspection_plan: {
      name: 'Inspection plan', prefix: 'IP', clauses: ['8.2.6', '7.4.3', '7.1'], desc: 'Characteristics, methods, sampling and acceptance criteria by stage.', titleT: '{stage}: {item}',
      sections: { Plan: [ref('item', 'Item', 'item', { req: 1, l: 1 }), select('stage', 'Stage', ['Incoming', 'In-process', 'Final'], { req: 1, l: 1 }), num('step', 'In-process: after production step'), select('sampling', 'Sampling', ['100 %', 'AQL (ISO 2859-1, level II, normal)', 'Fixed sample'], { req: 1, l: 1 }), select('aql', 'AQL %', ['0.10', '0.15', '0.25', '0.40', '0.65', '1.0', '1.5', '2.5', '4.0', '6.5']), num('fixed', 'Fixed sample size', { min: 1 }), area('rationale', 'Sampling rationale', { req: 1 }), table('characteristics', 'Characteristics', [text('characteristic', 'Characteristic', { req: 1 }), text('spec', 'Specification', { req: 1 }), text('method', 'Method', { req: 1 }), num('min', 'Min'), num('max', 'Max')], { req: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'] }),
    },
    inspection: {
      name: 'Inspection & test record', prefix: 'INS', clauses: ['8.2.6', '7.4.3', '7.6'], desc: 'Results, instruments and decision. A failure raises an NC and blocks the lot.', titleT: '{stage}: {lot}',
      sections: { Subject: [select('stage', 'Stage', ['Incoming', 'Final', 'Re-inspection'], { req: 1, l: 1 }), ref('lot', 'Lot', 'lot', { req: 1, l: 1 }), ref('source', 'Source', '*'), ref('plan', 'Inspection plan', 'inspection_plan', { states: ['approved'] }), text('sampling', 'Sampling', { l: 1 }), text('severity', 'Inspection level', { sys: 1 }), num('sample', 'Sample size', { min: 1 })], Results: results() },
      flow: decide('Reject'),
    },
    process_check: {
      name: 'In-process check', prefix: 'IPC', clauses: ['8.2.6', '8.2.5', '7.5.1'], desc: 'Checks on the line, opened from the plan when a batch starts. The batch cannot be completed while one is open or failed.', titleT: '{name} · {work_order}', also: ['production'],
      sections: { Subject: [text('name', 'What is checked', { req: 1 }), ref('work_order', 'Work order', 'work_order', { req: 1, l: 1 }), select('kind', 'Kind', ['First piece', 'In-process', 'Last piece'], { req: 1, l: 1 }), num('step', 'After step', { l: 1 }), ref('plan', 'Inspection plan', 'inspection_plan', { states: ['approved'] }), text('sampling', 'Sampling'), num('sample', 'Sample size', { min: 1 })], Results: results() },
      flow: decide('Reject'),
    },
    retest: {
      name: 'Failed result investigation', prefix: 'FRI', clauses: ['8.2.6', '8.3.1', '7.6'], desc: 'Finds out whether the product or the measurement was wrong. Only a proven measurement error allows a new test.', titleT: '{characteristic}: {result}',
      sections: {
        'Failed result': [ref('result', 'Inspection or check', ['inspection', 'process_check'], { req: 1, l: 1, states: ['draft'] }), text('characteristic', 'Characteristic', { req: 1, l: 1 }), text('found', 'Result found', { req: 1 })],
        Investigation: [select('c_instrument', 'Instrument calibrated and working', YN), select('c_sample', 'Right sample, not damaged', YN), select('c_method', 'Method followed as written', YN), select('c_person', 'Inspector trained for the method', YN), select('c_record', 'Reading and calculation correct', YN), area('cause', 'What was found'), select('outcome', 'Conclusion', ['Measurement error proven', 'Result confirmed'], { l: 1 }), area('evidence', 'Evidence')],
      },
      flow: flows.approval({ by: ['manager', 'qa:manager'], revise: false, done: 'Concluded', needs: ['c_instrument', 'c_sample', 'c_method', 'c_person', 'c_record', 'cause', 'outcome', 'evidence'] }),
    },
    certificate: {
      name: 'Certificate of conformity', prefix: 'COC', clauses: ['8.2.6', '7.5.9', '4.2.5'], desc: 'For one released lot, with its accepted results. Can be withdrawn.', titleT: '{lot}', tools: [{ id: 'results', label: 'Fill from the final inspection' }],
      sections: { Certificate: [ref('lot', 'Lot', 'lot', { req: 1, l: 1, states: ['released'] }), ref('customer', 'Customer', 'customer', { l: 1 }), ref('order', 'Sales order', 'sales_order'), num('qty', 'Quantity', { req: 1, min: 0.0001 }), date('made', 'Date of manufacture'), date('expiry', 'Expiry'), area('statement', 'Statement', { req: 1 }), table('results', 'Results', [text('characteristic', 'Characteristic', { req: 1 }), text('spec', 'Specification', { req: 1 }), text('found', 'Result', { req: 1 })])] },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', '*'), issued: st('Issued', 'done'), withdrawn: st('Withdrawn', 'bad'), void: st('Void', 'off') }, transitions: [tr('issue', 'Issue', 'draft', 'issued', { by: ['manager', 'qa:manager'], sign: 'Certified by', needs: ['results'] }), tr('withdraw', 'Withdraw', 'issued', 'withdrawn', { by: ['manager', 'qa:manager'], sign: 'Withdrawal', comment: true }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    retained_sample: {
      name: 'Retained sample', prefix: 'RTS', clauses: ['8.2.6', '7.5.11', '4.2.5'], desc: 'Units kept back from a lot, where they are and until when. Taken out of stock.', titleT: '{lot}', expiry: 'keep_until',
      sections: { Sample: [ref('lot', 'Lot', 'lot', { req: 1, l: 1 }), num('qty', 'Units kept', { req: 1, min: 0.0001, l: 1 }), text('place', 'Where', { req: 1, l: 1 }), date('taken', 'Taken on', { req: 1 }), date('keep_until', 'Keep until', { req: 1, l: 1 }), text('storage', 'Storage conditions')], End: [date('ended', 'Taken out on'), select('use', 'What for', ['Test for a complaint', 'Stability test', 'Destroyed after the keeping time', 'Other']), area('result', 'Result')] },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', ['Sample']), kept: st('In storage', 'done', ['End']), ended: st('Used or destroyed', 'off'), void: st('Void', 'off') }, transitions: [tr('keep', 'Put in storage', 'draft', 'kept', { sign: 'Performed by' }), tr('end', 'Use or destroy', 'kept', 'ended', { needs: ['ended', 'use'], sign: 'Performed by' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    test_method: {
      name: 'Test method validation', prefix: 'TMV', clauses: ['8.2.6', '7.6', '8.1'], desc: 'Gauge R&R and method validation, so results can be trusted.',
      sections: { Study: [text('title', 'Method', { req: 1 }), select('kind', 'Study', ['Gauge R&R', 'Attribute agreement', 'Accuracy / linearity', 'Stability'], { req: 1, l: 1 }), refs('equipment', 'Equipment', 'equipment'), text('criteria', 'Acceptance criteria', { req: 1 })], Readings: [table('readings', 'Readings', [text('who', 'Inspector', { req: 1 }), text('part', 'Part', { req: 1 }), num('t1', 'Trial 1', { req: 1 }), num('t2', 'Trial 2', { req: 1 }), num('t3', 'Trial 3')])], Result: [num('grr', '% study variation (GRR)', { min: 0, l: 1 }), num('ndc', 'Categories it can tell apart', { sys: 1 }), area('result', 'Result', { req: 1 }), select('outcome', 'Outcome', PF, { req: 1, l: 1 }), area('why', 'Why a GRR of 10 to 30 % is acceptable here')] },
      flow: flows.approval({ by: ['manager', 'qa:manager'] }),
    },
  },
};
