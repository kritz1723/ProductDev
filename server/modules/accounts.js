import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
const CUR = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AED', 'SAR', 'Other'];
const money = [select('currency', 'Currency', CUR, { req: 1, l: 1 }), num('tax', 'Tax %', { min: 0, max: 100 }), num('net', 'Net', { sys: 1 }), num('total', 'Total', { sys: 1, l: 1 })];
const lines = [text('description', 'Description', { req: 1 }), num('qty', 'Qty', { req: 1, min: 0.0001 }), num('price', 'Unit price', { req: 1, min: 0 })];
export default {
  stages: { 'Money in': ['invoice', 'receipt', 'credit_note'], 'Money out': ['supplier_bill', 'expense'], Control: ['budget', 'cost_of_quality'] },
  key: 'accounts', name: 'Accounts & Finance', purpose: 'Billing, payables with three-way match, budgets and the cost of quality.',
  types: {
    invoice: {
      name: 'Sales invoice', prefix: 'INV', clauses: [], desc: 'Billed from posted dispatches, so nothing unreleased is ever invoiced.', titleT: '{customer}', due: 'due',
      tools: [{ id: 'from_dispatch', label: 'Fill lines from dispatch' }],
      sections: { Invoice: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('dispatch', 'Dispatch', 'dispatch', { states: ['posted'] }), date('date', 'Invoice date', { req: 1 }), date('due', 'Payment due', { req: 1, l: 1 }), ...money, table('lines', 'Lines', lines)], Status: [num('paid', 'Received', { sys: 1, l: 1 })] },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', '*'), issued: st('Issued, unpaid', 'open'), paid: st('Paid', 'done'), written_off: st('Written off', 'bad'), void: st('Void', 'off') }, transitions: [tr('issue', 'Issue', 'draft', 'issued', { by: ['manager'], needs: ['lines'], sign: 'Approval' }), tr('writeoff', 'Write off', 'issued', 'written_off', { by: ['management:manager'], comment: true, sign: 'Approval' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    receipt: {
      name: 'Customer payment', prefix: 'RCT', clauses: [], desc: 'Money received against an invoice.', titleT: '{invoice}',
      sections: { Payment: [ref('invoice', 'Invoice', 'invoice', { req: 1, l: 1, states: ['issued'] }), date('date', 'Date', { req: 1, l: 1 }), num('amount', 'Amount', { req: 1, min: 0.01, l: 1 }), text('reference', 'Bank reference', { req: 1 })] },
      flow: flows.log({ done: 'Posted', label: 'Post' }),
    },
    supplier_bill: {
      name: 'Supplier bill (3-way match)', prefix: 'BIL', clauses: ['7.4.3'], desc: 'Approved only when order, receipt and bill agree.', titleT: '{supplier} / {bill_no}', due: 'due',
      sections: { Bill: [ref('supplier', 'Supplier', 'supplier', { req: 1, l: 1 }), text('bill_no', 'Supplier bill no.', { req: 1 }), ref('po', 'Purchase order', 'purchase_order', { req: 1 }), date('date', 'Bill date', { req: 1 }), date('due', 'Pay by', { req: 1, l: 1 }), ...money, table('lines', 'Lines', [ref('item', 'Item', 'item', { req: 1 }), num('qty', 'Qty', { req: 1, min: 0.0001 }), num('price', 'Unit price', { req: 1, min: 0 })], { req: 1 })], Payment: [date('paid_on', 'Paid on'), text('payment_ref', 'Payment reference')] },
      flow: { initial: 'draft', states: { draft: st('To match', 'open', ['Bill']), approved: st('Approved for payment', 'open', ['Payment']), paid: st('Paid', 'done'), void: st('Void', 'off') }, transitions: [tr('approve', 'Match and approve', 'draft', 'approved', { by: ['manager'], sign: 'Payment approval', independent: true }), tr('pay', 'Record as paid', 'approved', 'paid', { needs: ['paid_on', 'payment_ref'], sign: 'Performed by' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    credit_note: {
      name: 'Credit note', prefix: 'CRN', clauses: [], desc: 'Credits for returns, recalls and price corrections.', titleT: '{customer}: {reason}',
      sections: { Credit: [ref('customer', 'Customer', 'customer', { req: 1, l: 1 }), ref('invoice', 'Invoice', 'invoice', { req: 1 }), ref('source', 'Because of', '*'), text('reason', 'Reason', { req: 1 }), num('amount', 'Amount', { req: 1, min: 0.01, l: 1 })] },
      flow: flows.approval({ revise: false }),
    },
    expense: {
      name: 'Expense claim', prefix: 'EXP', clauses: [], desc: 'Travel and other claims from any department.', open: true,
      sections: { Claim: [text('title', 'Purpose', { req: 1 }), select('department', 'Department', '@departments', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), select('currency', 'Currency', CUR, { req: 1 }), table('lines', 'Items', [text('description', 'Description', { req: 1 }), num('amount', 'Amount', { req: 1, min: 0 })], { req: 1 }), num('total', 'Total', { sys: 1, l: 1 })] },
      flow: flows.approval({ revise: false, done: 'Approved for payment' }),
    },
    budget: {
      name: 'Department budget', prefix: 'BUD', clauses: ['6.1'], desc: 'Resources provided to run and improve the QMS.', titleT: '{department} {year}',
      sections: { Budget: [select('department', 'Department', '@departments', { req: 1, l: 1 }), text('year', 'Year', { req: 1, l: 1 }), table('lines', 'Lines', [text('description', 'Head', { req: 1 }), num('amount', 'Budget', { req: 1, min: 0 }), num('actual', 'Actual', { min: 0 })], { req: 1 }), num('total', 'Total budget', { sys: 1, l: 1 })] },
      flow: flows.approval({ by: ['management:manager'] }),
    },
    cost_of_quality: {
      name: 'Cost of quality', prefix: 'COQ', clauses: ['8.4', '8.5.1'], desc: 'Prevention, appraisal, internal and external failure costs.', titleT: '{period}',
      sections: { Costs: [text('period', 'Period', { req: 1, l: 1 }), num('prevention', 'Prevention (training, planning, audits)', { req: 1, min: 0 }), num('appraisal', 'Appraisal (inspection, calibration)', { req: 1, min: 0 }), num('internal', 'Internal failure (scrap, rework)', { req: 1, min: 0 }), num('external', 'External failure (complaints, recalls, warranty)', { req: 1, min: 0 }), num('sales', 'Sales in period', { min: 0 }), num('total', 'Total cost of quality', { sys: 1, l: 1 }), num('pct', '% of sales', { sys: 1, l: 1 }), area('comment', 'Comment')] },
      flow: flows.log(),
    },
  },
};
