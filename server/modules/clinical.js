import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'clinical', name: 'Clinical Affairs', icon: 'L', purpose: 'Clinical evidence before and after launch.',
  types: {
    clinical_evaluation: {
      name: 'Clinical evaluation', prefix: 'CER', clauses: ['7.3.7', '7.1'], desc: 'Appraised evidence that the device is safe and performs.', titleT: '{device}', expiry: 'next',
      sections: { Evaluation: [ref('device', 'Device', 'device', { req: 1, l: 1 }), area('claims', 'Claims and clinical benefits', { req: 1 }), area('state_of_art', 'State of the art', { req: 1 }), select('equivalence', 'Relies on equivalence', YN, { req: 1 }), refs('literature', 'Literature searches', 'literature'), refs('investigations', 'Investigations', 'clinical_investigation'), area('benefit_risk', 'Benefit-risk conclusion', { req: 1 }), area('gaps', 'Gaps for post-market follow-up'), date('next', 'Update due', { req: 1, l: 1 })] },
      flow: flows.approval(),
    },
    clinical_investigation: {
      name: 'Clinical investigation', prefix: 'CIN', clauses: ['7.3.7'], desc: 'Protocol, ethics approval, sites and results (ISO 14155).',
      sections: { Protocol: [text('title', 'Study', { req: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), text('registration', 'Trial registration no.'), area('objective', 'Objective and endpoints', { req: 1 }), num('subjects', 'Planned subjects', { req: 1, min: 1 }), area('sample_rationale', 'Sample size rationale', { req: 1 }), table('sites', 'Sites', [text('site', 'Site', { req: 1 }), text('investigator', 'Investigator', { req: 1 }), date('ethics', 'Ethics approval'), num('enrolled', 'Enrolled')])], Report: [num('sae', 'Serious adverse events', { min: 0 }), area('result', 'Results'), select('outcome', 'Endpoints met', YN, { l: 1 })] },
      flow: { initial: 'draft', states: { draft: st('Protocol', 'open', '*'), running: st('Running', 'open', ['Protocol', 'Report']), closed: st('Reported', 'done'), void: st('Void', 'off') }, transitions: [tr('start', 'Approve protocol and start', 'draft', 'running', { by: ['manager'], needs: ['sites'], sign: 'Protocol approval', independent: true }), tr('close', 'Approve report', 'running', 'closed', { by: ['manager'], needs: ['sae', 'result', 'outcome'], sign: 'Report approval' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    literature: {
      name: 'Literature search', prefix: 'LIT', clauses: ['7.3.7', '8.2.1'], desc: 'Repeatable search with appraisal of each paper.',
      sections: { Search: [text('title', 'Question', { req: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), text('databases', 'Databases', { req: 1 }), area('query', 'Search string and filters', { req: 1 }), date('date', 'Search date', { req: 1, l: 1 }), table('papers', 'Papers', [text('citation', 'Citation', { req: 1 }), select('level', 'Relevance', ['Pivotal', 'Supporting', 'Excluded'], { req: 1 }), text('finding', 'Finding or reason excluded', { req: 1 })]), area('conclusion', 'Conclusion', { req: 1 })] },
      flow: flows.approval(),
    },
    pmcf: {
      name: 'Post-market clinical follow-up', prefix: 'PCF', clauses: ['8.2.1', '8.4'], desc: 'Registry, survey or study after launch.', titleT: '{device}: {activity}', expiry: 'next',
      sections: { "Follow-up": [ref('device', 'Device', 'device', { req: 1, l: 1 }), text('activity', 'Activity', { req: 1 }), area('question', 'Question answered', { req: 1 }), area('findings', 'Findings', { req: 1 }), select('new_risk', 'New risk or side effect found', YN, { req: 1 }), date('next', 'Next report', { req: 1, l: 1 })] },
      flow: flows.approval({ revise: false }),
    },
  },
};
