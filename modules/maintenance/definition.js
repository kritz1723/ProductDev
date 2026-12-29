import { text, area, num, date, select, ref, refs, table, flows, st, tr, YN, PF } from '../../server/dsl.js';
import { FAULTS, REASONS, STAGES, VERDICTS } from './logic.js';
const COPIED = { sys: 1, copied: 1 }; // copied: filled from the plan or by the system, never typed
export default {
  key: 'maintenance', name: 'Maintenance & Calibration', purpose: 'Infrastructure, equipment upkeep and measurement traceability.',
  stages: { Register: ['equipment', 'qualification', 'facility'], Maintain: ['maintenance_plan', 'maintenance_order', 'equipment_check'], Calibrate: ['calibration_plan', 'calibration', 'oot'] },
  types: {
    equipment: {
      name: 'Equipment & instrument', prefix: 'EQP', clauses: ['6.3', '7.6', '7.5.1'], desc: 'Register with qualification, maintenance and calibration due dates.', titleT: '{name} {serial}', expiry: 'cal_due',
      sections: {
        Equipment: [text('name', 'Name', { req: 1 }), text('serial', 'Serial / asset no.', { req: 1, l: 1 }), select('kind', 'Kind', ['Production', 'Measuring', 'Reference standard', 'Test software', 'Utility', 'IT', 'Facility'], { req: 1, l: 1 }), text('location', 'Location', { req: 1 }), text('maker', 'Maker and model'), date('installed', 'In use since')],
        Control: [select('calibrate', 'Needs calibration', YN, { req: 1 }), num('cal_months', 'Calibration interval (months)', { min: 1 }), text('range', 'Range and accuracy'), select('qualify', 'Needs qualification before use', YN), select('pm_stop', 'Stop use when maintenance is overdue', YN), area('product_effect', 'Effect on product quality', { req: 1 })],
        Status: [date('cal_due', 'Calibration due', { sys: 1, l: 1 }), date('pm_due', 'Maintenance due', { sys: 1, l: 1 }), date('qualified', 'Qualified on', { sys: 1 }), text('hold', 'On hold because', { sys: 1 })],
      },
      flow: { initial: 'draft', states: { draft: st('New, not in use', 'open', '*'), active: st('In service', 'done', []), out: st('Out of service', 'bad', ['Equipment', 'Control']), retired: st('Retired', 'off') }, transitions: [tr('activate', 'Put in service', ['draft', 'out'], 'active', { by: ['manager'], sign: 'Approval for use' }), tr('out', 'Take out of service', 'active', 'out', { comment: true }), tr('retire', 'Retire', ['active', 'out', 'draft'], 'retired', { by: ['manager'], comment: true })] },
    },
    qualification: {
      name: 'Equipment qualification', prefix: 'EQQ', clauses: ['6.3', '7.5.6'], desc: 'Shows that equipment is installed and works as intended: when new, moved, repaired or changed.', titleT: '{equipment}: {reason}', also: ['production'],
      sections: { Scope: [ref('equipment', 'Equipment', 'equipment', { req: 1, l: 1 }), select('reason', 'Reason', REASONS, { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), text('use', 'Intended use and limits', { req: 1 })], Tests: [table('tests', 'Tests', [select('stage', 'Stage', STAGES, { req: 1 }), text('test', 'Test', { req: 1 }), text('criterion', 'Acceptance criterion', { req: 1 }), text('found', 'Found'), select('result', 'Result', PF)], { req: 1 })], Result: [area('conclusion', 'Conclusion'), text('deviations', 'Deviations and how they were settled')] },
      flow: flows.approval({ done: 'Qualified', needs: ['conclusion'], revise: false }),
    },
    facility: {
      name: 'Facility & utility', prefix: 'FAC', clauses: ['6.3', '6.4.1', '6.4.2'], desc: 'Buildings, cleanrooms, HVAC, compressed air, water, pest control.', expiry: 'next',
      sections: { Facility: [text('title', 'Facility or utility', { req: 1 }), select('kind', 'Kind', ['Cleanroom', 'HVAC', 'Compressed air', 'Water', 'Power / UPS', 'Pest control', 'Waste', 'Building'], { req: 1, l: 1 }), text('requirement', 'Requirement', { req: 1 }), select('result', 'Last qualification', PF, { req: 1, l: 1 }), date('date', 'Qualified on', { req: 1 }), date('next', 'Requalify by', { req: 1, l: 1 })] },
      flow: flows.approval({ done: 'Qualified' }),
    },
    maintenance_plan: {
      name: 'Maintenance plan', prefix: 'MPL', clauses: ['6.3'], desc: 'What is done to which equipment and how often. The orders open by themselves.',
      sections: { Plan: [text('title', 'Plan', { req: 1 }), refs('equipment', 'Equipment', 'equipment', { req: 1 }), num('months', 'Every (months)', { req: 1, min: 1, l: 1 }), date('start', 'First due', { req: 1, l: 1 })], Tasks: [table('tasks', 'Work in each service', [text('task', 'Task', { req: 1 }), text('limit', 'Limit or what is right', { req: 1 })], { req: 1 }), table('daily', 'Operator checks before use', [text('check', 'Check', { req: 1 }), text('limit', 'Limit or what is right', { req: 1 })])] },
      flow: flows.approval(),
    },
    maintenance_order: {
      name: 'Maintenance order', prefix: 'MNT', clauses: ['6.3'], desc: 'Preventive and breakdown work. Any department can request it.', open: true, due: 'due',
      sections: {
        Request: [text('title', 'Work needed', { req: 1 }), ref('equipment', 'Equipment', 'equipment', { req: 1, l: 1 }), select('kind', 'Kind', ['Preventive', 'Breakdown', 'Modification'], { req: 1, l: 1 }), date('due', 'Due', { req: 1, l: 1 }), date('failed', 'Failed on (breakdown)'), select('stopped', 'Equipment cannot be used', YN), ref('plan', 'Maintenance plan', 'maintenance_plan', { sys: 1 })],
        Work: [table('tasks', 'Tasks of the plan', [text('task', 'Task', COPIED), text('limit', 'Limit or what is right', COPIED), text('found', 'Found'), select('result', 'Result', PF)]), date('done', 'Done on'), text('by', 'Done by'), area('work', 'Work done'), table('parts', 'Parts used', [text('part', 'Part', { req: 1 }), num('qty', 'Qty', { req: 1, min: 0 })]), select('cause', 'Cause (breakdown)', FAULTS), num('downtime', 'Downtime (h)', { min: 0 })],
        Handover: [select('requalify', 'Requalification or recalibration needed', YN), select('c_clean', 'Tools and parts removed, area clean', YN), select('c_test', 'Function tested', YN), select('product', 'Product could be affected', YN)],
      },
      flow: { initial: 'draft', states: { draft: st('Requested', 'open', '*'), working: st('Work started', 'open', ['Work', 'Handover']), completed: st('Completed', 'done'), void: st('Void', 'off') }, transitions: [tr('start', 'Start work', 'draft', 'working', { by: ['member'], strict: true }), tr('complete', 'Complete', ['draft', 'working'], 'completed', { by: ['member'], needs: ['done', 'by', 'work', 'requalify', 'c_clean', 'c_test'], sign: 'Performed by', strict: true }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    equipment_check: {
      name: 'Check before use', prefix: 'ECK', clauses: ['6.3', '7.6'], desc: 'Operator check from the maintenance plan. A failure takes the equipment out of service.', titleT: '{equipment}', also: ['production', 'qc'], tools: [{ id: 'load', label: 'Load the checks' }],
      sections: { Check: [ref('equipment', 'Equipment', 'equipment', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), table('checks', 'Checks', [text('check', 'Check', { req: 1 }), text('limit', 'Limit or what is right'), text('found', 'Found'), select('result', 'Result', PF)]), text('note', 'Note')] },
      flow: flows.log({ done: 'Checked' }),
    },
    calibration_plan: {
      name: 'Calibration procedure', prefix: 'CPL', clauses: ['7.6'], desc: 'Points and tolerances for one kind of instrument.', also: ['qc'],
      sections: { Procedure: [text('title', 'Procedure', { req: 1 }), refs('equipment', 'Instruments', 'equipment', { req: 1 }), select('place', 'Done by', ['Own lab', 'Outside lab'], { req: 1, l: 1 }), text('unit', 'Unit', { req: 1, l: 1 }), text('conditions', 'Conditions', { req: 1 }), area('method', 'Method', { req: 1 })], Points: [table('points', 'Points', [text('what', 'Function or range'), num('nominal', 'Nominal', { req: 1 }), num('tol', 'Tolerance ±', { req: 1, min: 0 })], { req: 1 }), area('basis', 'Why these tolerances are tight enough', { req: 1 })] },
      flow: flows.approval(),
    },
    calibration: {
      name: 'Calibration', prefix: 'CAL', clauses: ['7.6'], desc: 'As-found and as-left results traceable to standards. A failure opens an assessment of everything measured before.', titleT: '{equipment}', also: ['qc'], tools: [{ id: 'points', label: 'Load the points' }],
      sections: {
        Calibration: [ref('equipment', 'Instrument', 'equipment', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), select('place', 'Done by', ['Own lab', 'Outside lab'], { req: 1 }), text('by', 'Person or laboratory', { req: 1 }), text('certificate', 'Certificate no.'), refs('standards', 'Standards used', 'equipment'), text('standard', 'Traceable to', { req: 1 }), text('conditions', 'Conditions')],
        Points: [table('points', 'Points', [text('what', 'Function or range'), num('nominal', 'Nominal', { req: 1 }), num('tol', 'Tolerance ±', { req: 1, min: 0 }), num('found', 'As found'), num('left', 'As left'), num('u', 'Uncertainty ±', { min: 0 }), num('error', 'Error', { sys: 1 }), text('result', 'Result', { sys: 1 })])],
        Result: [select('outcome', 'As-found outcome', PF, { sys: 1, l: 1 }), num('share', 'Largest error, % of tolerance', { sys: 1 }), num('ratio', 'Tolerance to uncertainty', { sys: 1 }), select('usable', 'Usable now', YN, { req: 1 }), area('impact', 'If failed: what was done at once'), num('new_months', 'New interval (months), only to change it', { min: 1, max: 120 }), text('new_why', 'Why the interval changes')],
      },
      flow: flows.log({ done: 'Recorded' }),
    },
    oot: {
      name: 'Out-of-tolerance assessment', prefix: 'OOT', clauses: ['7.6', '8.3.1'], desc: 'Which earlier results and lots a failed instrument touched, and what happens to them.', titleT: '{equipment}', also: ['qc'], due: 'due', tools: [{ id: 'find', label: 'Search again' }],
      sections: { Instrument: [ref('calibration', 'Failed calibration', 'calibration', { req: 1 }), ref('equipment', 'Instrument', 'equipment', { req: 1, l: 1 }), date('from', 'Last known good', { sys: 1 }), date('to', 'Found wrong on', { sys: 1, l: 1 }), text('error', 'Error found', { sys: 1 }), date('due', 'Due', { req: 1, l: 1 })], Results: [table('uses', 'Used for', [ref('record', 'Record', '*', COPIED), ref('lot', 'Lot', 'lot', COPIED), text('note', 'Compared with the limits', COPIED), select('verdict', 'Decision', VERDICTS), text('reason', 'Reason')])], Conclusion: [area('conclusion', 'Conclusion')] },
      flow: flows.approval({ needs: ['conclusion'], revise: false }),
    },
  },
};
