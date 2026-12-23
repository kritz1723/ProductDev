import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN } from '../dsl.js';
export default {
  key: 'marketing', name: 'Marketing', icon: 'K', purpose: 'Market needs, product briefs, approved claims and customer feedback.',
  types: {
    market_study: {
      name: 'Market & user research', prefix: 'MKR', clauses: ['7.2.1', '5.2'], desc: 'Voice of customer, competitor and clinical need evidence.',
      sections: { Study: [text('title', 'Study', { req: 1 }), select('method', 'Method', ['Interviews', 'Survey', 'Observation', 'Literature', 'Competitor analysis', 'Advisory board'], { req: 1, l: 1 }), area('population', 'Users and setting', { req: 1 }), date('date', 'Date', { req: 1, l: 1 }), table('needs', 'Needs found (Kano)', [text('need', 'Need', { req: 1 }), select('kano', 'Class', ['Must-have', 'Performance', 'Delighter', 'Indifferent']), num('importance', 'Importance 1-5', { min: 1, max: 5 })]), area('findings', 'Findings', { req: 1 })] },
      flow: flows.approval(),
    },
    product_brief: {
      name: 'Product brief', prefix: 'PBR', clauses: ['7.2.1', '7.1'], desc: 'Business and user case that starts a design project.',
      sections: { Brief: [text('title', 'Product idea', { req: 1 }), refs('research', 'Evidence', 'market_study'), area('intended_use', 'Proposed intended use', { req: 1 }), area('users', 'Users and use environment', { req: 1 }), multi('markets', 'Target markets', '@markets', { req: 1 }), num('volume', 'Forecast volume / year'), num('target_cost', 'Target unit cost'), date('launch', 'Target launch', { l: 1 }), area('business_case', 'Business case', { req: 1 })] },
      flow: flows.approval({ by: ['management:manager'] }),
    },
    promo: {
      name: 'Promotional material & claims', prefix: 'PRM', clauses: ['7.2.3', '4.2.4'], desc: 'Claims backed by evidence; regulatory approves before release.', expiry: 'review_by',
      sections: { Material: [text('title', 'Material', { req: 1 }), select('kind', 'Kind', ['Brochure', 'Website', 'Video', 'Exhibition', 'Training aid', 'Social media'], { req: 1, l: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), multi('markets', 'Markets', '@markets', { req: 1 }), table('claims', 'Claims', [text('claim', 'Claim', { req: 1 }), text('evidence', 'Evidence reference', { req: 1 }), select('in_scope', 'Within approved intended use', YN, { req: 1 })], { req: 1 }), date('review_by', 'Review by', { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['regulatory:manager'], done: 'Approved for use' }),
    },
    feedback: {
      name: 'Customer feedback', prefix: 'FBK', clauses: ['8.2.1', '7.2.3', '5.2'], desc: 'Active and passive feedback from production and post-production.', open: true, titleT: '{summary}',
      sections: { Feedback: [text('summary', 'Summary', { req: 1 }), ref('customer', 'Customer', 'customer', { l: 1 }), ref('device', 'Device', 'device', { l: 1 }), select('source', 'Source', ['Survey', 'Field visit', 'Phone / email', 'Exhibition', 'Social media', 'Service visit'], { req: 1, l: 1 }), date('date', 'Date', { req: 1 }), num('nps', 'Likelihood to recommend 0-10', { min: 0, max: 10 }), area('detail', 'Detail', { req: 1 }), select('is_complaint', 'Alleges a deficiency (a complaint)?', YN, { req: 1, l: 1 }), select('risk_input', 'Feed into risk management?', YN, { req: 1 })] },
      flow: flows.log({ done: 'Evaluated', label: 'Evaluate and sign', meaning: 'Evaluated by' }),
    },
    campaign: {
      name: 'Campaign & event', prefix: 'CMP', clauses: ['7.2.3'], desc: 'Launches and exhibitions, using only approved materials.', due: 'start',
      sections: { Campaign: [text('title', 'Campaign', { req: 1 }), date('start', 'Start', { req: 1, l: 1 }), date('end', 'End', { l: 1 }), refs('materials', 'Approved materials', 'promo', { states: ['approved'], req: 1 }), multi('markets', 'Markets', '@markets'), num('budget', 'Budget'), num('leads', 'Leads generated'), area('result', 'Result')] },
      flow: flows.approval({ revise: false }),
    },
  },
};
