import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN } from '../../server/dsl.js';
import { ANSWERS, CHANGE_KINDS, KINDS, METHODS } from './logic.js';
const PCT = { min: 0, max: 100 }, WEIGHT = { req: 1, min: 0, max: 100 };
const supplier = (o) => ref('supplier', 'Supplier', 'supplier', { req: 1, l: 1, ...o }), item = (o) => ref('item', 'Item', 'item', { req: 1, states: ['active'], ...o }), qty = num('qty', 'Qty', { req: 1, min: 0.0001 });
export default {
  stages: { Suppliers: ['supplier', 'supplier_assessment', 'quality_agreement', 'supplier_eval', 'scar', 'supplier_change'], Buying: ['requisition', 'quote_comparison', 'purchase_order'] },
  key: 'purchase', name: 'Purchase', purpose: 'Supplier control and purchasing in proportion to risk.',
  types: {
    supplier: {
      name: 'Supplier', prefix: 'SUP', clauses: ['7.4.1', '4.1.5'], desc: 'Evaluated and approved by QA, for named items. Orders are blocked for anyone else.', titleT: '{name}', expiry: 'next_eval',
      sections: { Supplier: [text('name', 'Name', { req: 1 }), select('criticality', 'Criticality', ['Critical', 'Major', 'Minor'], { req: 1, l: 1 }), select('kind', 'Supplies', KINDS, { req: 1, l: 1 }), area('scope', 'Approved scope', { req: 1 }), area('address', 'Address', { req: 1 }), text('contact', 'Contact')], Evaluation: [select('method', 'Evaluation method', METHODS), refs('items', 'Approved for these items (blank = any item in the scope)', 'item'), text('certificate', 'Certificate (e.g. ISO 13485) no.'), date('cert_expiry', 'Certificate expiry', { l: 1 }), num('score', 'Evaluation score %', { ...PCT, l: 1 }), select('agreement', 'Quality agreement in place (incl. change notification)', ['Yes', 'No', 'Not needed']), date('next_eval', 'Re-evaluate by', { l: 1 })] },
      flow: {
        initial: 'draft',
        states: { draft: st('Under evaluation', 'open', '*'), approved: st('Approved', 'done'), suspended: st('Suspended', 'bad', '*'), inactive: st('Inactive', 'off') },
        transitions: [tr('approve', 'Approve', ['draft', 'suspended'], 'approved', { by: ['qa:manager'], needs: ['method', 'score', 'agreement', 'next_eval'], sign: 'Supplier approval', independent: true }), tr('suspend', 'Suspend', 'approved', 'suspended', { by: ['manager', 'qa:manager'], comment: true }), tr('deactivate', 'Deactivate', ['draft', 'approved', 'suspended'], 'inactive', { by: ['manager'], comment: true })],
      },
    },
    supplier_assessment: {
      name: 'Supplier assessment', prefix: 'SAS', clauses: ['7.4.1', '4.1.5'], desc: 'Questions with evidence before a supplier is approved, or approved for more items. The answers give the score.', titleT: '{supplier}: {reason}',
      tools: [{ id: 'questions', label: 'Load the questions' }],
      sections: {
        Assessment: [supplier(), select('reason', 'Reason', ['New supplier', 'More items', 'Change at the supplier', 'After suspension'], { req: 1, l: 1 }), select('method', 'Method', METHODS, { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), refs('items', 'Items to approve', 'item'), text('certificate', 'Certificate no.'), date('cert_expiry', 'Certificate expiry')],
        Questions: [table('questions', 'Questions', [text('topic', 'Topic'), text('question', 'Question', { req: 1 }), select('answer', 'Answer', ANSWERS), text('evidence', 'Evidence or gap')])],
        Result: [num('score', 'Score %', { sys: 1, l: 1 }), select('result', 'Result', ['Suitable', 'Suitable with conditions', 'Not suitable'], { l: 1 }), area('conditions', 'Conditions or reasons')],
      },
      flow: flows.approval({ by: ['qa:manager'], revise: false, needs: ['questions', 'result'] }),
    },
    quality_agreement: {
      name: 'Quality agreement', prefix: 'QAG', clauses: ['4.1.5', '7.4.2'], desc: 'Written agreements with suppliers and outsourced process owners.', titleT: '{supplier}', expiry: 'expires',
      sections: { Agreement: [supplier(), area('scope', 'Scope', { req: 1 }), select('c_change', 'Supplier notifies changes before implementing', YN, { req: 1 }), select('c_access', 'Right of access for us and authorities', YN, { req: 1 }), select('c_records', 'Record retention agreed', YN, { req: 1 }), select('c_nc', 'Nonconformity notification agreed', YN, { req: 1 }), date('expires', 'Expires', { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['qa:manager'] }),
    },
    supplier_eval: {
      name: 'Supplier re-evaluation', prefix: 'SEV', clauses: ['7.4.1', '8.4'], desc: 'Scorecard from receipts and inspection, setting the next evaluation date.', titleT: '{supplier}: {period}',
      tools: [{ id: 'score', label: 'Calculate from receipts and inspections' }],
      sections: { Scorecard: [supplier(), text('period', 'Period', { req: 1, l: 1 }), date('from', 'Count receipts from (blank = all)'), num('quality', 'Quality % (lots accepted)', PCT), num('delivery', 'Delivery % (receipts on time)', PCT), num('service', 'Responsiveness %', PCT), num('total', 'Weighted score (50/30/20)', { sys: 1, l: 1 })], Decision: [select('decision', 'Decision', ['Continue', 'Continue with actions', 'Suspend'], { l: 1 }), area('comments', 'Comments and actions'), text('certificate', 'New certificate no., if renewed'), date('cert_expiry', 'New certificate expiry'), date('next_eval', 'Next evaluation', { l: 1 })] },
      flow: flows.approval({ by: ['qa:manager'], revise: false, needs: ['quality', 'delivery', 'service', 'decision', 'next_eval'] }),
    },
    scar: {
      name: 'Supplier corrective action', prefix: 'SCR', clauses: ['7.4.1', '7.4.3', '8.5.2'], desc: 'Asks a supplier for the cause and the action, then checks that it worked. Opens by itself when a lot goes back.', due: 'due', dueStates: ['draft', 'sent'],
      sections: {
        Request: [text('title', 'Problem', { req: 1 }), supplier(), ref('nc', 'Nonconformity', 'nc'), ref('lot', 'Lot', 'lot'), area('problem', 'What was found (requirement, result, how many)', { req: 1 }), date('due', 'Answer by', { req: 1, l: 1 })],
        Answer: [date('answered', 'Answer received'), area('contained', 'What the supplier did at once, also with stock and goods in transit'), area('cause', 'Root cause'), area('action', 'Corrective action'), date('action_date', 'Works from')],
        Check: [area('proof', 'What shows that it works (lots, results, visit)'), select('effective', 'Effective', YN, { l: 1 })],
      },
      flow: {
        initial: 'draft',
        states: { draft: st('To send', 'open', '*'), sent: st('Waiting for the supplier', 'open', ['Answer']), answered: st('Check the result', 'open', ['Check']), closed: st('Closed', 'done'), cancelled: st('Cancelled', 'off') },
        transitions: [tr('send', 'Mark as sent', 'draft', 'sent', { sign: 'Sent by' }), tr('answer', 'Accept the answer', 'sent', 'answered', { needs: ['answered', 'contained', 'cause', 'action', 'action_date'], sign: 'Answer accepted' }), tr('return', 'Ask again', 'answered', 'sent', { comment: true }), tr('close', 'Verify and close', 'answered', 'closed', { by: ['manager', 'qa:manager'], needs: ['proof', 'effective'], sign: 'Verified by', independent: true }), tr('cancel', 'Cancel', ['draft', 'sent'], 'cancelled', { by: ['manager', 'qa:manager'], comment: true })],
      },
    },
    supplier_change: {
      name: 'Supplier change notice', prefix: 'SCN', clauses: ['7.4.2', '7.4.1', '4.1.5'], desc: 'A supplier wants to change a material, process or site. Decide before changed goods arrive.', due: 'effective', dueStates: ['draft', 'review'],
      sections: {
        Notice: [text('title', 'Change', { req: 1 }), supplier(), select('kind', 'Kind', CHANGE_KINDS, { req: 1, l: 1 }), date('received', 'Received', { req: 1 }), date('effective', 'Planned from', { req: 1, l: 1 }), refs('items', 'Items', 'item', { req: 1 }), area('description', 'What changes, and why', { req: 1 })],
        Assessment: [select('q_spec', 'Could it change a specified characteristic?', YN), select('q_safety', 'Could it change safety, performance or biocompatibility?', YN), select('q_validation', 'Does a process or test need to be validated again?', YN), select('q_regulatory', 'Does it touch a registration or the medical device file?', YN), area('evidence', 'Evidence (samples, tests, supplier data)')],
        Decision: [select('decision', 'Decision', ['Accept', 'Accept after our own change', 'Reject'], { l: 1 }), area('reason', 'Reason and conditions')],
      },
      flow: flows.approval({ by: ['qa:manager'], revise: false, done: 'Decided', needs: ['q_spec', 'q_safety', 'q_validation', 'q_regulatory', 'decision', 'reason'] }),
    },
    requisition: {
      name: 'Purchase requisition', prefix: 'PR', clauses: ['7.4.2'], desc: 'Demand raised by any department.', open: true, due: 'needed',
      sections: { Request: [text('title', 'Purpose', { req: 1 }), date('needed', 'Needed by', { req: 1, l: 1 }), table('lines', 'Items', [item(), qty], { req: 1 }), area('notes', 'Notes')] },
      flow: flows.approval({ revise: false }),
    },
    quote_comparison: {
      name: 'Quotation comparison', prefix: 'QCM', clauses: ['7.4.1', '7.4.2'], desc: 'Offers side by side: price, supplier quality and delivery time, weighted. Approval drafts the order.',
      sections: {
        Offers: [text('title', 'For', { req: 1 }), ref('requisition', 'Requisition', 'requisition', { states: ['approved'], l: 1 }), text('currency', 'Currency', { req: 1 }), table('offers', 'Offers', [ref('supplier', 'Supplier', 'supplier', { req: 1 }), item(), qty, num('price', 'Unit price', { req: 1, min: 0 }), num('lead', 'Delivery, days', { req: 1, min: 0 }), text('note', 'Note')], { req: 1 }), text('few', 'If fewer than three suppliers: why')],
        Weights: [num('w_price', 'Price %', WEIGHT), num('w_quality', 'Supplier quality %', WEIGHT), num('w_delivery', 'Delivery time %', WEIGHT)],
        Choice: [table('ranking', 'Ranking', [ref('supplier', 'Supplier', 'supplier', { sys: 1 }), num('total', 'Total price', { sys: 1 }), num('lead', 'Days', { sys: 1 }), num('score', 'Supplier score %', { sys: 1 }), num('points', 'Points', { sys: 1 }), text('note', 'Note', { sys: 1 })], { sys: 1 }), ref('chosen', 'Chosen supplier', 'supplier', { l: 1 }), area('reason', 'Reason')],
      },
      flow: flows.approval({ revise: false, needs: ['chosen', 'reason'] }),
    },
    purchase_order: {
      name: 'Purchase order', prefix: 'PO', clauses: ['7.4.2', '7.4.1'], desc: 'Specification, acceptance requirements and revision stated. Approved suppliers only.', titleT: '{supplier}', due: 'due',
      sections: { Order: [supplier({ states: ['approved'] }), ref('requisition', 'Requisition', 'requisition', { states: ['approved'] }), ref('comparison', 'Quotation comparison', 'quote_comparison', { states: ['approved'] }), date('due', 'Delivery due', { req: 1, l: 1 }), table('lines', 'Lines', [item(), qty, num('price', 'Unit price', { min: 0 }), text('spec', 'Specification and revision', { req: 1 })], { req: 1 }), num('amended', 'Times changed after issue', { sys: 1 })], Requirements: [area('requirements', 'Acceptance, certificate and QMS requirements', { req: 1 }), select('c_change', 'Change notification clause included', YN, { req: 1 })], Confirmation: [text('confirm_no', 'Supplier confirmation no.'), date('confirmed', 'Delivery date the supplier confirmed', { l: 1 }), text('confirm_note', 'Differences from our order')] },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', '*'), issued: st('Issued', 'open', ['Confirmation']), received: st('Received', 'done'), cancelled: st('Cancelled', 'off') }, transitions: [tr('issue', 'Approve and issue', 'draft', 'issued', { by: ['manager'], sign: 'Purchase approval' }), tr('amend', 'Change order', 'issued', 'draft', { by: ['manager'], comment: true }), tr('close', 'Close short', 'issued', 'received', { by: ['manager'], comment: true }), tr('cancel', 'Cancel', ['draft', 'issued'], 'cancelled', { by: ['manager'], comment: true })] },
    },
  },
};
