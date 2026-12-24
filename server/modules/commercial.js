import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN } from '../dsl.js';
const lines = [ref('item', 'Item', 'item', { req: 1, states: ['active'] }), num('qty', 'Qty', { req: 1, min: 0.0001 }), num('price', 'Unit price', { min: 0 })];
export default {
  stages: { Customers: ['customer', 'opportunity', 'distributor_agreement', 'customer_property'], Selling: ['price_list', 'quotation', 'sales_order'] },
  key: 'commercial', name: 'Commercial', purpose: 'Customers, quotations, contract review and customer property.',
  types: {
    customer: {
      name: 'Customer', prefix: 'CUS', clauses: ['7.2.1', '7.2.3', '7.5.9'], desc: 'Hospitals, distributors and consignees, qualified for their market.', titleT: '{name}',
      sections: { Customer: [text('name', 'Name', { req: 1 }), select('kind', 'Kind', ['Hospital', 'Clinic', 'Distributor', 'Patient / lay user', 'Government', 'OEM'], { req: 1, l: 1 }), select('market', 'Market', '@markets', { req: 1, l: 1 }), area('address', 'Address', { req: 1 }), text('contact', 'Contact'), text('email', 'Email'), text('license', 'Licence to buy / distribute (if needed)'), select('records', 'Distributor keeps distribution records', ['Yes', 'No', 'Not a distributor'], { req: 1 })] },
      flow: flows.register(),
    },
    opportunity: {
      name: 'Opportunity (CRM)', prefix: 'OPP', clauses: ['7.2.3'], desc: 'Sales pipeline from lead to order.', due: 'expected',
      sections: { Opportunity: [text('title', 'Opportunity', { req: 1 }), ref('customer', 'Customer', 'customer', { l: 1 }), text('prospect', 'Prospect (if not yet a customer)'), ref('device', 'Device', 'device', { req: 1 }), num('value', 'Value', { min: 0, l: 1 }), num('probability', 'Probability %', { min: 0, max: 100, l: 1 }), date('expected', 'Expected close', { req: 1, l: 1 }), user('owner', 'Owner', { req: 1, l: 1 }), table('visits', 'Contacts and visits', [date('date', 'Date', { req: 1 }), text('note', 'Note', { req: 1 })]), text('lost_reason', 'If lost: why')] },
      flow: { initial: 'lead', states: { lead: st('Lead', 'open', '*'), qualified: st('Qualified', 'open', '*'), proposal: st('Proposal', 'open', '*'), won: st('Won', 'done'), lost: st('Lost', 'off') }, transitions: [tr('qualify', 'Qualify', 'lead', 'qualified'), tr('propose', 'Proposal sent', 'qualified', 'proposal'), tr('win', 'Won', 'proposal', 'won'), tr('lose', 'Lost', ['lead', 'qualified', 'proposal'], 'lost', { needs: ['lost_reason'] })] },
    },
    price_list: {
      name: 'Price list', prefix: 'PRL', clauses: ['7.2.1'], desc: 'Approved prices and discount limits by market.', expiry: 'valid_until',
      sections: { Prices: [text('title', 'Price list', { req: 1 }), select('market', 'Market', '@markets', { req: 1, l: 1 }), date('valid_until', 'Valid until', { req: 1, l: 1 }), table('lines', 'Prices', [ref('item', 'Item', 'item', { req: 1 }), num('price', 'Price', { req: 1, min: 0 }), num('discount', 'Max discount %', { min: 0, max: 100 })], { req: 1 })] },
      flow: flows.approval({ done: 'In force' }),
    },
    quotation: {
      name: 'Enquiry & quotation', prefix: 'QTN', clauses: ['7.2.1', '7.2.3'], desc: 'Requirements stated, implied and regulatory, captured before offer.', titleT: '{customer}', expiry: 'valid_until',
      sections: { Enquiry: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), area('stated', 'Customer-stated requirements', { req: 1 }), area('unstated', 'Requirements not stated but necessary for use'), area('regulatory', 'Regulatory requirements for the market', { req: 1 }), select('training', 'User training needed', YN, { req: 1 })], Offer: [table('lines', 'Lines', lines, { req: 1 }), date('valid_until', 'Valid until', { req: 1, l: 1 }), text('terms', 'Terms')] },
      flow: flows.approval({ done: 'Sent' }),
    },
    sales_order: {
      name: 'Sales order & contract review', prefix: 'SO', clauses: ['7.2.2', '7.2.1'], desc: 'Accepted only when reviewed and the device is registered in the customer’s market.', titleT: '{customer} / {po_no}', due: 'due',
      sections: {
        Order: [ref('customer', 'Customer', 'customer', { req: 1, l: 1, states: ['active'] }), text('po_no', 'Customer PO', { req: 1 }), ref('quotation', 'Quotation', 'quotation'), date('due', 'Delivery due', { req: 1, l: 1 }), table('lines', 'Lines', lines, { req: 1 })],
        'Contract review': [select('r_defined', 'Requirements defined and documented', YN), select('r_differences', 'Differences from the offer resolved', ['Yes', 'No', 'None']), select('r_regulatory', 'Regulatory requirements met', YN), select('r_training', 'User training available or planned', ['Yes', 'No', 'Not needed']), select('r_capability', 'We can meet the requirements', YN), area('r_notes', 'Review notes')],
      },
      flow: {
        initial: 'draft',
        states: { draft: st('Contract review', 'open', '*'), accepted: st('Accepted', 'open'), fulfilled: st('Fulfilled', 'done'), cancelled: st('Cancelled', 'off') },
        transitions: [tr('accept', 'Accept order', 'draft', 'accepted', { by: ['manager'], needs: ['r_defined', 'r_differences', 'r_regulatory', 'r_training', 'r_capability'], sign: 'Contract review' }), tr('amend', 'Amend order', 'accepted', 'draft', { by: ['manager'], comment: true }), tr('close', 'Close as fulfilled', 'accepted', 'fulfilled', { by: ['manager'], comment: true }), tr('cancel', 'Cancel', ['draft', 'accepted'], 'cancelled', { by: ['manager'], comment: true })],
      },
    },
    customer_property: {
      name: 'Customer property', prefix: 'CPR', clauses: ['7.5.10'], desc: 'Customer-owned items, data and tooling: identify, protect, report loss.',
      sections: { Property: [text('title', 'Property', { req: 1 }), ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), select('kind', 'Kind', ['Device', 'Tooling', 'Material', 'Intellectual property', 'Confidential health information'], { req: 1, l: 1 }), date('received', 'Received', { req: 1 }), text('identification', 'Identification', { req: 1 }), text('location', 'Where kept', { req: 1 })], Condition: [select('condition', 'Condition', ['Good', 'Damaged', 'Lost', 'Unsuitable'], { l: 1 }), area('reported', 'If damaged or lost: how and when the customer was told'), date('returned', 'Returned on')] },
      flow: { initial: 'held', states: { held: st('In our care', 'open', '*'), returned: st('Returned / closed', 'done') }, transitions: [tr('return', 'Close', 'held', 'returned', { needs: ['condition'], sign: 'Performed by' })] },
    },
    distributor_agreement: {
      name: 'Distributor agreement', prefix: 'DAG', clauses: ['7.5.9', '7.2.3', '4.1.5'], desc: 'Distribution records, complaint forwarding and recall duties.', titleT: '{customer}', expiry: 'expires',
      sections: { Agreement: [ref('customer', 'Distributor', 'customer', { req: 1, l: 1 }), multi('territory', 'Territory', '@markets', { req: 1 }), date('starts', 'Starts', { req: 1 }), date('expires', 'Expires', { req: 1, l: 1 }), select('c_records', 'Must keep distribution records', YN, { req: 1 }), select('c_complaints', 'Must forward complaints promptly', YN, { req: 1 }), select('c_recall', 'Must support recalls', YN, { req: 1 }), select('c_storage', 'Must meet storage and transport conditions', YN, { req: 1 })] },
      flow: flows.approval(),
    },
  },
};
