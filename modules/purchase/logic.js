// Purchase: how a supplier performs, who may supply what, offers compared, and what an order must ask for. Runs on the server and in the browser demo.
import { addDays, addMonths, months, round, sum } from '../../shared/calc.js';
import { lineSum, lite, past, standing, yes } from '../../shared/checks.js';
import { reorder } from '../stores/logic.js';

export const KINDS = ['Component', 'Raw material', 'Contract manufacturer', 'Sterilization', 'Calibration', 'Service', 'Software'];
export const METHODS = ['On-site audit', 'Remote audit', 'Questionnaire', 'Certificate review', 'First article', 'History'];
export const ANSWERS = ['Meets', 'Partly', 'Does not meet', 'Not applicable'];
export const CHANGE_KINDS = ['Material', 'Process', 'Design', 'Site', 'Sub-supplier', 'Equipment', 'Software', 'End of life'];
/** The questions of an assessment. Our own wording: a company adds what it needs. for: kinds of supplier it is asked of, critical: only of critical ones. */
const QUESTIONS = [
  ['Quality system', 'Is there a certified or working quality system that covers what we buy?'], ['Quality system', 'Who decides on quality, and can that person stop a delivery?'],
  ['Product', 'Can the supplier meet every point of our specification, shown on a sample or a first article?'], ['Product', 'How does the supplier make sure that people work to the current revision?'],
  ['Control', 'How are parts checked before they are sent, and are the results kept?'], ['Control', 'Are measuring instruments calibrated and traceable to a standard?'], ['Traceability', 'Can a delivered lot be traced back to material, date and machine?'],
  ['Changes', 'Will the supplier ask us before a change of material, process, site or sub-supplier?'], ['Nonconformity', 'How fast does the supplier answer when parts are wrong, and is the cause removed?'], ['Delivery', 'Is there enough capacity, and a plan for a breakdown or a shortage?'],
  ['Sub-suppliers', 'How are the sub-suppliers of critical material chosen and checked?', { critical: 1 }], ['Access', 'May we, and the authorities, visit the site and see the records?', { critical: 1 }],
  ['Processes', 'Are processes whose result cannot be checked afterwards validated?', { for: ['Contract manufacturer', 'Sterilization'] }], ['Sterilization', 'Is the cycle validated for our product and its packaging, and is every load released on records?', { for: ['Sterilization'] }],
  ['Accreditation', 'Does an accreditation cover the quantity and range we need?', { for: ['Calibration'] }], ['Software', 'How are versions controlled, tested and announced, and for how long are they supported?', { for: ['Software'] }], ['Data', 'How is confidential data protected?', { for: ['Software', 'Service'] }],
];
const POINTS = { Meets: 1, Partly: 0.5, 'Does not meet': 0 };
const ids = (l) => l.map((x) => x.id), live = (l) => l.filter((r) => !['void', 'cancelled'].includes(r.status)), days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), one = (n) => Math.round(n * 10) / 10, pct = (a, b) => (b ? one((a / b) * 100) : undefined);

