import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'ehs', name: 'Environment, Health & Safety', icon: 'W', purpose: 'Safe work, waste and environmental duties that protect people and product.',
  types: {
    ehs_incident: {
      name: 'Safety incident / near miss', prefix: 'EHS', clauses: ['6.4.1'], desc: 'Anyone can report. Investigated to prevent recurrence.', open: true, due: 'due',
      sections: { Incident: [text('title', 'What happened', { req: 1 }), select('kind', 'Kind', ['Near miss', 'First aid', 'Injury', 'Spill', 'Fire', 'Property damage'], { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), text('location', 'Location', { req: 1 }), area('immediate', 'Immediate action', { req: 1 }), date('due', 'Investigate by', { req: 1, l: 1 })], Investigation: [area('cause', 'Cause'), area('prevention', 'Prevention'), select('product_affected', 'Product or cleanroom affected', YN)] },
      flow: { initial: 'draft', states: { draft: st('Open', 'open', '*'), completed: st('Closed', 'done'), void: st('Void', 'off') }, transitions: [tr('complete', 'Close', 'draft', 'completed', { by: ['manager'], strict: true, needs: ['cause', 'prevention', 'product_affected'], sign: 'Closure' }), tr('void', 'Void', 'draft', 'void', { by: ['manager'], comment: true })] },
    },
    workplace_risk: {
      name: 'Workplace risk assessment', prefix: 'WRA', clauses: ['6.4.1'], desc: 'Hazards of tasks, chemicals and machines.', expiry: 'review_by',
      sections: { Assessment: [text('title', 'Task or area', { req: 1 }), table('hazards', 'Hazards', [text('hazard', 'Hazard', { req: 1 }), num('severity', 'S 1-5', { req: 1, min: 1, max: 5 }), num('likelihood', 'L 1-5', { req: 1, min: 1, max: 5 }), text('control', 'Control', { req: 1 })], { req: 1 }), text('ppe', 'Protective equipment', { req: 1 }), date('review_by', 'Review by', { req: 1, l: 1 })] },
      flow: flows.approval(),
    },
    waste: {
      name: 'Waste disposal', prefix: 'WST', clauses: ['6.4.2'], desc: 'Hazardous, biomedical and e-waste with manifest.', titleT: '{kind}: {manifest}',
      sections: { Disposal: [select('kind', 'Kind', ['Hazardous', 'Biomedical', 'E-waste', 'Plastic', 'Scrapped product'], { req: 1, l: 1 }), num('qty', 'Quantity (kg)', { req: 1, min: 0 }), date('date', 'Date', { req: 1, l: 1 }), text('contractor', 'Authorised contractor', { req: 1 }), text('manifest', 'Manifest no.', { req: 1 }), select('defaced', 'Product labels defaced', ['Yes', 'No', 'Not applicable'], { req: 1 })] },
      flow: flows.log(),
    },
    safety_inspection: {
      name: 'Safety inspection & drill', prefix: 'SIN', clauses: ['6.3', '6.4.1'], desc: 'Fire, electrical, evacuation and housekeeping checks.', expiry: 'next',
      sections: { Inspection: [text('title', 'Inspection', { req: 1 }), date('date', 'Date', { req: 1, l: 1 }), table('checks', 'Checks', [text('check', 'Check', { req: 1 }), select('result', 'Result', PF, { req: 1 }), text('action', 'Action')], { req: 1 }), date('next', 'Next', { req: 1, l: 1 })] },
      flow: flows.log(),
    },
  },
};
