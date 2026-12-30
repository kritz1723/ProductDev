import { text, area, num, date, select, multi, ref, refs, table, flows, st, tr, YN } from '../../server/dsl.js';
import { CHANGE_Q, CLASS, EU_RULES, SETS, TRAITS } from './sets.js';
const device = ref('device', 'Device', 'device', { req: 1, l: 1 }), market = select('market', 'Market', '@markets', { req: 1, l: 1 });
export const PARTIES = ['Authorised agent (India)', 'Authorised representative (EU)', 'EUDAMED actor (SRN)', 'Person responsible, PRRC (EU)', 'Liability insurance', 'Establishment registration (US)', 'US agent', 'Notified body', 'Importer or distributor', 'Other'];
export const READY = ['Yes', 'No', 'Not needed'];
export const GRANTS = ['Licence', 'Online registration (Class A)', 'EU certificate', 'EU own declaration (Class I)', '510(k) clearance', 'Other'];
export default {
  stages: { Plan: ['device', 'requirement', 'reg_party'], 'Get approval': ['principles', 'submission', 'declaration', 'registration'], 'Keep approval': ['reg_change', 'pms', 'vigilance', 'recall'] },
  key: 'regulatory', name: 'Regulatory Affairs', purpose: 'What India, the European Union and the United States ask of each device, what proves it, and by when.',
  types: {
    device: {
      name: 'Medical device file', prefix: 'MDF', clauses: ['4.2.3', '7.2.1'], desc: 'One file per device type or family. Markets, class and properties decide which requirements apply.', titleT: '{name}',
      sections: {
        Device: [text('name', 'Device name', { req: 1 }), text('model', 'Models / variants', { l: 1 }), area('description', 'General description', { req: 1 }), area('intended_use', 'Intended use / purpose', { req: 1 }), select('risk_class', 'Risk class (highest)', ['Class I / A', 'Class IIa / B', 'Class IIb / C', 'Class III / D'], { req: 1, l: 1 }), text('udi_di', 'UDI-DI', { l: 1 }), text('nomenclature', 'GMDN / EMDN code'), select('sterile', 'Supplied sterile', YN, { req: 1 }), select('implantable', 'Implantable', YN, { req: 1 }), select('installation', 'Needs installation', YN, { req: 1 }), select('servicing', 'Needs servicing', YN, { req: 1 })],
        Markets: [multi('markets', 'Markets we sell in or plan to', '@markets'), multi('traits', 'Properties of the device', TRAITS), select('class_in', 'Class in India', CLASS.India), select('origin', 'India: where it is made', ['Made in India', 'Imported into India']), select('predicate_in', 'India: a similar device is already approved', YN), select('class_eu', 'Class in the EU', CLASS['European Union']), select('rule_eu', 'EU classification rule', EU_RULES), text('basic_udi', 'Basic UDI-DI (EU)'), select('eu_maker', 'We have our seat in the EU', YN), select('class_us', 'Class in the US', CLASS['United States']), text('product_code', 'US product code and regulation number'), select('us_maker', 'We are based in the US', YN)],
        'File contents': [area('labelling', 'Labelling and instructions for use'), area('specifications', 'Product specifications'), area('manufacturing', 'Manufacturing, packaging, storage, handling, distribution'), area('measuring', 'Measuring and monitoring procedures'), refs('documents', 'Controlled documents', 'document')],
      },
      flow: flows.approval({ needs: ['labelling', 'specifications', 'manufacturing', 'measuring'] }),
    },
    requirement: {
      name: 'Regulation & standard', prefix: 'STD', clauses: ['4.1', '7.2.1'], desc: 'Register of applicable regulations and standards with gap assessment.', expiry: 'review_by',
      sections: { Requirement: [text('title', 'Regulation or standard', { req: 1 }), text('edition', 'Edition / version', { req: 1, l: 1 }), multi('markets', 'Markets', '@markets', { req: 1 }), refs('devices', 'Applies to devices', 'device'), area('gap', 'Gap assessment', { req: 1 }), date('review_by', 'Check for new edition by', { req: 1, l: 1 })] },
      flow: flows.approval({ done: 'Current' }),
    },
    reg_party: {
      name: 'Agent, representative or registration', prefix: 'RPT', clauses: ['4.1', '5.5.1'], desc: 'Who acts for the company in a market, and company registrations with their number and end date.', titleT: '{role}: {name}', expiry: 'expires',
      sections: { Entry: [select('role', 'Role', PARTIES, { req: 1, l: 1 }), text('name', 'Person or company', { req: 1 }), text('number', 'Number (SRN, FEI, licence, policy)', { l: 1 }), area('proof', 'Qualification, mandate or contract', { req: 1 }), text('contact', 'Contact'), date('from', 'Valid from', { req: 1 }), date('expires', 'Valid until (blank = no end)', { l: 1 })] },
      flow: flows.register({ editActive: [] }),
    },
    principles: {
      name: 'Essential principles checklist', prefix: 'EPC', clauses: ['7.2.1', '4.2.3'], desc: 'Each principle: does it apply, which standard shows it, and where the proof is. For India and the EU.', titleT: '{device}: {market}',
      tools: [{ id: 'fill', label: 'Load the principles and look for proof' }],
      sections: { Checklist: [device, select('market', 'Set', SETS.slice(0, 2), { req: 1, l: 1 }), table('rows', 'Principles', [text('no', 'No.', { req: 1 }), text('what', 'Principle', { req: 1 }), select('applies', 'Applies', YN), text('standard', 'Standard, or why it does not apply'), text('evidence', 'Proof'), ref('record', 'Record', '*')])] },
      flow: flows.approval({ needs: ['rows'] }),
    },
    submission: {
      name: 'Regulatory submission', prefix: 'SUB', clauses: ['7.2.1', '7.3.9'], desc: 'The dossier with its checklist, the questions of the authority and the outcome.', due: 'target', dueStates: ['draft'],
      tools: [{ id: 'checklist', label: 'Load the checklist and look for proof' }, { id: 'compare', label: 'Load the comparison with the predicate (US)' }],
      sections: {
        Submission: [text('title', 'Submission', { req: 1 }), device, market, text('route', 'Route'), date('target', 'Target date', { req: 1, l: 1 }), table('dossier', 'Dossier checklist', [text('section', 'Section', { req: 1 }), text('rule', 'Rule'), text('evidence', 'Proof, or why it is not needed'), ref('record', 'Record', '*'), select('ready', 'Checked and ready', READY)])],
        'Predicate (US)': [text('predicate', 'Predicate device and maker'), text('predicate_no', 'Its 510(k) number'), table('compare', 'Comparison', [text('point', 'Point', { req: 1 }), text('ours', 'Our device'), text('theirs', 'Predicate'), select('same', 'Same', YN), text('why', 'If different: why it is as safe and effective')])],
        Outcome: [date('submitted', 'Submitted on'), text('reference', 'Authority reference'), table('questions', 'Questions and responses', [date('date', 'Received'), text('question', 'Question'), date('due', 'Answer by'), text('response', 'Response'), date('answered', 'Answered')]), select('outcome', 'Outcome', ['Granted', 'Refused', 'Withdrawn'], { l: 1 }), date('decided', 'Decided on'), text('granted_no', 'Number granted')],
      },
      flow: { initial: 'draft', states: { draft: st('Preparing', 'open', '*'), submitted: st('Under authority review', 'open', ['Outcome']), closed: st('Closed', 'done'), void: st('Void', 'off') }, transitions: [tr('submit', 'Record as submitted', 'draft', 'submitted', { by: ['manager'], needs: ['route', 'submitted', 'dossier'], sign: 'Submission approval' }), tr('close', 'Close with outcome', 'submitted', 'closed', { by: ['manager'], needs: ['outcome', 'decided'], sign: 'Approval' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    declaration: {
      name: 'EU declaration of conformity', prefix: 'EUD', clauses: ['7.2.1', '4.2.3'], desc: 'The ten points of Annex IV. It is signed once everything behind it is approved.', titleT: '{device}: declaration',
      tools: [{ id: 'fill', label: 'Fill from the device and registrations' }],
      sections: { Declaration: [device, text('maker', 'Manufacturer: name, trade name, address', { req: 1 }), text('srn', 'SRN'), text('ar', 'Authorised representative'), text('basic_udi', 'Basic UDI-DI', { req: 1 }), text('product', 'Product, code or catalogue numbers', { req: 1 }), area('purpose', 'Intended purpose', { req: 1 }), text('class', 'Risk class and rule', { req: 1 }), area('conforms', 'Rules it conforms to', { req: 1 }), area('specs', 'Common specifications and standards used'), text('body', 'Notified body: name and number'), text('procedure', 'Conformity assessment and certificate number'), area('more', 'More information'), text('place', 'Place of issue', { req: 1 }), text('signatory', 'Name and function of the person who signs', { req: 1 })] },
      flow: flows.approval({ meaning: 'Declared under our sole responsibility' }),
    },
    registration: {
      name: 'Market authorisation', prefix: 'REG', clauses: ['4.1', '7.2.2'], desc: 'Licences, certificates and clearances. Orders are blocked without a valid one.', titleT: '{device}: {market}', expiry: 'expires',
      sections: { Authorisation: [device, market, select('grant', 'Kind', GRANTS), text('number', 'Licence / certificate no.', { req: 1 }), text('authority', 'Authority or notified body', { req: 1 }), date('issued', 'Issued', { req: 1 }), date('expires', 'Expires (blank = no end date)', { l: 1 }), ref('submission', 'Submission', 'submission'), area('conditions', 'Conditions')], Fees: [table('fees', 'Retention fees paid (India)', [date('paid', 'Paid on', { req: 1 }), text('reference', 'Receipt')]), date('fee_due', 'Next retention fee due', { sys: 1 }), date('fee_stop', 'Lapses if the fee is not paid by', { sys: 1 })] },
      flow: flows.register({ editActive: ['Fees'], active: 'Valid' }),
    },
    reg_change: {
      name: 'Regulatory change check', prefix: 'RCA', clauses: ['7.3.9', '4.1', '7.2.1'], desc: 'Thirteen questions decide in each market: approval first, tell afterwards, or keep a note.', due: 'planned', dueStates: ['draft', 'review'],
      sections: {
        Change: [text('title', 'Change', { req: 1 }), device, refs('source', 'Caused by', ['design_change', 'change_request', 'supplier_change', 'capa']), area('description', 'What changes, and why', { req: 1 }), date('planned', 'Planned use from', { req: 1, l: 1 })],
        'What it touches': CHANGE_Q.map(([k, q]) => select(k, q, YN)),
        Decision: [area('reasons', 'Reasons for the answers'), table('results', 'Result in each market', [text('market', 'Market', { sys: 1 }), text('result', 'Result', { sys: 1 }), text('action', 'What to do', { sys: 1 }), text('rule', 'Rule', { sys: 1 })], { sys: 1 })],
        'Follow-up': [date('used', 'Change in use since'), table('actions', 'Authorities', [text('market', 'Market', { req: 1 }), text('action', 'What to do'), select('when', 'When', ['Before use', 'After use', 'On file']), date('by', 'By'), date('done', 'Approved or told on'), text('reference', 'Reference, or why not needed')])],
      },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', '*'), review: st('In review', 'open'), approved: st('To carry out', 'open', ['Follow-up']), completed: st('Completed', 'done'), void: st('Void', 'off') }, transitions: [tr('submit', 'Submit for review', 'draft', 'review', { needs: [...CHANGE_Q.map(([k]) => k), 'reasons'] }), tr('return', 'Return to draft', 'review', 'draft', { by: ['manager'], comment: true }), tr('approve', 'Approve the decision', 'review', 'approved', { by: ['manager'], sign: 'Approval', independent: true }), tr('complete', 'Everything is done', 'approved', 'completed', { by: ['manager'], needs: ['used'], sign: 'Approval' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    pms: {
      name: 'Post-market surveillance', prefix: 'PMS', clauses: ['8.2.1', '8.4', '7.1'], desc: 'Plan and periodic report. Feeds risk management and clinical evaluation. The next date may not be later than the rules allow.', titleT: '{device}: {period}', expiry: 'next',
      sections: { Report: [device, select('kind', 'Kind', ['Plan', 'Report', 'Periodic safety report (PSUR)']), text('period', 'Period', { req: 1, l: 1 }), area('sources', 'Data sources', { req: 1 }), num('units', 'Units in use'), area('trends', 'Complaint and feedback trends', { req: 1 }), area('literature', 'Literature and similar devices'), area('risk', 'Effect on risk management file', { req: 1 }), area('conclusion', 'Conclusion and actions', { req: 1 }), date('next', 'Next report due', { req: 1, l: 1 })] },
      flow: flows.approval({ revise: false }),
    },
    vigilance: {
      name: 'Vigilance report', prefix: 'VIG', clauses: ['8.2.3'], desc: 'Adverse event reports to authorities. The last day is calculated for each market.', due: 'deadline', dueStates: ['draft'],
      sections: { Event: [text('title', 'Event', { req: 1 }), ref('complaint', 'Complaint', 'complaint', { l: 1 }), select('market', 'Market', '@markets', { l: 1 }), text('authority', 'Authority'), date('aware', 'Date we became aware', { req: 1 }), select('severity', 'Severity', ['Death', 'Serious deterioration', 'Serious public health threat', 'Malfunction that could recur']), select('anticipated', 'A known side effect, at the expected rate', YN), date('deadline', 'Reporting deadline', { l: 1 }), area('description', 'Description', { req: 1 })], Report: [date('reported', 'Reported on'), text('reference', 'Authority reference'), area('late', 'If late: why'), table('followups', 'Follow-up reports', [date('due', 'Due'), date('date', 'Sent'), text('summary', 'Summary')])] },
      flow: { initial: 'draft', states: { draft: st('To report', 'open', '*'), submitted: st('Reported', 'open', ['Report']), closed: st('Closed', 'done'), void: st('Not reportable', 'off') }, transitions: [tr('submit', 'Record as reported', 'draft', 'submitted', { by: ['manager'], needs: ['market', 'authority', 'severity', 'deadline', 'reported', 'reference'], sign: 'Submission approval' }), tr('close', 'Final report sent, close', 'submitted', 'closed', { by: ['manager'], sign: 'Approval' }), tr('void', 'Not reportable', 'draft', 'void', { by: ['manager'], comment: true, sign: 'Decision' })] },
    },
    recall: {
      name: 'Advisory notice / recall', prefix: 'FSN', clauses: ['8.3.3', '8.2.3'], desc: 'Field safety actions with a consignee list built from traceability, reconciled to zero, and reported in each market.',
      tools: [{ id: 'consignees', label: 'Build consignee list from traceability' }, { id: 'reports', label: 'List the authorities to tell' }],
      sections: { Decision: [text('title', 'Field action', { req: 1 }), select('kind', 'Kind', ['Advisory notice', 'Correction in field', 'Recall / removal'], { req: 1, l: 1 }), refs('lots', 'Affected lots', 'lot', { req: 1 }), date('aware', 'Date we became aware'), area('hazard', 'Health hazard evaluation', { req: 1 }), area('instructions', 'Instructions to customers', { req: 1 })], Execution: [table('consignees', 'Consignees', [ref('customer', 'Customer', 'customer', { req: 1 }), ref('lot', 'Lot', 'lot', { req: 1 }), num('qty', 'Qty shipped'), date('notified', 'Notified'), date('acknowledged', 'Acknowledged'), num('accounted', 'Qty accounted for')]), table('reports', 'Reports to authorities', [text('market', 'Market', { req: 1 }), text('rule', 'When, and by which rule'), date('by', 'Last day'), date('sent', 'Sent'), text('reference', 'Reference, or why no report is needed')]), area('authority', 'Authority notifications'), area('effectiveness', 'Effectiveness check')] },
      flow: { initial: 'draft', states: { draft: st('Decision', 'open', '*'), active: st('In progress', 'open', ['Execution']), closed: st('Closed', 'done'), void: st('Void', 'off') }, transitions: [tr('start', 'Approve and start', 'draft', 'active', { by: ['manager', 'qa:manager'], sign: 'Approval', needs: ['consignees'] }), tr('close', 'Close', 'active', 'closed', { by: ['qa:manager'], needs: ['authority', 'effectiveness'], sign: 'Closure' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
  },
};