/* ---------- suppliers ---------- */
export const questionsFor = (s) => QUESTIONS.filter(([, , o]) => (!o?.critical || s.criticality === 'Critical') && (!o?.for || o.for.includes(s.kind))).map(([topic, question]) => ({ topic, question }));
export function judgeAnswers(d) { delete d.score; const l = (d.questions ?? []).filter((q) => q.answer in POINTS); if (l.length && d.questions.every((q) => q.answer)) d.score = one((sum(l, (q) => POINTS[q.answer]) / l.length) * 100); }
export const orders = (c, id) => live(c.pointing(id, 'purchase_order', 'supplier'));
/** Receipts, inspections and problems of a supplier. from: count from this date. */
export function performance(c, id, from) {
  const pos = orders(c, id), grns = pos.flatMap((p) => c.pointing(p.id, 'grn', 'po').filter((g) => g.status === 'posted' && (!from || g.data.date >= from)).map((g) => ({ g, due: p.data.due }))), ins = grns.flatMap(({ g }) => c.pointing(g.id, 'inspection', 'source')).filter((i) => ['accepted', 'rejected'].includes(i.status)), good = ins.filter((i) => i.status === 'accepted').length, late = grns.filter((x) => x.g.data.date > x.due);
  const scars = live(c.pointing(id, 'scar', 'supplier')), days_ = grns.map(({ g }) => { const at = c.get(g.data.po); return days(at.created_at.slice(0, 10), g.data.date); }).filter((n) => n >= 0);
  return { orders: pos.length, receipts: grns.length, inspected: ins.length, accepted: good, quality: pct(good, ins.length), delivery: pct(grns.length - late.length, grns.length), daysLate: late.length ? one(sum(late, (x) => days(x.due, x.g.data.date)) / late.length) : 0, lead: days_.length ? Math.round(sum(days_) / days_.length) : undefined, scars: scars.filter((x) => x.status !== 'closed').length, spend: round(sum(pos.filter((p) => p.status !== 'draft'), (p) => sum(p.data.lines, (l) => l.qty * (l.price ?? 0)))) };
}
/** How closely to watch a supplier, and how often to evaluate it again. */
export function control(c, s, p = performance(c, s.id)) {
  if (s.data.score === undefined) return { level: s.data.criticality === 'Critical' ? 'Close' : 'Normal', months: 12, why: 'not evaluated yet' };
  const why = [s.data.criticality === 'Critical' && 'critical supply', s.data.score < 75 && `score ${s.data.score} %`, p.quality < 90 && `${p.quality} % of lots accepted`, p.scars > 0 && 'corrective action open'].filter(Boolean);
  const bad = why.length - (s.data.criticality === 'Critical' ? 1 : 0); if (bad) return { level: 'Close', months: 6, why: why.join(', ') };
  if (s.data.criticality === 'Critical') return { level: 'Close', months: 12, why: why[0] }; return s.data.criticality === 'Major' ? { level: 'Normal', months: 24, why: 'major supply, good results' } : { level: 'Light', months: 36, why: 'minor supply, good results' };
}
export const agreements = (c, id, on) => c.pointing(id, 'quality_agreement', 'supplier').filter((a) => a.status === 'approved' && !past(a.data.expires, on));
export const assessed = (c, id) => c.pointing(id, 'supplier_assessment', 'supplier').filter((a) => a.status === 'approved' && a.data.result !== 'Not suitable');
/** What stands against an order. item: also for this item. */
export function orderProblems(c, s, on, items = [], arrives) {
  const out = []; if (s.status !== 'approved') out.push(`${s.title} is not an approved supplier`); if (past(s.data.next_eval, on)) out.push(`${s.title} is overdue for re-evaluation`); if (s.data.criticality !== 'Minor' && past(s.data.cert_expiry, on)) out.push(`The certificate of ${s.title} expired on ${s.data.cert_expiry}`);
  if (s.data.items?.length) for (const i of items) if (!s.data.items.includes(i)) out.push(`${s.title} is not approved for ${c.get(i).title}`);
  for (const x of c.pointing(s.id, 'supplier_change', 'supplier')) if (['draft', 'review'].includes(x.status) && x.data.effective <= (arrives ?? on) && x.data.items.some((i) => items.includes(i))) out.push(`${x.number} ${x.title} is not decided, and changed goods could arrive`); else if (x.status === 'approved' && x.data.items.some((i) => items.includes(i))) for (const q of c.pointing(x.id, 'change_request', 'affects')) if (['draft', 'approved'].includes(q.status)) out.push(`${q.number} ${q.title} is not closed`);
  return out;
}
/** Who can supply an item: approved for it by name, or delivered it before. Best score first. */
export function sources(c, item, on) {
  return c.all('supplier', 'approved').map((s) => { const last = orders(c, s.id).filter((p) => p.status !== 'draft' && p.data.lines.some((l) => l.item === item)).at(-1); return { s, last, named: s.data.items?.includes(item) }; }).filter((x) => x.named || (x.last && !x.s.data.items?.length)).map(({ s, last }) => ({ supplier: s.id, score: s.data.score, price: last?.data.lines.find((l) => l.item === item).price, date: last?.created_at.slice(0, 10), stop: orderProblems(c, s, on, [item])[0] })).sort((a, b) => !!a.stop - !!b.stop || (b.score ?? 0) - (a.score ?? 0));
}

