// Purchase: who may supply what, when an order may go out, and what follows from an evaluation. The guards also run in the browser demo.
import { addDays, addMonths, round, sum } from '../../shared/calc.js';
import { lineSum, past, yes } from '../../shared/checks.js';
import { supplierOf } from '../qc/logic.js';
import { compare, control, judgeAnswers, orderFor, orderProblems, performance, questionsFor } from './logic.js';

const future = (c, d, fail, what = 'Date') => { if (past(c.today, d)) fail(`${what} is in the future`); };
export const derive = {
  supplier_eval(d) { const t = d.quality * 0.5 + d.delivery * 0.3 + d.service * 0.2; if (Number.isFinite(t)) d.total = round(t); else delete d.total; },
  supplier_assessment: judgeAnswers,
  quote_comparison(d, c) { d.ranking = compare(d, (s) => c?.get(s)?.data.score); },
};

export const guards = {
  'supplier.approve': (c, r, fail) => {
    const d = r.data, last = c.pointing(r.id, 'supplier_assessment', 'supplier').filter((a) => a.status !== 'void').at(-1);
    if (d.score < 60) fail('Evaluation score is under 60 %'); if (d.criticality === 'Critical' && !yes(d.agreement)) fail('A critical supplier needs a quality agreement'); if (past(d.next_eval, c.today)) fail('Next evaluation date is in the past'); if (past(d.cert_expiry, c.today)) fail('Supplier certificate has expired');
    if (last && ['draft', 'review'].includes(last.status)) fail(`${last.number} is not finished`); else if (last?.data.result === 'Not suitable') fail(`${last.number} found the supplier not suitable`);
  },
  'supplier_assessment.submit': (c, r, fail) => {
    future(c, r.data.date, fail); for (const q of r.data.questions) if (!q.answer) fail(`"${q.question}": no answer`); else if (q.answer !== 'Not applicable' && !q.evidence) fail(`"${q.question}": write the evidence or the gap`);
    if (r.data.score === undefined) fail('No question counts for the score'); if (r.data.score < 60 && r.data.result !== 'Not suitable') fail(`A score of ${r.data.score} % is under 60 %: not suitable`); if (r.data.result !== 'Suitable' && !r.data.conditions) fail('Write the conditions or reasons'); if (past(r.data.cert_expiry, c.today)) fail('The certificate has expired');
  },
  'quality_agreement.submit': (c, r, fail) => { if (past(r.data.expires, c.today)) fail('The agreement has already expired'); },
  'supplier_eval.submit': (c, r, fail) => {
    const d = r.data; if (past(d.next_eval, c.today)) fail('Next evaluation date is in the past'); if (past(d.cert_expiry, c.today)) fail('The certificate has expired');
    if (d.decision !== 'Continue' && !d.comments) fail('Write the actions or reasons'); if (d.total < 60 && d.decision === 'Continue') fail(`A score of ${d.total} % is under 60 %: agree actions or suspend`);
  },
  'scar.send': (c, r, fail) => { if (past(r.data.due, c.today)) fail('The answer date is in the past'); },
  'scar.answer': (c, r, fail) => { future(c, r.data.answered, fail, 'Answer date'); },
  'scar.close': (c, r, fail) => { if (!yes(r.data.effective)) fail('It did not work: ask the supplier again'); },
  'supplier_change.submit': (c, r, fail) => {
    const d = r.data, doubt = ['q_spec', 'q_safety', 'q_validation', 'q_regulatory'].some((k) => yes(d[k]));
    if (doubt && d.decision !== 'Reject' && !d.evidence) fail('A question is answered "Yes": name the evidence'); if ([d.q_validation, d.q_regulatory].some(yes) && d.decision === 'Accept') fail('Validation or registration is touched: choose "Accept after our own change"');
  },
  'quote_comparison.submit': (c, r, fail) => {
    const d = r.data, w = round(d.w_price + d.w_quality + d.w_delivery), pick = d.ranking.find((x) => x.supplier === d.chosen); if (w !== 100) fail(`The weights add up to ${w} %, not 100 %`);
    if (!pick) fail('The chosen supplier made no offer'); else if (pick.points === undefined) fail('The chosen supplier does not offer everything'); if (d.ranking.length < 3 && !d.few) fail(`Only ${d.ranking.length} of 3 offers: say why`);
  },
  'quote_comparison.approve': (c, r, fail) => orderProblems(c, c.get(r.data.chosen), c.today, r.data.offers.map((o) => o.item)).forEach(fail),
  'purchase_order.issue': (c, r, fail) => {
    const d = r.data, s = c.get(d.supplier); orderProblems(c, s, c.today, d.lines.map((l) => l.item), d.due).forEach(fail); if (d.c_change !== 'Yes' && s.data.criticality !== 'Minor') fail('A change notification clause is needed for this supplier');
    for (const i of new Set([...d.lines.map((l) => l.item), ...c.pointing(r.id, 'grn', 'po').filter((g) => g.status === 'posted').flatMap((g) => g.data.lines.map((l) => l.item))])) { const got = lineSum(c, 'grn', r.id, 'po', 'posted', i), o = sum(d.lines.filter((l) => l.item === i), (l) => l.qty); if (got > o) fail(`${c.get(i).title}: ${got} already received, the order says ${o}`); }
  },
  'purchase_order.cancel': (c, r, fail) => { if (c.pointing(r.id, 'grn', 'po').some((g) => g.status === 'posted')) fail('Goods were already received'); },
};

