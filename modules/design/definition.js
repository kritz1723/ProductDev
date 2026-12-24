import { text, area, num, date, select, ref, refs, table, user, flows, st, tr, YN, PF } from '../../server/dsl.js';
const project = ref('project', 'Design project', 'design_project', { req: 1, l: 1 });
const phases = ['Planning', 'Inputs', 'Outputs', 'Verification', 'Validation', 'Transfer'];
const adv = (a, label, from, to) => tr(a, label, from, to, { by: ['manager'], sign: 'Phase gate approval' });
const STAGES = {'Plan': ['design_project', 'design_task', 'concept', 'risk_plan'], 'Define': ['user_need', 'design_input'], 'Design': ['design_output', 'software_file', 'usability_file', 'prototype'], 'Manage risk': ['risk', 'fmea', 'risk_report'], 'Prove': ['design_review', 'verification', 'validation', 'design_issue'], 'Release': ['design_transfer', 'bom', 'design_change']};
const department = {
  key: 'rnd', name: 'Design and Development', purpose: 'Stage-gated design control from user need to design transfer.',
  types: {
    design_project: {
      name: 'Design project', prefix: 'DP', clauses: ['7.3.1', '7.3.2', '7.3.10', '7.1'], desc: 'Plan and phase gates. The record page is the live design history file and trace matrix.', panel: 'design', due: 'target',
      sections: { Plan: [text('title', 'Project', { req: 1 }), ref('brief', 'Product brief', 'product_brief', { states: ['approved'] }), ref('device', 'Medical device file', 'device', { req: 1, l: 1 }), user('owner', 'Project leader', { req: 1, l: 1 }), table('team', 'Team and responsibilities', [ref('employee', 'Member', 'employee', { req: 1 }), text('role', 'Responsibility', { req: 1 })], { req: 1 }), date('start', 'Start date'), date('target', 'Target transfer date', { l: 1 }), select('software', 'Contains software', YN), select('ui', 'Has a user interface', YN), area('resources', 'Resources and competence needed', { req: 1 }), area('traceability', 'How outputs are traced to inputs', { req: 1 }), table('milestones', 'Phase plan', [select('phase', 'Phase', phases, { req: 1 }), date('planned', 'Planned finish', { req: 1 }), text('activities', 'Review, verification and validation activities')], { req: 1 }), refs('documents', 'Procedures and standards used', 'document')] },
      flow: {
        initial: 'planning',
        states: { planning: st('1 Planning', 'open', '*'), inputs: st('2 Inputs', 'open', ['Plan']), outputs: st('3 Outputs', 'open', ['Plan']), verification: st('4 Verification', 'open', ['Plan']), validation: st('5 Validation', 'open', ['Plan']), transfer: st('6 Transfer', 'open', ['Plan']), closed: st('Transferred', 'done'), cancelled: st('Cancelled', 'off') },
        transitions: [adv('to_inputs', 'Pass gate: planning', 'planning', 'inputs'), adv('to_outputs', 'Pass gate: inputs', 'inputs', 'outputs'), adv('to_verification', 'Pass gate: outputs', 'outputs', 'verification'), adv('to_validation', 'Pass gate: verification', 'verification', 'validation'), adv('to_transfer', 'Pass gate: validation', 'validation', 'transfer'), adv('close', 'Pass gate: transfer', 'transfer', 'closed'), tr('cancel', 'Cancel project', ['planning', 'inputs', 'outputs', 'verification', 'validation', 'transfer'], 'cancelled', { by: ['manager'], comment: true })],
      },
    },
    design_task: {
      name: 'Design task', prefix: 'DTK', clauses: ['7.3.2'], desc: 'Who does what by when. Tasks appear on the project timeline and in each person\'s work list.', due: 'due',
      sections: { Task: [text('title', 'Task', { req: 1 }), project, select('phase', 'Phase', phases, { req: 1, l: 1 }), user('owner', 'Owner', { req: 1, l: 1 }), date('start', 'Start'), date('due', 'Due', { req: 1, l: 1 }), refs('after', 'Starts after', 'design_task'), area('notes', 'Notes')], Result: [area('result', 'Result')] },
      flow: { initial: 'planned', states: { planned: st('Planned', 'open', '*'), doing: st('In progress', 'open', '*'), done: st('Done', 'done'), cancelled: st('Cancelled', 'off') }, transitions: [tr('start', 'Start', 'planned', 'doing'), tr('finish', 'Mark done', ['planned', 'doing'], 'done'), tr('reopen', 'Reopen', 'done', 'doing', { comment: true }), tr('cancel', 'Cancel task', ['planned', 'doing'], 'cancelled', { comment: true })] },
    },
    concept: {
      name: 'Concept selection', prefix: 'CON', clauses: ['7.3.2', '7.3.3'], desc: 'Up to three concepts scored against weighted criteria, with the reason for the choice.',
      sections: { Concepts: [text('title', 'Decision', { req: 1 }), project, text('name_a', 'Concept A', { req: 1 }), text('name_b', 'Concept B', { req: 1 }), text('name_c', 'Concept C')], Scores: [table('criteria', 'Criteria', [text('criterion', 'Criterion', { req: 1 }), num('weight', 'Weight 1-5', { req: 1, min: 1, max: 5 }), num('a', 'A 1-5', { min: 1, max: 5 }), num('b', 'B 1-5', { min: 1, max: 5 }), num('c', 'C 1-5', { min: 1, max: 5 })], { req: 1 }), num('total_a', 'Score A', { sys: 1 }), num('total_b', 'Score B', { sys: 1 }), num('total_c', 'Score C', { sys: 1 }), select('chosen', 'Chosen concept', ['A', 'B', 'C'], { l: 1 }), area('reason', 'Reason for the choice')] },
      flow: flows.approval({ needs: ['chosen', 'reason'] }),
    },
    prototype: {
      name: 'Prototype build', prefix: 'PRT', clauses: ['7.3.6', '7.3.7'], desc: 'What was built, from which design revisions, and what was learned.',
      sections: { Build: [text('title', 'Build', { req: 1 }), project, select('purpose', 'Purpose', ['Concept model', 'Engineering build', 'Verification build', 'Pilot build (production equivalent)'], { req: 1, l: 1 }), date('date', 'Built on', { req: 1, l: 1 }), num('qty', 'Units', { req: 1, min: 1, int: 1, l: 1 }), text('serials', 'Serial numbers'), refs('outputs', 'Built to design outputs', 'design_output'), area('differences', 'Differences from the final design', { req: 1 })], Outcome: [area('learned', 'What was learned'), select('human_use', 'Used on people', YN), area('disposal', 'Where the units are now')] },
      flow: flows.log({ needs: ['learned', 'human_use'] }),
    },
    software_file: {
      name: 'Software file (IEC 62304)', prefix: 'SWF', clauses: ['7.3.4', '7.3.6'], desc: 'Safety class, third-party software, known anomalies and cybersecurity for one release.',
      sections: { Software: [text('title', 'Software item', { req: 1 }), project, text('version', 'Version', { req: 1, l: 1 }), select('safety', 'Safety class', ['A', 'B', 'C'], { req: 1, l: 1 }), area('safety_reason', 'Reason for the class', { req: 1 }), area('architecture', 'Architecture and segregation', { req: 1 }), refs('requirements', 'Software requirements', 'design_input')], 'Third-party software': [table('soup', 'Third-party software (SOUP)', [text('name', 'Name', { req: 1 }), text('version', 'Version', { req: 1 }), text('maker', 'Maker'), text('purpose', 'Used for', { req: 1 }), select('reviewed', 'Known faults reviewed', YN, { req: 1 })])], Release: [refs('tests', 'Verification', 'verification'), table('anomalies', 'Known anomalies left in this release', [text('anomaly', 'Anomaly', { req: 1 }), text('risk', 'Effect on safety', { req: 1 }), text('decision', 'Why it is acceptable', { req: 1 })]), area('security', 'Cybersecurity: threats and controls'), text('archive', 'Where source, tools and build are archived')] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], needs: ['security', 'archive'] }),
    },
    usability_file: {
      name: 'Usability file (IEC 62366-1)', prefix: 'USF', clauses: ['7.3.3', '7.3.7'], desc: 'Who uses the device, critical use scenarios, and each evaluation round.',
      sections: { 'Use specification': [text('title', 'Title', { req: 1 }), project, area('users', 'User groups', { req: 1 }), area('environment', 'Use environment', { req: 1 }), area('interface', 'User interface', { req: 1 })], Scenarios: [table('scenarios', 'Hazard-related use scenarios', [text('scenario', 'Scenario', { req: 1 }), text('error', 'Possible use error', { req: 1 }), ref('risk', 'Risk', 'risk'), text('control', 'Design measure', { req: 1 })], { req: 1 })], Evaluation: [table('rounds', 'Evaluation rounds', [select('kind', 'Kind', ['Formative', 'Summative'], { req: 1 }), date('date', 'Date', { req: 1 }), num('people', 'Participants', { req: 1, min: 1, int: 1 }), text('found', 'Findings', { req: 1 }), text('changed', 'What changed')]), ref('summative', 'Summative evaluation', 'validation')] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], needs: ['rounds', 'summative'] }),
    },
    risk_plan: {
      name: 'Risk management plan', prefix: 'RMP', clauses: ['7.1'], desc: 'Scope, scales and acceptance criteria, agreed before analysis starts (ISO 14971).', titleT: 'Risk management plan: {project}', tools: [{ id: 'scales', label: 'Fill in standard scales' }],
      sections: { Plan: [project, area('scope', 'Scope and life-cycle phases', { req: 1 }), user('owner', 'Responsible', { req: 1, l: 1 }), area('people', 'People involved and their competence', { req: 1 })], Criteria: [table('severity', 'Severity scale', [num('level', 'Level', { req: 1, min: 1, max: 5, int: 1 }), text('meaning', 'Meaning', { req: 1 })]), table('probability', 'Probability scale', [num('level', 'Level', { req: 1, min: 1, max: 5, int: 1 }), text('meaning', 'Meaning', { req: 1 })]), area('acceptance', 'Acceptance criteria'), area('overall', 'How the overall residual risk is judged'), area('verify', 'How risk controls are verified'), area('production', 'Information from production and use')] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], needs: ['severity', 'probability', 'acceptance', 'overall', 'verify', 'production'] }),
    },
    fmea: {
      name: 'FMEA worksheet', prefix: 'FME', clauses: ['7.1', '7.3.3'], desc: 'Failure modes in one table. RPN = severity × occurrence × detection, calculated for you.',
      sections: { Worksheet: [text('title', 'Title', { req: 1 }), project, select('kind', 'Kind', ['Design', 'Process', 'Use', 'Software'], { req: 1, l: 1 }), num('top', 'Highest RPN now', { sys: 1, l: 1 }), table('rows', 'Failure modes', [text('item', 'Item or step', { req: 1 }), text('mode', 'Failure mode', { req: 1 }), text('effect', 'Effect', { req: 1 }), num('s', 'S 1-10', { req: 1, min: 1, max: 10, int: 1 }), text('cause', 'Cause', { req: 1 }), num('o', 'O 1-10', { req: 1, min: 1, max: 10, int: 1 }), text('controls', 'Current controls'), num('d', 'D 1-10', { req: 1, min: 1, max: 10, int: 1 }), num('rpn', 'RPN', { sys: 1 }), text('action', 'Action'), num('s2', 'S after', { min: 1, max: 10, int: 1 }), num('o2', 'O after', { min: 1, max: 10, int: 1 }), num('d2', 'D after', { min: 1, max: 10, int: 1 }), num('rpn2', 'RPN after', { sys: 1 })], { req: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'] }),
    },
    risk_report: {
      name: 'Risk management report', prefix: 'RMR', clauses: ['7.1'], desc: 'Confirms the plan was carried out and the overall residual risk is acceptable.', titleT: 'Risk management report: {project}', tools: [{ id: 'compile', label: 'Fill from the risk register' }],
      sections: { Report: [project, area('summary', 'Risks and controls'), area('done', 'How the plan was carried out', { req: 1 }), area('overall', 'Overall residual risk against benefit', { req: 1 }), area('production', 'How information from production and use is collected', { req: 1 }), select('conclusion', 'Overall residual risk', ['Acceptable', 'Not acceptable'], { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], needs: ['summary'] }),
    },
    design_issue: {
      name: 'Design issue', prefix: 'ISS', clauses: ['7.3.6', '7.3.7'], desc: 'Faults found while designing. Open critical and major issues stop a phase gate. A failed test opens one.',
      sections: { Issue: [text('title', 'Issue', { req: 1 }), project, select('severity', 'Severity', ['Critical', 'Major', 'Minor'], { req: 1, l: 1 }), user('owner', 'Owner', { l: 1 }), ref('source', 'Found in', ['verification', 'validation', 'prototype', 'design_review', 'design_output', 'software_file']), area('description', 'What happened', { req: 1 })], Resolution: [area('cause', 'Cause'), area('fix', 'Fix'), refs('evidence', 'Evidence', ['verification', 'validation', 'design_output', 'prototype']), area('deferral', 'If left open: why that is safe')] },
      flow: { initial: 'open', states: { open: st('Open', 'open', '*'), fixed: st('Fix to check', 'open'), closed: st('Closed', 'done'), deferred: st('Accepted', 'done'), void: st('Void', 'off') }, transitions: [tr('fix', 'Report as fixed', 'open', 'fixed', { needs: ['cause', 'fix'] }), tr('return', 'Not fixed', 'fixed', 'open', { by: ['manager', 'qa:manager'], comment: true }), tr('close', 'Confirm the fix', 'fixed', 'closed', { by: ['manager', 'qa:manager'], sign: 'Fix confirmed', independent: true }), tr('defer', 'Accept without a fix', 'open', 'deferred', { by: ['manager', 'qa:manager'], sign: 'Accepted as is', needs: ['cause', 'deferral'], independent: true }), tr('reopen', 'Reopen', ['closed', 'deferred'], 'open', { comment: true }), tr('void', 'Void', 'open', 'void', { comment: true })] },
    },
    user_need: {
      name: 'User need', prefix: 'UN', clauses: ['7.2.1', '7.3.3'], desc: 'What users need, validated at the end of the project.',
      sections: { Need: [text('title', 'User need', { req: 1 }), project, area('rationale', 'Source / rationale', { req: 1 }), text('user_group', 'User group', { l: 1 }), refs('research', 'Evidence', 'market_study')] },
      flow: flows.approval(),
    },
    design_input: {
      name: 'Design input', prefix: 'DI', clauses: ['7.3.3'], desc: 'Functional, performance, usability, safety and regulatory requirements that can be verified.',
      sections: { Requirement: [text('title', 'Requirement', { req: 1 }), project, refs('needs', 'From user needs', 'user_need'), select('kind', 'Kind', ['Functional', 'Performance', 'Usability', 'Safety', 'Regulatory / standard', 'Risk control', 'Interface', 'Software', 'Packaging / labelling', 'Sterility / biocompatibility'], { req: 1, l: 1 }), area('criteria', 'Acceptance criteria (measurable)', { req: 1 }), text('source', 'Source or standard')] },
      flow: flows.approval(),
    },
    design_output: {
      name: 'Design output', prefix: 'DO', clauses: ['7.3.4', '4.2.3'], desc: 'Drawings, specifications, software and labelling that satisfy inputs.',
      sections: { Output: [text('title', 'Output', { req: 1 }), project, refs('inputs', 'Satisfies design inputs', 'design_input', { req: 1 }), select('kind', 'Kind', ['Drawing', 'Specification', 'Software', 'Bill of materials', 'Labelling / IFU', 'Packaging', 'Production procedure', 'Inspection criteria'], { req: 1, l: 1 }), area('description', 'Description', { req: 1 }), area('acceptance', 'Product acceptance criteria', { req: 1 }), select('essential', 'Essential to safe and proper use', YN, { req: 1, l: 1 }), text('file_ref', 'File reference and version', { req: 1 })] },
      flow: flows.approval(),
    },
    risk: {
      name: 'Risk (ISO 14971)', prefix: 'RSK', clauses: ['7.1', '7.3.3'], desc: 'Hazard analysis with severity × probability matrix, controls and residual risk.', titleT: '{hazard}',
      sections: {
        Analysis: [text('hazard', 'Hazard', { req: 1 }), project, select('analysis', 'Analysis', ['Hazard analysis', 'Design FMEA', 'Process FMEA', 'Use FMEA', 'Software hazard'], { req: 1, l: 1 }), area('sequence', 'Cause and sequence of events', { req: 1 }), text('situation', 'Hazardous situation', { req: 1 }), text('harm', 'Harm', { req: 1 }), num('severity', 'Severity 1-5', { req: 1, min: 1, max: 5, int: 1 }), num('probability', 'Probability 1-5', { req: 1, min: 1, max: 5, int: 1 }), num('detection', 'Detection 1-5 (FMEA)', { min: 1, max: 5, int: 1 }), num('score', 'Initial risk (S×P)', { sys: 1, l: 1 }), num('rpn', 'RPN (S×P×D)', { sys: 1 })],
        Control: [select('control_type', 'Control option', ['Inherently safe design', 'Protective measure', 'Information for safety']), area('control', 'Risk control'), refs('requirements', 'Implemented by design input', 'design_input'), refs('verified_by', 'Effectiveness verified by', 'verification'), num('r_severity', 'Residual severity 1-5', { min: 1, max: 5, int: 1 }), num('r_probability', 'Residual probability 1-5', { min: 1, max: 5, int: 1 }), num('r_score', 'Residual risk', { sys: 1, l: 1 }), select('new_risks', 'Control introduces new risk', YN), area('benefit_risk', 'Benefit-risk justification (needed if residual risk is high)')],
      },
      flow: flows.approval({ needs: ['control_type', 'control', 'r_severity', 'r_probability', 'new_risks'] }),
    },
    design_review: {
      name: 'Design review', prefix: 'DR', clauses: ['7.3.5'], desc: 'Formal review at each phase, with an independent reviewer.', titleT: '{phase} review: {project}',
      sections: { Review: [project, select('phase', 'Phase', phases, { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), area('participants', 'Participants and functions', { req: 1 }), ref('independent', 'Independent reviewer', 'employee', { req: 1 }), area('reviewed', 'What was reviewed', { req: 1 }), table('issues', 'Issues', [text('issue', 'Issue', { req: 1 }), text('action', 'Action'), select('closed', 'Closed', YN, { req: 1 })]), select('decision', 'Decision', ['Proceed', 'Proceed after actions', 'Repeat review'], { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], revise: false }),
    },
    verification: {
      name: 'Design verification', prefix: 'VER', clauses: ['7.3.6'], desc: 'Outputs meet inputs: method, acceptance criteria, sample size rationale and result.',
      sections: { Plan: [text('title', 'Test', { req: 1 }), project, refs('inputs', 'Verifies design inputs', 'design_input', { req: 1 }), refs('outputs', 'Outputs tested', 'design_output'), area('method', 'Method', { req: 1 }), area('criteria', 'Acceptance criteria', { req: 1 }), num('sample', 'Sample size', { req: 1, min: 1 }), area('rationale', 'Statistical rationale for sample size', { req: 1 }), select('interface', 'Interfaces verified with connected devices', ['Yes', 'No', 'Not applicable'], { req: 1 })], Result: [date('date', 'Date'), refs('equipment', 'Equipment used', 'equipment'), area('result', 'Results'), select('outcome', 'Outcome', PF, { l: 1 })] },
      flow: flows.tested({ needs: ['date', 'result', 'outcome'], by: ['manager', 'qa:manager'] }),
    },
    validation: {
      name: 'Design validation', prefix: 'VAL', clauses: ['7.3.7'], desc: 'Device meets user needs: clinical, usability or simulated use on representative product.',
      sections: { Plan: [text('title', 'Study', { req: 1 }), project, refs('needs', 'Validates user needs', 'user_need', { req: 1 }), select('kind', 'Kind', ['Usability (IEC 62366-1)', 'Clinical evaluation', 'Clinical investigation', 'Simulated use', 'Software validation', 'Transport / shelf life'], { req: 1, l: 1 }), area('method', 'Method', { req: 1 }), area('criteria', 'Acceptance criteria', { req: 1 }), num('sample', 'Sample size', { req: 1, min: 1 }), area('rationale', 'Statistical rationale for sample size', { req: 1 }), area('product_used', 'Product used and why it is representative', { req: 1 })], Result: [date('date', 'Date'), area('result', 'Results'), select('outcome', 'Outcome', PF, { l: 1 })] },
      flow: flows.tested({ needs: ['date', 'result', 'outcome'], by: ['manager', 'qa:manager'] }),
    },
    design_transfer: {
      name: 'Design transfer', prefix: 'DT', clauses: ['7.3.8'], desc: 'Confirms outputs are suitable for manufacturing before they become production specifications.', titleT: 'Transfer: {project}',
      sections: { Checklist: [project, select('c_outputs', 'Outputs verified as suitable for manufacture', YN, { req: 1 }), select('c_capability', 'Production capability can meet requirements', YN, { req: 1 }), select('c_process', 'Processes validated or verified', YN, { req: 1 }), select('c_suppliers', 'Suppliers approved', YN, { req: 1 }), select('c_training', 'Production and QC staff trained', YN, { req: 1 }), select('c_inspection', 'Inspection plans released', YN, { req: 1 }), select('c_service', 'Service documents ready', ['Yes', 'No', 'Not applicable'], { req: 1 }), text('pilot', 'Pilot batch reference'), area('notes', 'Notes')] },
      flow: flows.approval({ by: ['production:manager', 'qa:manager'], revise: false, done: 'Transferred' }),
    },
    design_change: {
      name: 'Design change', prefix: 'DC', clauses: ['7.3.9'], desc: 'Impact on function, safety, regulatory status, stock and delivered product.', open: true,
      sections: { Change: [text('title', 'Change', { req: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), refs('affects', 'Affected records', '*'), area('reason', 'Reason', { req: 1 }), select('significance', 'Significance', ['Minor', 'Major'], { req: 1, l: 1 })], Impact: [area('i_function', 'Function, performance, usability, safety, intended use'), area('i_regulatory', 'Regulatory: notification or new submission needed?'), area('i_wip', 'Parts in process and stock'), area('i_delivered', 'Product already delivered'), area('i_risk', 'Risk management file'), area('i_realization', 'Realization processes'), select('verify', 'Verification needed', YN), select('validate', 'Validation needed', YN), refs('evidence', 'Verification / validation evidence', ['verification', 'validation'])] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], revise: false, needs: ['i_function', 'i_regulatory', 'i_wip', 'i_delivered', 'i_risk', 'i_realization', 'verify', 'validate'] }),
    },
    bom: {
      name: 'Device master record (BOM & route)', prefix: 'DMR', clauses: ['4.2.3', '7.3.4', '7.5.1'], desc: 'Components, manufacturing route and required skills. Drives work orders.',
      sections: { Master: [text('title', 'Title', { req: 1 }), ref('item', 'Makes item', 'item', { req: 1, l: 1, states: ['active'] }), select('purpose', 'Purpose', ['Commercial', 'Pilot / prototype'], { req: 1, l: 1 }), ref('transfer', 'Design transfer', 'design_transfer', { states: ['approved'] }), area('legacy', 'If no design transfer in this system: justification'), num('shelf_life', 'Shelf life (months)', { min: 1 })], Components: [table('components', 'Components', [ref('item', 'Item', 'item', { req: 1, states: ['active'] }), num('qty', 'Qty per unit', { req: 1, min: 0.0001 })], { req: 1 })], Route: [table('route', 'Operations', [num('step', 'Step', { req: 1 }), text('operation', 'Operation', { req: 1 }), ref('document', 'Work instruction', 'document'), ref('course', 'Skill needed', 'course'), ref('validation', 'Process validation (special process)', 'process_validation')], { req: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'] }),
    },
  },
};
// Functions are listed in the order the work happens.
department.types = Object.fromEntries(Object.entries(STAGES).flatMap(([stage, list]) => list.map((k) => [k, { ...department.types[k], stage }])));
export default department;