/* ---------- offers and orders ---------- */
/** Ranks the offers. Every supplier has to offer the same lines to be compared. scoreOf(supplier): last evaluation score. */
export function compare(d, scoreOf = () => undefined) {
  const by = new Map(), need = {}; for (const o of d.offers ?? []) { if (!o.supplier || !o.item) continue; if (!by.has(o.supplier)) by.set(o.supplier, []); by.get(o.supplier).push(o); need[o.item] = Math.max(need[o.item] ?? 0, o.qty || 0); }
  const l = [...by].map(([supplier, offers]) => ({ supplier, total: round(sum(offers, (o) => o.qty * o.price)), lead: Math.max(...offers.map((o) => o.lead ?? 0)), score: scoreOf(supplier), whole: Object.entries(need).every(([i, q]) => sum(offers.filter((o) => o.item === +i), (o) => o.qty) >= q) })), full = l.filter((x) => x.whole), low = Math.min(...full.map((x) => x.total)), fast = Math.min(...full.map((x) => x.lead));
  const share = (best, x) => (x ? best / x : 1) * 100, w = { p: d.w_price ?? 40, q: d.w_quality ?? 40, t: d.w_delivery ?? 20 };
  return l.map((x) => ({ supplier: x.supplier, total: x.total, lead: x.lead, score: x.score, ...(x.whole ? { points: one((share(low, x.total) * w.p + (x.score ?? 0) * w.q + share(fast, x.lead) * w.t) / 100) } : { note: 'Does not offer everything' }), ...(x.whole && x.score === undefined && { note: 'Not evaluated yet' }) })).sort((a, b) => (b.points ?? -1) - (a.points ?? -1));
}
/** The text every order carries, by the most critical item on it. */
export function demands(c, items) {
  const l = items.map((i) => c.get(i)), top = ['Critical', 'Major', 'Minor'].find((k) => l.some((i) => i.data.criticality === k)), exp = l.some((i) => yes(i.data.expires)), cold = l.filter((i) => i.data.t_min !== undefined || i.data.t_max !== undefined);
  return ['Supply to the stated specification and revision only.', top === 'Minor' ? 'State the lot number on the delivery note.' : 'Send a certificate of conformity for every lot, with the lot number.', top === 'Critical' && 'Send the measured results of the critical characteristics.', top !== 'Minor' && 'Do not change material, process, site or sub-supplier without our written agreement.', exp && 'Print the expiry date on the label.', ...cold.map((i) => `Transport ${i.title} at ${i.data.t_min ?? 'any'} to ${i.data.t_max ?? 'any'} °C.`), 'We inspect on receipt. Lots that do not meet the specification go back.'].filter(Boolean).join('\n');
}
/** A new order as far as it can be filled in. */
export function orderFor(c, lines, on, supplier = lines.length ? sources(c, lines[0].item, on).find((s) => !s.stop)?.supplier : undefined) {
  return { supplier, lines: lines.map(({ item, qty, price }) => { const i = c.get(item); return { item, qty, price: price ?? (supplier && sources(c, item, on).find((s) => s.supplier === supplier)?.price), spec: `${i.data.code} rev ${i.data.revision}` }; }), requirements: demands(c, lines.map((l) => l.item)), c_change: 'Yes' };
}
/** Approved requests that no order or comparison has taken up. */
export const waiting = (c) => c.all('requisition', 'approved').filter((r) => ![...c.pointing(r.id, 'purchase_order', 'requisition'), ...c.pointing(r.id, 'quote_comparison', 'requisition').filter((q) => q.status !== 'obsolete')].some((x) => !['cancelled', 'void'].includes(x.status)));
export const progress = (c, po) => [...new Set(po.data.lines.map((l) => l.item))].map((item) => { const ordered = sum(po.data.lines.filter((l) => l.item === item), (l) => l.qty), got = lineSum(c, 'grn', po.id, 'po', 'posted', item); return { item, ordered, got, left: round(Math.max(0, ordered - got)) }; });
const promise = (p) => p.data.confirmed ?? p.data.due;