export const effects = {
  /** The assessment fills the supplier file. Approval of the supplier stays a decision of its own. */
  'supplier_assessment.approve': (c, r) => {
    const d = r.data, s = c.get(d.supplier); if (d.result === 'Not suitable') { if (s.status === 'approved') c.setStatus(s.id, 'suspended', `${r.number}: not suitable`); return; }
    const open = s.status === 'approved' && !s.data.items?.length, items = [...new Set([...(s.data.items ?? []), ...(d.items ?? [])])], k = control(c, { ...s, data: { ...s.data, score: d.score } });
    c.patch(s.id, { method: d.method, score: d.score, ...(d.certificate && { certificate: d.certificate }), ...(d.cert_expiry && { cert_expiry: d.cert_expiry }), ...(items.length && !open && { items }), next_eval: addMonths(d.date, k.months) }, r.number);
  },
  'quality_agreement.approve': (c, r) => { const d = r.data; if ([d.c_change, d.c_access, d.c_records, d.c_nc].every(yes)) c.patch(d.supplier, { agreement: 'Yes' }, r.number); },
  'supplier_eval.approve': (c, r) => { const d = r.data; c.patch(d.supplier, { score: d.total, next_eval: d.next_eval, ...(d.certificate && { certificate: d.certificate }), ...(d.cert_expiry && { cert_expiry: d.cert_expiry }) }, `Re-evaluation ${r.number}`); if (d.decision === 'Suspend') c.setStatus(d.supplier, 'suspended', `Re-evaluation ${r.number}`); },
  'supplier_change.approve': (c, r) => { const d = r.data; if (d.decision === 'Accept after our own change') c.create('change_request', { title: `${c.get(d.supplier).title}: ${d.title}`, kind: 'Supplier', affects: [r.id, ...d.items], reason: `${d.description}\n${d.reason}`, due: d.effective }, { note: `Opened by ${r.number}` }); },
  'quote_comparison.approve': (c, r) => { const d = r.data, l = d.offers.filter((o) => o.supplier === d.chosen); c.create('purchase_order', { ...orderFor(c, l, c.today, d.chosen), requisition: d.requisition, comparison: r.id, due: addDays(c.today, Math.max(...l.map((o) => o.lead))) }, { note: `Drafted from ${r.number}` }); },
  // A changed order needs a new confirmation.
  'purchase_order.amend': (c, r) => { c.patch(r.id, { amended: (r.data.amended ?? 0) + 1, confirm_no: null, confirmed: null, confirm_note: null }, 'Order changed'); },
};
/** A lot that goes back asks the supplier for the cause, once. */
export function openScar(c, nc) {
  const supplier = nc.data.lot && nc.data.disposition === 'Return to supplier' && supplierOf(c, c.get(nc.data.lot)); if (!supplier || c.pointing(nc.id, 'scar', 'nc').some((x) => x.status !== 'cancelled')) return;
  c.create('scar', { title: nc.title, supplier, nc: nc.id, lot: nc.data.lot, problem: [nc.data.description, nc.data.evaluation].filter(Boolean).join('\n'), due: addDays(c.today, 30) }, { note: `Opened by ${nc.number}` });
}

export const tools = {
  /** Answers already given stay. */
  'supplier_assessment.questions': (c, r) => { const have = r.data.questions ?? []; return { questions: [...have, ...questionsFor(c.get(r.data.supplier).data).filter((q) => !have.some((x) => x.question === q.question))] }; },
  'supplier_eval.score': (c, r) => {
    const p = performance(c, r.data.supplier, r.data.from), note = `${p.inspected} lots inspected, ${p.receipts} receipts.`, old = (r.data.comments ?? '').split('\n').filter((l) => !/^\d+ lots inspected, \d+ receipts\.$/.test(l)).join('\n');
    return { ...(p.quality !== undefined && { quality: p.quality }), ...(p.delivery !== undefined && { delivery: p.delivery }), comments: [note, old].filter(Boolean).join('\n') };
  },
};
