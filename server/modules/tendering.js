import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'tendering', name: 'Tendering', icon: 'T', purpose: 'Public and hospital tenders from notice to contract, with honest compliance statements.',
  types: {
    tender: {
      name: 'Tender', prefix: 'TND', clauses: ['7.2.1', '7.2.2'], desc: 'Go / no-go, technical compliance sheet, document checklist, bid and result.', due: 'closes',
      sections: {
        Notice: [text('title', 'Tender', { req: 1 }), text('reference', 'Tender reference', { req: 1, l: 1 }), ref('customer', 'Buyer', 'customer', { l: 1 }), select('market', 'Market', '@markets', { req: 1 }), text('portal', 'Portal / source'), date('prebid', 'Pre-bid meeting'), date('closes', 'Submission deadline', { req: 1, l: 1 }), ref('device', 'Device offered', 'device', { req: 1 }), num('value', 'Estimated value', { min: 0 }), num('security', 'Bid security (EMD)', { min: 0 }), user('owner', 'Bid manager', { req: 1, l: 1 })],
        'Go / no-go': [select('g_eligible', 'We meet eligibility criteria', YN), select('g_spec', 'Device can meet the specification', YN), select('g_capacity', 'Capacity to deliver and service', YN), select('g_margin', 'Acceptable margin and risk', YN), area('g_notes', 'Notes')],
        Bid: [table('compliance', 'Technical compliance sheet', [text('clause', 'Tender clause', { req: 1 }), text('requirement', 'Requirement', { req: 1 }), select('comply', 'Status', ['Complies', 'Deviation', 'Does not comply'], { req: 1 }), text('evidence', 'Evidence (document, page)')]), table('checklist', 'Document checklist', [text('document', 'Document', { req: 1 }), select('ready', 'Ready', YN)]), table('queries', 'Pre-bid queries', [text('query', 'Query', { req: 1 }), text('answer', 'Buyer’s answer')]), num('bid_value', 'Bid value', { min: 0 })],
        Result: [select('rank', 'Result', ['L1', 'L2', 'L3', 'Technically rejected', 'Cancelled by buyer']), num('winning', 'Winning price', { min: 0 }), area('lessons', 'Lessons learned')],
      },
      flow: { initial: 'draft', states: { draft: st('Go / no-go', 'open', ['Notice', 'Go / no-go']), preparing: st('Preparing bid', 'open', ['Bid']), submitted: st('Submitted', 'open', ['Result']), won: st('Awarded', 'done'), lost: st('Lost', 'off'), nogo: st('No-go', 'off') }, transitions: [tr('go', 'Go', 'draft', 'preparing', { by: ['manager'], needs: ['g_eligible', 'g_spec', 'g_capacity', 'g_margin'], sign: 'Go decision' }), tr('nogo', 'No-go', 'draft', 'nogo', { by: ['manager'], comment: true }), tr('submit', 'Approve and submit bid', 'preparing', 'submitted', { by: ['manager'], needs: ['compliance', 'checklist', 'bid_value'], sign: 'Bid approval' }), tr('win', 'Awarded', 'submitted', 'won', { by: ['manager'], needs: ['rank'] }), tr('lose', 'Lost', 'submitted', 'lost', { by: ['manager'], needs: ['rank', 'lessons'] })] },
    },
    tender_contract: {
      name: 'Tender / rate contract', prefix: 'TCN', clauses: ['7.2.2'], desc: 'Awarded terms: price validity, delivery, uptime, penalties.', titleT: '{tender}', expiry: 'expires',
      sections: { Contract: [ref('tender', 'Tender', 'tender', { req: 1, l: 1, states: ['won'] }), ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), text('number', 'Contract no.', { req: 1 }), date('starts', 'Starts', { req: 1 }), date('expires', 'Expires', { req: 1, l: 1 }), table('lines', 'Rates', [ref('item', 'Item', 'item', { req: 1 }), num('qty', 'Contract qty', { min: 0 }), num('price', 'Rate', { req: 1, min: 0 })], { req: 1 }), text('penalty', 'Late-delivery penalty'), text('warranty', 'Warranty / uptime commitment'), area('terms', 'Other terms')] },
      flow: flows.approval({ done: 'In force' }),
    },
    guarantee: {
      name: 'Bid security & guarantee', prefix: 'BGR', clauses: [], desc: 'EMD and performance guarantees, tracked until returned.', titleT: '{kind}: {tender}', expiry: 'expires',
      sections: { Guarantee: [ref('tender', 'Tender', 'tender', { req: 1, l: 1 }), select('kind', 'Kind', ['Bid security (EMD)', 'Performance guarantee', 'Advance guarantee'], { req: 1, l: 1 }), text('bank', 'Bank and reference', { req: 1 }), num('amount', 'Amount', { req: 1, min: 0, l: 1 }), date('expires', 'Expires', { req: 1, l: 1 })], Return: [date('returned', 'Returned on')] },
      flow: { initial: 'active', states: { active: st('Outstanding', 'open', '*'), returned: st('Returned', 'done'), forfeited: st('Forfeited', 'bad') }, transitions: [tr('return', 'Mark returned', 'active', 'returned', { needs: ['returned'] }), tr('forfeit', 'Forfeited', 'active', 'forfeited', { by: ['manager'], comment: true })] },
    },
  },
};