/* ---------- one record ---------- */
export const VIEWS = ['supplier', 'supplier_assessment', 'quality_agreement', 'supplier_eval', 'scar', 'supplier_change', 'requisition', 'quote_comparison', 'purchase_order'];
export function purView(c, t, r, guards) {
  const v = standing(c, t, r, guards), d = r.data, on = c.today, s = r.type === 'supplier' ? r : d.supplier && c.get(d.supplier); v.today = on;
  if (s && ['supplier', 'supplier_assessment', 'supplier_eval'].includes(r.type)) { v.card = performance(c, s.id, r.type === 'supplier_eval' ? d.from : undefined); v.control = control(c, s); v.evalBy = addMonths(on, v.control.months); }
  if (r.type === 'supplier') {
    const of = (type) => ids(live(c.pointing(r.id, type, 'supplier')).reverse()), lots = orders(c, r.id).flatMap((p) => c.pointing(p.id, 'grn', 'po')).filter((g) => g.status === 'posted').flatMap((g) => c.pointing(g.id, 'lot', 'source'));
    Object.assign(v, { stop: ['draft', 'inactive'].includes(r.status) ? [] : orderProblems(c, r, on, []), agreement: agreements(c, r.id, on).at(-1)?.id, assessments: of('supplier_assessment'), evals: of('supplier_eval'), agreements: of('quality_agreement'), scars: of('scar'), changes: of('supplier_change'), audits: of('audit'), pos: orders(c, r.id).reverse().slice(0, 60).map((p) => ({ id: p.id, due: p.data.due, total: round(sum(p.data.lines, (l) => l.qty * (l.price ?? 0))) })), lots: lots.reverse().slice(0, 60).map((l) => ({ lot: l.id, date: l.created_at.slice(0, 10) })), items: d.items ?? [...new Set(orders(c, r.id).flatMap((p) => p.data.lines.map((l) => l.item)))],
      history: c.pointing(r.id, 'supplier_eval', 'supplier').filter((x) => x.status === 'approved').map((x) => ({ id: x.id, period: x.data.period, quality: x.data.quality, delivery: x.data.delivery, service: x.data.service, total: x.data.total })) });
  }
  if (r.type === 'scar') v.later = d.action_date ? orders(c, d.supplier).flatMap((p) => c.pointing(p.id, 'grn', 'po')).filter((g) => g.status === 'posted' && g.data.date >= d.action_date).flatMap((g) => c.pointing(g.id, 'inspection', 'source')).filter((i) => ['accepted', 'rejected'].includes(i.status)).map((i) => ({ id: i.id, ok: i.status === 'accepted' })) : [];
  if (r.type === 'supplier_change') { v.open = c.all('purchase_order', 'issued').filter((p) => p.data.supplier === d.supplier && p.data.lines.some((l) => d.items.includes(l.item))).map((p) => p.id); v.requests = ids(c.pointing(r.id, 'change_request', 'affects')); }
  if (r.type === 'requisition') { v.taken = ids(live([...c.pointing(r.id, 'purchase_order', 'requisition'), ...c.pointing(r.id, 'quote_comparison', 'requisition')])); v.sources = d.lines.map((l) => ({ item: l.item, qty: l.qty, from: sources(c, l.item, on) })); v.order = r.status === 'approved' && !v.taken.length ? orderFor(c, d.lines, on) : null; }
  if (r.type === 'quote_comparison') { v.orders = ids(live(c.pointing(r.id, 'purchase_order', 'comparison'))); v.count = new Set((d.offers ?? []).map((o) => o.supplier)).size; }
  if (r.type === 'purchase_order') { v.progress = progress(c, r); v.receipts = ids(live(c.pointing(r.id, 'grn', 'po'))); v.bills = ids(live(c.pointing(r.id, 'supplier_bill', 'po'))); v.total = round(sum(d.lines, (l) => l.qty * (l.price ?? 0))); v.promise = promise(r); v.behind = r.status === 'issued' && promise(r) < on ? days(promise(r), on) : 0; v.noplan = [...new Set(d.lines.map((l) => l.item))].filter((i) => !c.pointing(i, 'inspection_plan', 'item').some((p) => p.status === 'approved' && p.data.stage === 'Incoming')); }
  return v;
}
/** Ids a view mentions, so that the reader gets their names. */
export const purIds = (v) => [v.agreement, ...['assessments', 'evals', 'agreements', 'scars', 'changes', 'audits', 'open', 'requests', 'taken', 'orders', 'receipts', 'bills', 'noplan', 'items'].flatMap((k) => (Array.isArray(v[k]) ? v[k] : [])), ...['pos', 'later', 'history'].flatMap((k) => (v[k] ?? []).map((x) => x.id)), ...(v.lots ?? []).map((x) => x.lot), ...(v.progress ?? []).map((x) => x.item), ...(v.sources ?? []).flatMap((x) => [x.item, ...x.from.map((f) => f.supplier)]), v.order?.supplier].filter(Boolean);
/** The complete file of one supplier. */
export function supplierRecords(c, id) {
  const out = [id], add = (l) => out.push(...ids(live(l))); for (const t of ['supplier_assessment', 'quality_agreement', 'supplier_eval', 'audit', 'scar', 'supplier_change', 'purchase_order']) add(c.pointing(id, t, 'supplier'));
  for (const p of orders(c, id)) add(c.pointing(p.id, 'grn', 'po')); return [...new Set(out)];
}

