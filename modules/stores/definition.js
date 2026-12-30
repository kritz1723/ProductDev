import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../../server/dsl.js';
import { AREAS, VERDICTS } from './logic.js';
const post = (label, needs = []) => ({ initial: 'draft', states: { draft: st('Draft', 'open', '*'), posted: st('Posted', 'done'), void: st('Void', 'off') }, transitions: [tr('post', label, 'draft', 'posted', { sign: 'Performed by', needs }), tr('void', 'Void', 'draft', 'void', { comment: true })] });
const LIMIT = { min: -100, max: 100 }, RH = { min: 0, max: 100 };
const areaRef = (o) => ref('area', 'Storage area', 'storage_area', { states: ['active'], ...o });
const lotRef = (o) => ref('lot', 'Lot', 'lot', { req: 1, ...o });
export default {
  stages: { Stock: ['item', 'lot', 'count_sheet', 'stock_adjust'], Movements: ['grn', 'stock_transfer', 'material_issue', 'dispatch'], Storage: ['storage_area', 'storage_log', 'excursion'] },
  key: 'stores', name: 'Stores', purpose: 'Identification, status, traceability and preservation of every lot.',
  types: {
    item: {
      name: 'Item master', prefix: 'ITM', clauses: ['7.5.8', '7.4.1'], desc: 'Components, materials and finished devices.', titleT: '{code} {name}',
      sections: { Item: [text('code', 'Part code', { req: 1, unique: 1 }), text('name', 'Name', { req: 1 }), select('kind', 'Kind', ['Raw material', 'Component', 'Packaging', 'Label', 'Sub-assembly', 'Finished device', 'Spare part', 'Consumable'], { req: 1, l: 1 }), text('uom', 'Unit', { req: 1 }), text('revision', 'Specification revision', { req: 1, l: 1 }), ref('device', 'Device (for finished devices and spares)', 'device'), select('criticality', 'Criticality to safety', ['Critical', 'Major', 'Minor'], { req: 1, l: 1 }), select('sterile', 'Sterile', YN, { req: 1 }), num('min_stock', 'Reorder level', { min: 0 }), num('order_qty', 'Usual order quantity', { min: 0 })], Storage: [text('storage', 'Storage conditions', { req: 1 }), num('t_min', 'Lowest temperature °C', LIMIT), num('t_max', 'Highest temperature °C', LIMIT), num('h_max', 'Highest humidity %RH', RH), select('expires', 'Has an expiry date', YN), num('min_life', 'Least shelf life at receipt, days', { min: 0 })] },
      flow: flows.register({ by: ['manager', 'rnd:manager', 'qa:manager'], editActive: [] }), also: ['rnd', 'purchase', 'production'], open: false,
    },
    lot: {
      name: 'Lot / stock', prefix: 'LOT', clauses: ['7.5.8', '7.5.9', '7.5.11'], desc: 'Every lot with its status, balance and full genealogy. Maintained by the system.', titleT: '{lot_no} · {item}', system: true, expiry: 'expiry',
      sections: { Lot: [ref('item', 'Item', 'item', { l: 1 }), text('lot_no', 'Lot no.'), text('supplier_lot', 'Supplier lot'), date('expiry', 'Expiry', { l: 1 }), areaRef({ states: undefined, l: 1 }), text('location', 'Location', { l: 1 }), ref('source', 'Came from', '*', { l: 1 }), num('qty', 'On hand', { sys: 1, l: 1 })] },
      flow: { initial: 'quarantine', states: { quarantine: st('Quarantine', 'open'), released: st('Released', 'done'), hold: st('On hold', 'bad'), rejected: st('Rejected', 'bad') }, transitions: [] },
    },
    grn: {
      name: 'Goods receipt', prefix: 'GRN', clauses: ['7.4.3', '7.5.8'], desc: 'Receipt against PO. Creates quarantined lots and incoming inspections.', titleT: '{po}',
      sections: { Receipt: [ref('po', 'Purchase order', 'purchase_order', { req: 1, l: 1, states: ['issued'] }), date('date', 'Received', { req: 1, l: 1 }), text('delivery_note', 'Delivery note', { req: 1 }), select('condition', 'Package condition', ['Good', 'Damaged'], { req: 1 }), text('damage', 'If damaged: what was seen'), select('certificate', 'Certificate received', ['Yes', 'No', 'Not required'], { req: 1 })], Lines: [table('lines', 'Lines', [ref('item', 'Item', 'item', { req: 1 }), num('qty', 'Qty', { req: 1, min: 0.0001 }), text('supplier_lot', 'Supplier lot', { req: 1 }), date('expiry', 'Expiry'), areaRef(), text('location', 'Shelf or place', { req: 1 })], { req: 1 })] },
      flow: post('Post receipt'),
    },
    stock_transfer: {
      name: 'Stock transfer', prefix: 'TRF', clauses: ['7.5.11', '7.5.8'], desc: 'Puts lots away or moves them. Checks that the new area suits the item and the status.', titleT: '{reason}',
      sections: { Transfer: [text('reason', 'Reason', { req: 1 }), date('date', 'Date', { req: 1, l: 1 }), table('lines', 'Lots', [lotRef(), areaRef({ label: 'To area', req: 1 }), text('location', 'Shelf or place', { req: 1 })], { req: 1 })] },
      flow: post('Post transfer'),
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
      tools: [{ id: 'pick', label: 'Suggest lots (first expired, first out)' }],
    },
    count_sheet: {
      name: 'Stock count', prefix: 'CNT', clauses: ['7.5.11', '7.5.8'], desc: 'Many lots on one sheet, counted without seeing the book quantity. Differences are booked after approval.', titleT: '{kind}: {date}',
      tools: [{ id: 'due', label: 'Load the lots that are due' }],
      sections: { Count: [select('kind', 'Kind', ['Cycle count', 'Full count of an area'], { req: 1, l: 1 }), areaRef({ label: 'Area (for a full count)', l: 1 }), date('date', 'Date', { req: 1, l: 1 })], Lots: [table('lines', 'Lots', [lotRef(), num('counted', 'Counted', { min: 0 }), num('book', 'Book', { sys: 1 }), num('diff', 'Difference', { sys: 1 }), text('reason', 'Reason for the difference')])] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], revise: false, needs: ['lines'], done: 'Booked' }),
    },
    stock_adjust: {
      name: 'Stock adjustment', prefix: 'ADJ', clauses: ['7.5.11', '7.5.8'], desc: 'Corrects one lot after a count, with independent approval.', titleT: '{lot}',
      sections: { Count: [lotRef({ l: 1 }), num('counted', 'Counted qty', { req: 1, min: 0, l: 1 }), num('book', 'Book qty when submitted', { sys: 1 }), area('reason', 'Reason for difference', { req: 1 }), date('date', 'Date', { req: 1 })] },
      flow: flows.approval({ by: ['manager', 'qa:manager'], revise: false, done: 'Adjusted' }),
    },
    storage_area: {
      name: 'Storage area', prefix: 'ARE', clauses: ['7.5.11', '6.4.1', '7.5.8'], desc: 'Where stock may lie, its limits, and how often they are checked.',
      sections: { Area: [text('title', 'Area', { req: 1, unique: 1 }), select('kind', 'For', AREAS, { req: 1, l: 1 }), num('t_min', 'Lowest temperature °C', { req: 1, l: 1, ...LIMIT }), num('t_max', 'Highest temperature °C', { req: 1, l: 1, ...LIMIT }), num('h_min', 'Lowest humidity %RH', RH), num('h_max', 'Highest humidity %RH', RH), num('every', 'Log the conditions every (days)', { req: 1, min: 1, max: 366, int: 1 }), ref('equipment', 'Instrument', 'equipment'), text('access', 'Who may enter')] },
      flow: flows.register({ by: ['manager', 'qa:manager'] }),
    },
    storage_log: {
      name: 'Storage condition log', prefix: 'STL', clauses: ['7.5.11', '6.4.1'], desc: 'Temperature and humidity against the limits of the area. A reading outside blocks the stock it touches.', titleT: '{area}',
      sections: { Log: [areaRef({ req: 1 }), date('date', 'Date', { req: 1, l: 1 }), num('temperature', 'Temperature now °C', { req: 1, l: 1, ...LIMIT }), num('t_low', 'Lowest since the last log °C', LIMIT), num('t_high', 'Highest since the last log °C', LIMIT), num('humidity', 'Humidity %RH', { l: 1, ...RH }), ref('equipment', 'Instrument', 'equipment')], Result: [text('limits', 'Limits', { sys: 1 }), select('within', 'Within limits', YN, { sys: 1, l: 1 }), area('action', 'If outside: what was done at once')] },
      flow: flows.log(),
    },
    excursion: {
      name: 'Storage excursion', prefix: 'EXC', clauses: ['7.5.11', '8.3.1', '8.3.2'], desc: 'Conditions were outside the limits: decide for every lot that lay there. The lots stay blocked until then.', titleT: '{area}: {found}', due: 'due',
      sections: {
        Excursion: [ref('log', 'Condition log', 'storage_log', { req: 1 }), areaRef({ states: undefined, req: 1, l: 1 }), date('from', 'Last good reading', { sys: 1 }), date('to', 'Found on', { sys: 1, l: 1 }), text('found', 'Found', { sys: 1 }), date('due', 'Decide by', { req: 1, l: 1 })],
        Lots: [table('lots', 'Lots that lay there', [ref('lot', 'Lot', 'lot', { req: 1, copied: 1, sys: 1 }), text('limit', 'Limit of the item', { copied: 1, sys: 1 }), select('verdict', 'Decision', VERDICTS), text('reason', 'Reason or evidence')])],
        Conclusion: [area('cause', 'Cause'), area('prevent', 'What stops it from happening again')],
      },
      flow: flows.approval({ by: ['qa:manager'], revise: false, done: 'Decided', needs: ['cause', 'prevent'] }),
    },
  },
};
