import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN } from '../dsl.js';
export default {
  stages: { 'Before launch': ['device', 'requirement', 'submission', 'registration'], 'After launch': ['pms', 'vigilance', 'recall'] },
  key: 'regulatory', name: 'Regulatory Affairs', purpose: 'Medical device files, market authorisation, standards, vigilance and recalls.',
  types: {
    device: {
      name: 'Medical device file', prefix: 'MDF', clauses: ['4.2.3', '7.2.1'], desc: 'One file per device type or family: description, intended use, labelling, specifications and references.', titleT: '{name}',
      sections: { Device: [text('name', 'Device name', { req: 1 }), text('model', 'Models / variants', { l: 1 }), area('description', 'General description', { req: 1 }), area('intended_use', 'Intended use / purpose', { req: 1 }), select('risk_class', 'Risk class (highest)', ['Class I / A', 'Class IIa / B', 'Class IIb / C', 'Class III / D'], { req: 1, l: 1 }), text('udi_di', 'UDI-DI', { l: 1 }), text('nomenclature', 'GMDN / EMDN code'), select('sterile', 'Supplied sterile', YN, { req: 1 }), select('implantable', 'Implantable', YN, { req: 1 }), select('installation', 'Needs installation', YN, { req: 1 }), select('servicing', 'Needs servicing', YN, { req: 1 })], 'File contents': [area('labelling', 'Labelling and instructions for use'), area('specifications', 'Product specifications'), area('manufacturing', 'Manufacturing, packaging, storage, handling, distribution'), area('measuring', 'Measuring and monitoring procedures'), refs('documents', 'Controlled documents', 'document')] },
      flow: flows.approval({ needs: ['labelling', 'specifications', 'manufacturing', 'measuring'] }),
    },
    requirement: {
      name: 'Regulation & standard', prefix: 'STD', clauses: ['4.1', '7.2.1'], desc: 'Register of applicable regulations and standards with gap assessment.', expiry: 'review_by',
      sections: { Requirement: [text('title', 'Regulation or standard', { req: 1 }), text('edition', 'Edition / version', { req: 1, l: 1 }), multi('markets', 'Markets', '@markets', { req: 1 }), refs('devices', 'Applies to devices', 'device'), area('gap', 'Gap assessment', { req: 1 }), date('review_by', 'Check for new edition by', { req: 1, l: 1 })] },
      flow: flows.approval({ done: 'Current' }),
    },
    submission: {
      name: 'Regulatory submission', prefix: 'SUB', clauses: ['7.2.1', '7.3.9'], desc: 'Dossier preparation, submission and authority questions.', due: 'target',
      sections: { Submission: [text('title', 'Submission', { req: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), select('market', 'Market', '@markets', { req: 1, l: 1 }), text('route', 'Route', { req: 1 }), date('target', 'Target date', { req: 1, l: 1 }), table('dossier', 'Dossier checklist', [text('section', 'Section', { req: 1 }), text('evidence', 'Evidence'), select('ready', 'Ready', YN)])], Outcome: [date('submitted', 'Submitted on'), text('reference', 'Authority reference'), table('questions', 'Questions and responses', [date('date', 'Date'), text('question', 'Question'), text('response', 'Response')]), select('outcome', 'Outcome', ['Granted', 'Refused', 'Withdrawn'], { l: 1 })] },
      flow: { initial: 'draft', states: { draft: st('Preparing', 'open', '*'), submitted: st('Under authority review', 'open', ['Outcome']), closed: st('Closed', 'done'), void: st('Void', 'off') }, transitions: [tr('submit', 'Record as submitted', 'draft', 'submitted', { by: ['manager'], needs: ['submitted', 'dossier'], sign: 'Submission approval' }), tr('close', 'Close with outcome', 'submitted', 'closed', { by: ['manager'], needs: ['outcome'], sign: 'Approval' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    registration: {
      name: 'Market authorisation', prefix: 'REG', clauses: ['4.1', '7.2.2'], desc: 'Licences and certificates. Orders are blocked without a valid one.', titleT: '{device}: {market}', expiry: 'expires',
      sections: { Authorisation: [ref('device', 'Device', 'device', { req: 1, l: 1 }), select('market', 'Market', '@markets', { req: 1, l: 1 }), text('number', 'Licence / certificate no.', { req: 1 }), text('authority', 'Authority or notified body', { req: 1 }), date('issued', 'Issued', { req: 1 }), date('expires', 'Expires', { l: 1 }), area('conditions', 'Conditions')] },
      flow: flows.register({ editActive: [], active: 'Valid' }),
    },
    vigilance: {
      name: 'Vigilance report', prefix: 'VIG', clauses: ['8.2.3'], desc: 'Adverse event reports to authorities against their deadline.', due: 'deadline',
      sections: { Event: [text('title', 'Event', { req: 1 }), ref('complaint', 'Complaint', 'complaint', { l: 1 }), select('market', 'Market', '@markets', { l: 1 }), text('authority', 'Authority'), date('aware', 'Date we became aware', { req: 1 }), select('severity', 'Severity', ['Death', 'Serious deterioration', 'Serious public health threat', 'Malfunction that could recur']), date('deadline', 'Reporting deadline (per local regulation)', { l: 1 }), area('description', 'Description', { req: 1 })], Report: [date('reported', 'Reported on'), text('reference', 'Authority reference'), table('followups', 'Follow-up reports', [date('date', 'Date'), text('summary', 'Summary')])] },
      flow: { initial: 'draft', states: { draft: st('To report', 'open', '*'), submitted: st('Reported', 'open', ['Report']), closed: st('Closed', 'done'), void: st('Not reportable', 'off') }, transitions: [tr('submit', 'Record as reported', 'draft', 'submitted', { by: ['manager'], needs: ['market', 'authority', 'severity', 'deadline', 'reported', 'reference'], sign: 'Submission approval' }), tr('close', 'Final report sent, close', 'submitted', 'closed', { by: ['manager'], sign: 'Approval' }), tr('void', 'Not reportable', 'draft', 'void', { by: ['manager'], comment: true, sign: 'Decision' })] },
    },
    recall: {
      name: 'Advisory notice / recall', prefix: 'FSN', clauses: ['8.3.3', '8.2.3'], desc: 'Field safety actions with a consignee list built from traceability and reconciled to zero.',
      tools: [{ id: 'consignees', label: 'Build consignee list from traceability' }],
      sections: { Decision: [text('title', 'Field action', { req: 1 }), select('kind', 'Kind', ['Advisory notice', 'Correction in field', 'Recall / removal'], { req: 1, l: 1 }), refs('lots', 'Affected lots', 'lot', { req: 1 }), area('hazard', 'Health hazard evaluation', { req: 1 }), area('instructions', 'Instructions to customers', { req: 1 })], Execution: [table('consignees', 'Consignees', [ref('customer', 'Customer', 'customer', { req: 1 }), ref('lot', 'Lot', 'lot', { req: 1 }), num('qty', 'Qty shipped'), date('notified', 'Notified'), date('acknowledged', 'Acknowledged'), num('accounted', 'Qty accounted for')]), area('authority', 'Authority notifications'), area('effectiveness', 'Effectiveness check')] },
      flow: { initial: 'draft', states: { draft: st('Decision', 'open', '*'), active: st('In progress', 'open', ['Execution']), closed: st('Closed', 'done'), void: st('Void', 'off') }, transitions: [tr('start', 'Approve and start', 'draft', 'active', { by: ['manager', 'qa:manager'], sign: 'Approval', needs: ['consignees'] }), tr('close', 'Close', 'active', 'closed', { by: ['qa:manager'], needs: ['authority', 'effectiveness'], sign: 'Closure' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    pms: {
      name: 'Post-market surveillance', prefix: 'PMS', clauses: ['8.2.1', '8.4', '7.1'], desc: 'PMS plan and periodic report feeding risk management and clinical evaluation.', titleT: '{device}: {period}', expiry: 'next',
      sections: { Report: [ref('device', 'Device', 'device', { req: 1, l: 1 }), text('period', 'Period', { req: 1, l: 1 }), area('sources', 'Data sources', { req: 1 }), num('units', 'Units in use'), area('trends', 'Complaint and feedback trends', { req: 1 }), area('literature', 'Literature and similar devices'), area('risk', 'Effect on risk management file', { req: 1 }), area('conclusion', 'Conclusion and actions', { req: 1 }), date('next', 'Next report due', { req: 1, l: 1 })] },
      flow: flows.approval({ revise: false }),
    },
  },
};