/* ---------- department home ---------- */
/** brief(r): the record as the reader may see it. */
export function purBoard(c, { today, brief = lite }) {
  const names = {}, N = (id) => { names[id] ??= brief(c.get(id)); return id; }, soon = addDays(today, 30), wait = waiting(c), draft = (o) => { o.lines.forEach((l) => N(l.item)); if (o.supplier) N(o.supplier); return o; };
  const open = c.all('purchase_order').filter((p) => ['draft', 'issued'].includes(p.status)).map((p) => ({ ...brief(p), due: promise(p), confirmed: !!p.data.confirmed, late: p.status === 'issued' && promise(p) < today, total: round(sum(p.data.lines, (l) => l.qty * (l.price ?? 0))), left: progress(c, p).filter((x) => x.left).map((x) => ({ item: N(x.item), left: x.left, got: x.got })) })).sort((a, b) => a.due.localeCompare(b.due)), sent = open.filter((p) => p.status === 'issued');
  const suppliers = c.all('supplier').filter((s) => s.status !== 'inactive').map((s) => { const p = performance(c, s.id), k = control(c, s, p); return { ...brief(s), criticality: s.data.criticality, kind: s.data.kind, score: s.data.score, next: s.data.next_eval, cert: s.data.cert_expiry, due: ['approved', 'suspended'].includes(s.status) && !!s.data.next_eval && s.data.next_eval <= soon, stop: s.status === 'approved' ? orderProblems(c, s, today)[0] : undefined, agreement: agreements(c, s.id, today).length > 0, needs: s.data.criticality === 'Critical', control: k, p }; });
  const scars = c.all('scar').filter((x) => ['draft', 'sent', 'answered'].includes(x.status)).map((x) => ({ ...brief(x), supplier: N(x.data.supplier), due: x.data.due, late: x.status !== 'answered' && x.data.due < today })), changes = c.all('supplier_change').filter((x) => ['draft', 'review'].includes(x.status)).map((x) => ({ ...brief(x), supplier: N(x.data.supplier), kind: x.data.kind, effective: x.data.effective, late: x.data.effective < today }));
  const low = reorder(c, today).filter((x) => x.suggest).map((x) => ({ ...x, item: N(x.item), from: sources(c, x.item, today).map((s) => ({ ...s, supplier: N(s.supplier) })), order: draft(orderFor(c, [{ item: x.item, qty: x.suggest }], today)), asked: c.pointing(x.item, 'requisition').filter((r) => ['draft', 'review'].includes(r.status) || wait.some((w) => w.id === r.id)).map((r) => N(r.id)) })), all = c.all('purchase_order').filter((p) => !['draft', 'cancelled'].includes(p.status)), bySupplier = suppliers.filter((s) => s.p.receipts);
  return {
    today, names, loop: [{ label: 'Asked', note: 'Requests to turn into orders', n: wait.length + c.all('requisition').filter((r) => ['draft', 'review'].includes(r.status)).length, go: 't-requisition' }, { label: 'Compare', note: 'Offers not decided', n: c.all('quote_comparison').filter((q) => ['draft', 'review'].includes(q.status)).length, go: 't-quote_comparison' }, { label: 'On order', note: 'Not fully received', n: sent.length, go: 't-purchase_order' }, { label: 'Late', note: 'Past the promised date', n: sent.filter((p) => p.late).length, go: 't-purchase_order' }, { label: 'Evaluate', note: 'Suppliers due in 30 days', n: suppliers.filter((s) => s.due).length, go: 't-supplier_eval' }],
    orders: open, requests: wait.map((r) => ({ ...brief(r), needed: r.data.needed, late: r.data.needed < today, lines: r.data.lines.map((l) => ({ item: N(l.item), qty: l.qty })), order: draft(orderFor(c, r.data.lines, today)) })), comparisons: c.all('quote_comparison').filter((q) => ['draft', 'review'].includes(q.status)).map((q) => ({ ...brief(q), offers: new Set(q.data.offers.map((o) => o.supplier)).size })), reorder: low,
    suppliers, scars, changes, performance: bySupplier.map((s) => ({ id: s.id, type: s.type, number: s.number, rev: s.rev, title: s.title, status: s.status, ...s.p })).sort((a, b) => (a.quality ?? 101) - (b.quality ?? 101)), spend: bySupplier.filter((s) => s.p.spend).map((s) => ({ label: s.title, value: s.p.spend })).sort((a, b) => b.value - a.value),
    months: months(today, 6).map((m) => { const g = c.all('grn').filter((x) => x.status === 'posted' && x.data.date.startsWith(m)), i = g.flatMap((x) => c.pointing(x.id, 'inspection', 'source')).filter((x) => ['accepted', 'rejected'].includes(x.status)); return { month: m, orders: all.filter((p) => p.created_at.startsWith(m)).length, receipts: g.length, ontime: pct(g.filter((x) => x.data.date <= c.get(x.data.po).data.due).length, g.length), quality: pct(i.filter((x) => x.status === 'accepted').length, i.length) }; }),
  };
}

