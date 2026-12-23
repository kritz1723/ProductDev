import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN } from '../dsl.js';
export default {
  key: 'purchase', name: 'Purchase', icon: 'P', purpose: 'Supplier control and purchasing in proportion to risk.',
  types: {
    supplier: {
      name: 'Supplier', prefix: 'SUP', clauses: ['7.4.1', '4.1.5'], desc: 'Evaluated and approved by QA. Orders are blocked for anyone else.', titleT: '{name}', expiry: 'next_eval', panel: 'supplier',
      sections: { Supplier: [text('name', 'Name', { req: 1 }), select('criticality', 'Criticality', ['Critical', 'Major', 'Minor'], { req: 1, l: 1 }), select('kind', 'Supplies', ['Component', 'Raw material', 'Contract manufacturer', 'Sterilization', 'Calibration', 'Service', 'Software'], { req: 1, l: 1 }), area('scope', 'Approved scope', { req: 1 }), area('address', 'Address', { req: 1 }), text('contact', 'Contact')], Evaluation: [select('method', 'Evaluation method', ['On-site audit', 'Remote audit', 'Questionnaire', 'Certificate review', 'First article', 'History']), text('certificate', 'Certificate (e.g. ISO 13485) no.'), date('cert_expiry', 'Certificate expiry'), num('score', 'Evaluation score %', { min: 0, max: 100 }), select('agreement', 'Quality agreement in place (incl. change notification)', ['Yes', 'No', 'Not needed']), date('next_eval', 'Re-evaluate by', { l: 1 })] },
      flow: {
        initial: 'draft',
        states: { draft: st('Under evaluation', 'open', '*'), approved: st('Approved', 'done'), suspended: st('Suspended', 'bad', '*'), inactive: st('Inactive', 'off') },
        transitions: [tr('approve', 'Approve', ['draft', 'suspended'], 'approved', { by: ['qa:manager'], needs: ['method', 'score', 'agreement', 'next_eval'], sign: 'Supplier approval', independent: true }), tr('suspend', 'Suspend', 'approved', 'suspended', { by: ['manager', 'qa:manager'], comment: true }), tr('deactivate', 'Deactivate', ['draft', 'approved', 'suspended'], 'inactive', { by: ['manager'], comment: true })],
      },
    },
    supplier_eval: {
      name: 'Supplier re-evaluation', prefix: 'SEV', clauses: ['7.4.1', '8.4'], desc: 'Scorecard from receipts and inspection, setting the next evaluation date.', titleT: '{supplier}: {period}',
      tools: [{ id: 'score', label: 'Calculate from receipts and inspections' }],
      sections: { Scorecard: [ref('supplier', 'Supplier', 'supplier', { req: 1, l: 1 }), text('period', 'Period', { req: 1, l: 1 }), num('quality', 'Quality % (lots accepted)', { min: 0, max: 100 }), num('delivery', 'Delivery % (receipts on time)', { min: 0, max: 100 }), num('service', 'Responsiveness %', { min: 0, max: 100 }), num('total', 'Weighted score (50/30/20)', { sys: 1, l: 1 }), select('decision', 'Decision', ['Continue', 'Continue with actions', 'Suspend'], { l: 1 }), area('comments', 'Comments'), date('next_eval', 'Next evaluation')] },
      flow: flows.approval({ by: ['qa:manager'], revise: false, needs: ['quality', 'delivery', 'service', 'decision', 'next_eval'] }),
    },
    quality_agreement: {
      name: 'Quality agreement', prefix: 'QAG', clauses: ['4.1.5', '7.4.2'], desc: 'Written agreements with suppliers and outsourced process owners.', titleT: '{supplier}', expiry: 'expires',
      sections: { Agreement: [ref('supplier', 'Supplier', 'supplier', { req: 1, l: 1 }), area('scope', 'Scope', { req: 1 }), select('c_change', 'Supplier notifies changes before implementing', YN, { req: 1 }), select('c_access', 'Right of access for us and authorities', YN, { req: 1 }), select('c_records', 'Record retention agreed', YN, { req: 1 }), select('c_nc', 'Nonconformity notification agreed', YN, { req: 1 }), date('expires', 'Expires', { req: 1, l: 1 })] },
      flow: flows.approval({ by: ['qa:manager'] }),
    },
    requisition: {
      name: 'Purchase requisition', prefix: 'PR', clauses: ['7.4.2'], desc: 'Demand raised by any department.', open: true, due: 'needed',
      sections: { Request: [text('title', 'Purpose', { req: 1 }), date('needed', 'Needed by', { req: 1, l: 1 }), table('lines', 'Items', [ref('item', 'Item', 'item', { req: 1, states: ['active'] }), num('qty', 'Qty', { req: 1, min: 0.0001 })], { req: 1 }), area('notes', 'Notes')] },
      flow: flows.approval({ revise: false }),
    },
    purchase_order: {
      name: 'Purchase order', prefix: 'PO', clauses: ['7.4.2', '7.4.1'], desc: 'Specification, acceptance requirements and revision stated. Approved suppliers only.', titleT: '{supplier}', due: 'due',
      sections: { Order: [ref('supplier', 'Supplier', 'supplier', { req: 1, l: 1, states: ['approved'] }), ref('requisition', 'Requisition', 'requisition', { states: ['approved'] }), date('due', 'Delivery due', { req: 1, l: 1 }), table('lines', 'Lines', [ref('item', 'Item', 'item', { req: 1, states: ['active'] }), num('qty', 'Qty', { req: 1, min: 0.0001 }), num('price', 'Unit price', { min: 0 }), text('spec', 'Specification and revision', { req: 1 })], { req: 1 }), area('requirements', 'Acceptance, certificate and QMS requirements', { req: 1 }), select('c_change', 'Change notification clause included', YN, { req: 1 })] },
      flow: { initial: 'draft', states: { draft: st('Draft', 'open', '*'), issued: st('Issued', 'open'), received: st('Received', 'done'), cancelled: st('Cancelled', 'off') }, transitions: [tr('issue', 'Approve and issue', 'draft', 'issued', { by: ['manager'], sign: 'Purchase approval' }), tr('close', 'Close short', 'issued', 'received', { by: ['manager'], comment: true }), tr('cancel', 'Cancel', ['draft', 'issued'], 'cancelled', { by: ['manager'], comment: true })] },
    },
  },
};
