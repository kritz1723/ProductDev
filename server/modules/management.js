import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN } from '../dsl.js';
export default {
  stages: { Direction: ['policy', 'objective', 'process_map', 'qms_plan'], Organisation: ['org_role', 'communication', 'resource_request'], Review: ['mgmt_review', 'action_item'] },
  key: 'management', name: 'Management', purpose: 'Direction, objectives, resources and review of the quality system.',
  types: {
    policy: {
      name: 'Quality policy', prefix: 'POL', clauses: ['5.1', '5.3'], desc: 'Approved quality policy and QMS scope, with justified exclusions.',
      sections: { Policy: [text('title', 'Title', { req: 1 }), area('statement', 'Policy statement', { req: 1 }), area('scope', 'QMS scope', { req: 1 }), area('exclusions', 'Exclusions / non-applicable clauses and justification'), date('effective', 'Effective date', { req: 1, l: 1 })] },
      flow: flows.approval({ done: 'Effective' }),
    },
    objective: {
      name: 'Quality objective', prefix: 'OBJ', clauses: ['5.4.1', '8.4'], desc: 'Measurable objectives by function, with target and periodic actuals.', due: 'due', expiry: null,
      sections: {
        Objective: [text('title', 'Objective', { req: 1 }), select('department', 'Department', '@departments', { req: 1, l: 1 }), text('measure', 'How it is measured', { req: 1 }), num('target', 'Target', { req: 1, l: 1 }), select('direction', 'Good is', ['At or above target', 'At or below target'], { req: 1 }), text('unit', 'Unit'), user('owner', 'Owner', { req: 1, l: 1 }), date('due', 'Achieve by', { l: 1 })],
        Results: [table('results', 'Actuals', [text('period', 'Period', { req: 1 }), num('actual', 'Actual', { req: 1 }), text('comment', 'Comment')])],
      },
      flow: {
        initial: 'draft',
        states: { draft: st('Draft', 'open', '*'), active: st('Active', 'open', ['Results']), achieved: st('Achieved', 'done'), missed: st('Not achieved', 'bad'), void: st('Void', 'off') },
        transitions: [tr('activate', 'Activate', 'draft', 'active', { by: ['manager'], sign: 'Approval' }), tr('achieve', 'Close as achieved', 'active', 'achieved', { by: ['manager'], needs: ['results'] }), tr('miss', 'Close as not achieved', 'active', 'missed', { by: ['manager'], needs: ['results'], comment: true }), tr('void', 'Void', 'draft', 'void', { comment: true })],
      },
    },
    process_map: {
      name: 'QMS process', prefix: 'PRO', clauses: ['4.1', '4.1.5', '8.2.5'], desc: 'Process register: inputs, outputs, interaction, risk and controls, including outsourced processes.',
      sections: { Process: [text('title', 'Process', { req: 1 }), select('department', 'Owning department', '@departments', { req: 1, l: 1 }), user('owner', 'Process owner', { req: 1, l: 1 }), area('inputs', 'Inputs', { req: 1 }), area('outputs', 'Outputs', { req: 1 }), refs('interacts', 'Interacts with', 'process_map'), select('risk', 'Risk to product / compliance', ['Low', 'Medium', 'High'], { req: 1, l: 1 }), area('controls', 'Controls proportionate to risk', { req: 1 }), text('kpi', 'Performance indicator', { req: 1 }), select('outsourced', 'Outsourced', YN, { req: 1, l: 1 }), ref('supplier', 'Outsourced to', 'supplier'), refs('documents', 'Governing documents', 'document')] },
      flow: flows.approval(),
    },
    org_role: {
      name: 'Responsibility & authority', prefix: 'ROL', clauses: ['5.5.1', '5.5.2'], desc: 'Appointments including the management representative and person responsible for regulatory compliance.',
      sections: { Appointment: [text('title', 'Role', { req: 1 }), select('kind', 'Appointment type', ['Management representative', 'Regulatory responsible person', 'Department head', 'Batch release authority', 'Deputy', 'Other'], { req: 1, l: 1 }), ref('employee', 'Appointee', 'employee', { req: 1, l: 1, states: ['active'] }), area('responsibilities', 'Responsibilities', { req: 1 }), area('authority', 'Authority', { req: 1 }), ref('deputy', 'Deputy', 'employee'), date('effective', 'Effective from', { req: 1 })] },
      flow: flows.approval(),
    },
    qms_plan: {
      name: 'QMS change plan', prefix: 'QPL', clauses: ['5.4.2', '4.1'], desc: 'Plans changes to the QMS so its integrity is kept.', due: 'due',
      sections: { Plan: [text('title', 'Change', { req: 1 }), area('reason', 'Reason and expected result', { req: 1 }), area('qms_impact', 'Impact on QMS', { req: 1 }), area('product_impact', 'Impact on devices produced', { req: 1 }), area('regulatory_impact', 'Regulatory impact', { req: 1 }), user('owner', 'Owner', { req: 1, l: 1 }), date('due', 'Complete by', { req: 1, l: 1 }), table('tasks', 'Tasks', [text('task', 'Task', { req: 1 }), user('who', 'Who'), date('due', 'Due'), select('done', 'Done', YN)])] },
      flow: flows.approval(),
    },
    mgmt_review: {
      name: 'Management review', prefix: 'MR', clauses: ['5.6', '5.1', '5.2', '8.4'], desc: 'All review inputs, compiled from live data, with decisions and actions.', due: 'held',
      tools: [{ id: 'compile', label: 'Fill inputs from live data' }],
      sections: {
        Meeting: [text('title', 'Title', { req: 1 }), date('held', 'Meeting date', { req: 1, l: 1 }), text('period', 'Period covered', { req: 1, l: 1 }), area('attendees', 'Attendees', { req: 1 })],
        Inputs: [area('i_feedback', 'Feedback'), area('i_complaints', 'Complaint handling'), area('i_reporting', 'Reporting to regulatory authorities'), area('i_audits', 'Audits'), area('i_process', 'Monitoring and measurement of processes'), area('i_product', 'Monitoring and measurement of product'), area('i_corrective', 'Corrective action'), area('i_preventive', 'Preventive action'), area('i_followup', 'Follow-up from previous reviews'), area('i_changes', 'Changes that could affect the QMS'), area('i_recommend', 'Recommendations for improvement'), area('i_regulatory', 'New or revised regulatory requirements')],
        Outputs: [area('o_qms', 'Improvement of QMS suitability, adequacy, effectiveness'), area('o_product', 'Improvement of product'), area('o_regulatory', 'Changes needed for regulatory requirements'), area('o_resources', 'Resource needs'), table('actions', 'Decisions and actions', [text('action', 'Action', { req: 1 }), user('who', 'Owner', { req: 1 }), date('due', 'Due', { req: 1 })])],
      },
      flow: flows.approval({ revise: false, done: 'Completed', needs: ['i_feedback', 'i_complaints', 'i_reporting', 'i_audits', 'i_process', 'i_product', 'i_corrective', 'i_preventive', 'i_followup', 'i_changes', 'i_recommend', 'i_regulatory', 'o_qms', 'o_product', 'o_regulatory', 'o_resources'] }),
    },
    action_item: {
      name: 'Action item', prefix: 'ACT', clauses: ['5.6', '8.5.1'], desc: 'Tracked actions from reviews, meetings and audits.', open: true, due: 'due',
      sections: { Action: [text('title', 'Action', { req: 1 }), area('detail', 'Detail'), ref('source', 'Arising from', '*', { l: 1 }), user('owner', 'Owner', { req: 1, l: 1 }), date('due', 'Due', { req: 1, l: 1 })], Result: [area('result', 'Result and evidence')] },
      flow: { initial: 'open', states: { open: st('Open', 'open', '*'), done: st('Done', 'done'), cancelled: st('Cancelled', 'off') }, transitions: [tr('finish', 'Mark done', 'open', 'done', { needs: ['result'], sign: 'Performed by' }), tr('cancel', 'Cancel', 'open', 'cancelled', { by: ['manager'], comment: true })] },
    },
    communication: {
      name: 'Internal communication', prefix: 'COM', clauses: ['5.5.3', '5.2', '5.1'], desc: 'Communication of QMS effectiveness, policy and regulatory importance.',
      sections: { Communication: [text('title', 'Subject', { req: 1 }), date('date', 'Date', { req: 1, l: 1 }), select('channel', 'Channel', ['Meeting', 'Notice', 'Email', 'Training', 'Other'], { req: 1, l: 1 }), multi('audience', 'Audience', '@departments'), area('content', 'Content', { req: 1 })] },
      flow: flows.log({ done: 'Issued', label: 'Issue' }),
    },
    resource_request: {
      name: 'Resource request', prefix: 'RES', clauses: ['6.1', '5.1'], desc: 'People, equipment and infrastructure needs raised by any department.', open: true,
      sections: { Request: [text('title', 'Resource needed', { req: 1 }), select('kind', 'Kind', ['People', 'Equipment', 'Facility', 'Software', 'Budget'], { req: 1, l: 1 }), select('department', 'Department', '@departments', { req: 1, l: 1 }), area('justification', 'Justification', { req: 1 }), num('cost', 'Estimated cost'), date('needed', 'Needed by', { l: 1 })] },
      flow: flows.approval({ revise: false }),
    },
  },
};
