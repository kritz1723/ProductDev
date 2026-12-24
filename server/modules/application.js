import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  stages: { 'Demonstrations': ['demo', 'demo_unit'], 'Customer support': ['go_live', 'user_training', 'app_ticket', 'knowledge'] },
  key: 'application', name: 'Application Support', purpose: 'Demonstrations, user training, go-live and day-to-day clinical application help.',
  types: {
    demo: {
      name: 'Product demonstration', prefix: 'DEM', clauses: ['7.2.3', '7.2.1'], desc: 'Demos and trials with user evaluation.', titleT: '{customer}: {device}', due: 'date',
      sections: { Demonstration: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), text('department', 'Clinical department'), text('specialist', 'Application specialist', { req: 1 }), ref('unit', 'Demo unit', 'demo_unit')], Outcome: [area('evaluation', 'User evaluation'), num('rating', 'Rating 1-5', { min: 1, max: 5 }), select('next', 'Next step', ['Quotation', 'Trial', 'Tender', 'Not interested'])] },
      flow: flows.log({ needs: ['evaluation', 'next'] }),
    },
    demo_unit: {
      name: 'Demo & loan unit', prefix: 'DMU', clauses: ['7.5.9', '7.5.8', '7.5.2'], desc: 'Where each demo unit is, whose it is and whether it was cleaned.', titleT: 'SN {serial}', expiry: 'return_due',
      sections: { Unit: [text('serial', 'Serial no.', { req: 1 }), ref('item', 'Device', 'item', { req: 1, l: 1 }), ref('lot', 'Lot', 'lot'), ref('customer', 'Currently with', 'customer', { l: 1 }), date('loaned', 'Loaned on'), date('return_due', 'Return due', { l: 1 }), select('decontaminated', 'Decontaminated since last use', YN, { req: 1 }), select('checked', 'Safety check passed', YN, { req: 1 })] },
      flow: { initial: 'available', states: { available: st('Available', 'done', '*'), loaned: st('On loan', 'open', ['Unit']), retired: st('Retired', 'off') }, transitions: [tr('loan', 'Loan out', 'available', 'loaned', { needs: ['customer', 'loaned', 'return_due'], sign: 'Performed by' }), tr('receive', 'Receive back', 'loaned', 'available', { comment: true }), tr('retire', 'Retire', 'available', 'retired', { by: ['manager'], comment: true })] },
    },
    user_training: {
      name: 'User training', prefix: 'UTR', clauses: ['7.2.1', '7.2.3', '7.5.3'], desc: 'Training of clinical users needed for safe use.', titleT: '{customer}: {device}',
      sections: { Training: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), ref('unit', 'Unit', 'unit'), date('date', 'Date', { req: 1, l: 1 }), text('trainer', 'Trainer', { req: 1 }), text('ifu', 'IFU revision used', { req: 1 }), table('users', 'Users trained', [text('name', 'Name', { req: 1 }), text('role', 'Role', { req: 1 }), select('competent', 'Can use safely', YN, { req: 1 })], { req: 1 }), area('topics', 'Topics covered', { req: 1 })] },
      flow: flows.log(),
    },
    go_live: {
      name: 'Go-live & application visit', prefix: 'GLV', clauses: ['7.5.3', '7.5.4'], desc: 'Clinical protocol set-up and first-use support.', titleT: '{customer}',
      sections: { Visit: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('unit', 'Unit', 'unit', { l: 1 }), date('date', 'Date', { req: 1, l: 1 }), text('specialist', 'Specialist', { req: 1 }), select('kind', 'Kind', ['Go-live', 'Protocol optimisation', 'Refresher', 'Clinical support'], { req: 1, l: 1 }), area('work', 'Protocols and settings agreed', { req: 1 }), area('open', 'Open points')] },
      flow: flows.log(),
    },
    app_ticket: {
      name: 'Application query', prefix: 'APQ', clauses: ['7.2.3', '8.2.1', '8.2.2'], desc: 'How-to and usability questions, each screened for complaints.', open: true, titleT: '{question}', due: 'due',
      sections: { Query: [text('question', 'Question', { req: 1 }), ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('device', 'Device', 'device', { l: 1 }), date('received', 'Received', { req: 1 }), date('due', 'Answer by', { req: 1, l: 1 })], Answer: [area('answer', 'Answer given'), select('use_error', 'Use error or confusing design?', YN), select('is_complaint', 'Does this meet the definition of a complaint?', YN), area('complaint_reason', 'Reason for that decision')] },
      flow: { initial: 'draft', states: { draft: st('Open', 'open', '*'), completed: st('Answered', 'done'), void: st('Void', 'off') }, transitions: [tr('complete', 'Close with answer', 'draft', 'completed', { strict: true, needs: ['answer', 'use_error', 'is_complaint', 'complaint_reason'], sign: 'Performed by' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    knowledge: {
      name: 'Application note', prefix: 'APN', clauses: ['7.2.3', '4.2.4'], desc: 'Approved answers and protocols; regulatory checks they stay within intended use.', expiry: 'review_by',
      sections: { Note: [text('title', 'Title', { req: 1 }), ref('device', 'Device', 'device', { req: 1, l: 1 }), area('content', 'Content', { req: 1 }), date('review_by', 'Review by', { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['regulatory:manager'] }),
    },
  },
};