/* ---------- printable tables ---------- */
export function purReport(kind, c, { today, state, typeName, ref }, id) {
  const one = (x) => { const r = x && ref(x); return r ? `${r.number} ${r.title}` : ''; };
  if (kind === 'approved') { const l = c.all('supplier', 'approved'); return { title: 'Approved suppliers', note: `${l.length} approved, ${l.filter((s) => orderProblems(c, s, today).length).length} of them blocked for new orders on ${today}.`, rows: [['Supplier', 'Supplies', 'Criticality', 'Approved for', 'Score %', 'Certificate until', 'Quality agreement', 'Evaluate by', 'Orders'], ...l.map((s) => [`${s.number} ${s.title}`, s.data.kind, s.data.criticality, (s.data.items ?? []).map((i) => ref(i).title).join(', ') || s.data.scope, s.data.score ?? '', s.data.cert_expiry ?? '', agreements(c, s.id, today).map((a) => a.number).join(', ') || s.data.agreement, s.data.next_eval ?? '', orderProblems(c, s, today)[0] ?? 'Allowed'])] }; }
  if (kind === 'orders') { const l = c.all('purchase_order', 'issued').sort((a, b) => promise(a).localeCompare(promise(b))); return { title: 'Open purchase orders', note: `${l.length} open, ${l.filter((p) => promise(p) < today).length} late on ${today}.`, rows: [['Order', 'Supplier', 'Item', 'Ordered', 'Received', 'To come', 'Due', 'Confirmed for'], ...l.flatMap((p) => progress(c, p).map((x) => [p.number, one(p.data.supplier), one(x.item), x.ordered, x.got, x.left, p.data.due, p.data.confirmed ?? '']))] }; }
  if (kind === 'performance') { const l = c.all('supplier').filter((s) => s.status !== 'inactive').map((s) => ({ s, p: performance(c, s.id) })).filter((x) => x.p.receipts); return { title: 'Supplier performance', note: `${l.length} suppliers with receipts up to ${today}.`, rows: [['Supplier', 'Receipts', 'Lots inspected', 'Lots accepted %', 'On time %', 'Days late on average', 'Open corrective actions', 'Control'], ...l.map(({ s, p }) => [`${s.number} ${s.title}`, p.receipts, p.inspected, p.quality ?? '', p.delivery ?? '', p.daysLate, p.scars, control(c, s, p).level])] }; }
  if (kind === 'supplier') { const r = c.get(id); return { title: `Supplier file: ${r.title}`, number: r.number, note: `${r.data.criticality} supplier, ${state(r).toLowerCase()}. ${orderProblems(c, r, today)[0] ?? `Orders allowed on ${today}.`}`, rows: [['Kind', 'Number', 'Revision', 'Title', 'Date', 'Status'], ...supplierRecords(c, id).map((x) => { const q = ref(x), k = c.get(x); return [typeName(q.type), q.number, q.rev, q.title, k.data.date ?? k.created_at.slice(0, 10), state(q)]; })] }; }
}
