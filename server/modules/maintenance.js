import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'maintenance', name: 'Maintenance & Calibration', icon: 'E', purpose: 'Infrastructure, equipment upkeep and measurement traceability.',
  types: {
    equipment: {
      name: 'Equipment & instrument', prefix: 'EQP', clauses: ['6.3', '7.6', '7.5.1'], desc: 'Register with qualification, maintenance and calibration due dates.', titleT: '{name}', expiry: 'cal_due',
      sections: { Equipment: [text('name', 'Name', { req: 1 }), text('serial', 'Serial / asset no.', { req: 1, l: 1 }), select('kind', 'Kind', ['Production', 'Measuring', 'Test software', 'Utility', 'IT', 'Facility'], { req: 1, l: 1 }), text('location', 'Location', { req: 1 }), select('calibrate', 'Needs calibration', YN, { req: 1 }), num('cal_months', 'Calibration interval (months)', { min: 1 }), text('range', 'Range and accuracy'), num('pm_months', 'Maintenance interval (months)', { min: 1 }), area('product_effect', 'Effect on product quality', { req: 1 })], Status: [date('cal_due', 'Calibration due', { sys: 1, l: 1 }), date('pm_due', 'Maintenance due', { sys: 1, l: 1 })] },
      flow: { initial: 'draft', states: { draft: st('New, not in use', 'open', '*'), active: st('In service', 'done', []), out: st('Out of service', 'bad', ['Equipment']), retired: st('Retired', 'off') }, transitions: [tr('activate', 'Put in service', ['draft', 'out'], 'active', { by: ['manager'], sign: 'Approval for use' }), tr('out', 'Take out of service', 'active', 'out', { comment: true }), tr('retire', 'Retire', ['active', 'out', 'draft'], 'retired', { by: ['manager'], comment: true })] },
    },
    calibration: {
      name: 'Calibration', prefix: 'CAL', clauses: ['7.6'], desc: 'As-found and as-left results traceable to standards. Failure triggers impact assessment.', titleT: '{equipment}', also: ['qc'],
      sections: { Calibration: [ref('equipment', 'Instrument', 'equipment', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), text('by', 'Calibrated by (person / lab)', { req: 1 }), text('certificate', 'Certificate no.', { req: 1 }), text('standard', 'Reference standard and traceability', { req: 1 }), table('points', 'Points', [text('nominal', 'Nominal', { req: 1 }), text('found', 'As found', { req: 1 }), text('left', 'As left'), text('tolerance', 'Tolerance', { req: 1 }), select('result', 'As-found result', PF, { req: 1 })], { req: 1 }), select('outcome', 'As-found outcome', PF, { req: 1, l: 1 }), select('usable', 'Usable after adjustment', YN, { req: 1 }), area('impact', 'If failed: validity of earlier results and product affected')] },
      flow: flows.log({ done: 'Recorded' }),
    },
    maintenance_order: {
      name: 'Maintenance order', prefix: 'MNT', clauses: ['6.3'], desc: 'Preventive and breakdown work. Any department can request it.', open: true, due: 'due',
      sections: { Request: [text('title', 'Work needed', { req: 1 }), ref('equipment', 'Equipment', 'equipment', { req: 1, l: 1 }), select('kind', 'Kind', ['Preventive', 'Breakdown', 'Modification'], { req: 1, l: 1 }), date('due', 'Due', { req: 1, l: 1 })], Work: [date('done', 'Done on'), text('by', 'Done by'), area('work', 'Work done and parts used'), num('downtime', 'Downtime (h)', { min: 0 }), select('requalify', 'Requalification or recalibration needed', YN)] },
      flow: { initial: 'draft', states: { draft: st('Requested', 'open', '*'), completed: st('Completed', 'done'), void: st('Void', 'off') }, transitions: [tr('complete', 'Complete', 'draft', 'completed', { by: ['member'], needs: ['done', 'by', 'work', 'requalify'], sign: 'Performed by', strict: true }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    facility: {
      name: 'Facility & utility', prefix: 'FAC', clauses: ['6.3', '6.4.1', '6.4.2'], desc: 'Buildings, cleanrooms, HVAC, compressed air, water, pest control.', expiry: 'next',
      sections: { Facility: [text('title', 'Facility or utility', { req: 1 }), select('kind', 'Kind', ['Cleanroom', 'HVAC', 'Compressed air', 'Water', 'Power / UPS', 'Pest control', 'Waste', 'Building'], { req: 1, l: 1 }), text('requirement', 'Requirement', { req: 1 }), select('result', 'Last qualification', PF, { req: 1, l: 1 }), date('date', 'Qualified on', { req: 1 }), date('next', 'Requalify by', { req: 1, l: 1 })] },
      flow: flows.approval({ done: 'Qualified' }),
    },
  },
};
