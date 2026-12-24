import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
const post = (label, needs = []) => ({ initial: 'draft', states: { draft: st('Draft', 'open', '*'), posted: st('Posted', 'done'), void: st('Void', 'off') }, transitions: [tr('post', label, 'draft', 'posted', { sign: 'Performed by', needs }), tr('void', 'Void', 'draft', 'void', { comment: true })] });
const lotRef = (o) => ref('lot', 'Lot', 'lot', { req: 1, ...o });
export default {
  stages: { 'Stock': ['item', 'lot', 'stock_adjust', 'storage_log'], 'Movements': ['grn', 'material_issue', 'dispatch'] },
  key: 'stores', name: 'Stores', purpose: 'Identification, status, traceability and preservation of every lot.',
  types: {
    item: {
      name: 'Item master', prefix: 'ITM', clauses: ['7.5.8', '7.4.1'], desc: 'Components, materials and finished devices.', titleT: '{code} {name}',
      sections: { Item: [text('code', 'Part code', { req: 1, unique: 1 }), text('name', 'Name', { req: 1 }), select('kind', 'Kind', ['Raw material', 'Component', 'Packaging', 'Label', 'Sub-assembly', 'Finished device', 'Spare part', 'Consumable'], { req: 1, l: 1 }), text('uom', 'Unit', { req: 1 }), text('revision', 'Specification revision', { req: 1, l: 1 }), ref('device', 'Device (for finished devices and spares)', 'device'), select('criticality', 'Criticality to safety', ['Critical', 'Major', 'Minor'], { req: 1, l: 1 }), select('sterile', 'Sterile', YN, { req: 1 }), num('min_stock', 'Reorder level', { min: 0 }), text('storage', 'Storage conditions', { req: 1 })] },
      flow: flows.register({ by: ['manager', 'rnd:manager', 'qa:manager'], editActive: [] }), also: ['rnd', 'purchase', 'production'], open: false, panel: 'item',
    },
    lot: {
      name: 'Lot / stock', prefix: 'LOT', clauses: ['7.5.8', '7.5.9', '7.5.11'], desc: 'Every lot with its status, balance and full genealogy. Maintained by the system.', titleT: '{lot_no} · {item}', system: true, panel: 'lot', expiry: 'expiry',
      sections: { Lot: [ref('item', 'Item', 'item', { l: 1 }), text('lot_no', 'Lot no.'), text('supplier_lot', 'Supplier lot'), date('expiry', 'Expiry', { l: 1 }), text('location', 'Location', { l: 1 }), ref('source', 'Came from', '*', { l: 1 }), num('qty', 'On hand', { sys: 1, l: 1 })] },
      flow: { initial: 'quarantine', states: { quarantine: st('Quarantine', 'open'), released: st('Released', 'done'), hold: st('On hold', 'bad'), rejected: st('Rejected', 'bad') }, transitions: [] },
    },
    grn: {
      name: 'Goods receipt', prefix: 'GRN', clauses: ['7.4.3', '7.5.8'], desc: 'Receipt against PO. Creates quarantined lots and incoming inspections.', titleT: '{po}',
      sections: { Receipt: [ref('po', 'Purchase order', 'purchase_order', { req: 1, l: 1, states: ['issued'] }), date('date', 'Received', { req: 1, l: 1 }), text('delivery_note', 'Delivery note', { req: 1 }), select('condition', 'Package condition', ['Good', 'Damaged'], { req: 1 }), select('certificate', 'Certificate received', ['Yes', 'No', 'Not required'], { req: 1 }), table('lines', 'Lines', [ref('item', 'Item', 'item', { req: 1 }), num('qty', 'Qty', { req: 1, min: 0.0001 }), text('supplier_lot', 'Supplier lot', { req: 1 }), date('expiry', 'Expiry'), text('location', 'Location', { req: 1 })], { req: 1 })] },
      flow: post('Post receipt'),
    },
    material_issue: {
      name: 'Material issue / return', prefix: 'MIS', clauses: ['7.5.9', '7.5.1'], desc: 'Released, unexpired lots only, booked to a work order.', titleT: '{direction}: {work_order}',
      sections: { Issue: [ref('work_order', 'Work order', 'work_order', { req: 1, l: 1, states: ['released', 'in_progress'] }), select('direction', 'Direction', ['Issue', 'Return to stock'], { req: 1, l: 1 }), table('lines', 'Lots', [lotRef(), num('qty', 'Qty', { req: 1, min: 0.0001 })], { req: 1 })] },
      flow: post('Post movement'),
      tools: [{ id: 'fefo', label: 'Suggest lots (first expired, first out)' }],
    },
    dispatch: {
      name: 'Dispatch', prefix: 'DSP', clauses: ['7.5.9', '7.5.11', '8.2.6'], desc: 'Batch-released devices only. Records consignee, lot and serials.', titleT: '{order}',
      sections: { Dispatch: [ref('order', 'Sales order', 'sales_order', { req: 1, l: 1, states: ['accepted'] }), date('date', 'Date', { req: 1, l: 1 }), table('lines', 'Lots', [lotRef(), num('qty', 'Qty', { req: 1, min: 0.0001 }), text('serials', 'Serial numbers')], { req: 1 }), text('consignee', 'Consignee name and address', { req: 1 }), text('carrier', 'Carrier and tracking', { req: 1 }), select('packaging', 'Packaging and label checked', PF, { req: 1 }), text('transport', 'Transport conditions', { req: 1 })] },
      flow: post('Post dispatch'),
    },
    stock_adjust: {
      name: 'Stock count & adjustment', prefix: 'ADJ', clauses: ['7.5.11', '7.5.8'], desc: 'Cycle count with independent approval of differences.', titleT: '{lot}',
      sections: { Count: [lotRef({ l: 1 }), num('counted', 'Counted qty', { req: 1, min: 0, l: 1 }), area('reason', 'Reason for difference', { req: 1 }), date('date', 'Date', { req: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], revise: false, done: 'Adjusted' }),
    },
    storage_log: {
      name: 'Storage condition log', prefix: 'STL', clauses: ['7.5.11', '6.4.1'], desc: 'Temperature and humidity of storage areas.', titleT: '{area}',
      sections: { Log: [text('area', 'Area', { req: 1 }), date('date', 'Date', { req: 1, l: 1 }), num('temperature', 'Temperature °C', { req: 1, l: 1 }), num('humidity', 'Humidity %RH', { l: 1 }), text('limits', 'Limits', { req: 1 }), select('within', 'Within limits', YN, { req: 1, l: 1 }), ref('equipment', 'Instrument', 'equipment'), area('action', 'Action if out of limits')] },
      flow: flows.log(),
    },
  },
};
