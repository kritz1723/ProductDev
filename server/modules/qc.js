import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'qc', name: 'Quality Control', icon: 'Q', purpose: 'Inspection and test at receipt, in process and before release.',
  types: {
    inspection_plan: {
      name: 'Inspection plan', prefix: 'IP', clauses: ['8.2.6', '7.4.3', '7.1'], desc: 'Characteristics, methods, sampling and acceptance criteria by stage.', titleT: '{stage}: {item}',
      sections: { Plan: [ref('item', 'Item', 'item', { req: 1, l: 1 }), select('stage', 'Stage', ['Incoming', 'In-process', 'Final'], { req: 1, l: 1 }), select('sampling', 'Sampling', ['100 %', 'AQL (ISO 2859-1, level II, normal)', 'Fixed sample'], { req: 1, l: 1 }), select('aql', 'AQL %', ['0.10', '0.15', '0.25', '0.40', '0.65', '1.0', '1.5', '2.5', '4.0', '6.5']), num('fixed', 'Fixed sample size', { min: 1 }), area('rationale', 'Sampling rationale', { req: 1 }), table('characteristics', 'Characteristics', [text('characteristic', 'Characteristic', { req: 1 }), text('spec', 'Specification', { req: 1 }), text('method', 'Method', { req: 1 }), num('min', 'Min'), num('max', 'Max')], { req: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'] }),
    },
    inspection: {
      name: 'Inspection & test record', prefix: 'INS', clauses: ['8.2.6', '7.4.3', '7.6'], desc: 'Results, instruments and decision. A failure raises an NC and blocks the lot.', titleT: '{stage}: {lot}',
      sections: { Subject: [select('stage', 'Stage', ['Incoming', 'In-process', 'Final', 'Re-inspection'], { req: 1, l: 1 }), ref('lot', 'Lot', 'lot', { req: 1, l: 1 }), ref('source', 'Source', '*'), ref('plan', 'Inspection plan', 'inspection_plan', { states: ['approved'] }), text('sampling', 'Sampling', { l: 1 }), num('sample', 'Sample size', { min: 1 })], Results: [date('date', 'Date'), table('tests', 'Results', [text('characteristic', 'Characteristic', { req: 1 }), text('spec', 'Specification', { req: 1 }), num('min', 'Min'), num('max', 'Max'), ref('instrument', 'Instrument', 'equipment'), text('measured', 'Measured'), select('result', 'Result', PF)]), num('defects', 'Defective units found', { min: 0 }), area('notes', 'Notes')] },
      flow: { initial: 'draft', states: { draft: st('To inspect', 'open', '*'), accepted: st('Accepted', 'done'), rejected: st('Rejected', 'bad'), void: st('Void', 'off') }, transitions: [tr('accept', 'Accept', 'draft', 'accepted', { needs: ['date', 'sample', 'tests', 'defects'], sign: 'Acceptance' }), tr('reject', 'Reject', 'draft', 'rejected', { needs: ['date', 'sample', 'tests', 'defects'], sign: 'Rejection', comment: true }), tr('void', 'Void', 'draft', 'void', { by: ['manager'], comment: true })] },
    },
    test_method: {
      name: 'Test method validation', prefix: 'TMV', clauses: ['8.2.6', '7.6', '8.1'], desc: 'Gauge R&R and method validation, so results can be trusted.',
      sections: { Study: [text('title', 'Method', { req: 1 }), select('kind', 'Study', ['Gauge R&R', 'Attribute agreement', 'Accuracy / linearity', 'Stability'], { req: 1, l: 1 }), refs('equipment', 'Equipment', 'equipment'), num('grr', '% study variation (GRR)', { min: 0, l: 1 }), text('criteria', 'Acceptance criteria', { req: 1 }), area('result', 'Result', { req: 1 }), select('outcome', 'Outcome', PF, { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'] }),
    },
  },
};
