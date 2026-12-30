// QMS: what stops a step, and what follows from it. The guards also run in the browser demo.
import { RISK_HIGH, clauseList, lastDay, plusDays, qmsDerive, reportAdvice, suggestProgramme } from './logic.js';
import { capaDerive, lacks, luck } from './capa.js';
import { QUESTIONS } from './questions.js';

export const derive = { ...qmsDerive, capa: capaDerive };
const yes = (v) => v === 'Yes', SERIOUS = ['Serious injury', 'Death'];

export const guards = {
  'document.approve': (c, r, fail) => { const x = r.data.change && c.get(r.data.change); if (x && !['approved', 'closed'].includes(x.status)) fail(`${x.number} is not approved yet, so this document cannot become effective`); },
  'document_review.complete': (c, r, fail) => {
    const d = r.data; if (c.get(d.document).status !== 'approved') fail('The document has been replaced or withdrawn meanwhile');
    if (d.outcome === 'Still valid') { if (!d.next) fail('Set the next review date'); else if (d.next <= c.today) fail('The next review date has to be in the future'); } else if (!d.reason) fail('Say what has to change, or why it is withdrawn');
  },
  'controlled_copy.issue': (c, r, fail) => { if (c.get(r.data.document).status !== 'approved') fail('Only the effective revision can be issued'); },
  'extension.submit': (c, r, fail) => { const x = c.get(r.data.record); if (['closed', 'void', 'rejected', 'done'].includes(x.status)) fail(`${x.number} is already finished`); if (x.data.due && r.data.due <= x.data.due) fail(`${x.number} is due on ${x.data.due}: the new date has to be later`); },
  'extension.approve': (c, r, fail) => { if (c.get(r.data.record).data.owner === c.user.id) fail('The owner cannot grant their own extension'); },
  'change_request.close': (c, r, fail) => { for (const t of r.data.tasks) if (!yes(t.done)) fail(`Task "${t.task}" is not done`); },
  'nc.dispose': (c, r, fail) => {
    const d = r.data; if (d.lot && d.disposition === 'No product affected') fail('A lot is linked, so choose what happens to it'); if (!d.lot && d.disposition !== 'No product affected') fail('No lot is linked to this disposition');
    if (d.lot && d.qty > (c.get(d.lot).data.qty ?? 0)) fail('Affected quantity is more than the stock on hand');
    if (yes(d.delivered) && !d.field_action) fail('Affected product was delivered: state the effect on users and the action in the field');
  },
  'nc.close': (c, r, fail) => {
    if (r.data.source) for (const x of c.pointing(r.data.source, 'oot', 'calibration')) if (['draft', 'review'].includes(x.status)) fail(`${x.number}: the results measured with this instrument are not assessed yet`);
    if (r.data.disposition !== 'Rework') return;
    const rw = c.pointing(r.id, 'rework', 'nc').filter((x) => x.status === 'completed').at(-1); if (!rw) { fail('Rework is not completed'); return; }
    if (!c.pointing(rw.id, 'inspection', 'source').some((i) => i.status === 'accepted')) fail('Re-inspection after rework is not accepted');
  },
  'capa.open': (c, r, fail) => lacks(r.data, ['team'], fail),
  'capa.plan': (c, r, fail) => { lacks(r.data, ['team', 'isnot', 'containment', 'escape_cause', 'proof', 'options', 'choice'], fail); if (r.data.method === '8D' && r.data.options?.length && !r.data.options.some((x) => yes(x.chosen))) fail('D5: mark at least one action as chosen'); if (r.data.causes?.length && !r.data.causes.some((x) => x.verdict === 'Root cause')) fail('No possible cause is marked "Root cause"'); },
  'capa.implemented': (c, r, fail) => { r.data.actions.forEach((a) => { if (!a.done || !a.evidence) fail(`Action "${a.action}" needs a done date and evidence`); }); lacks(r.data, ['prevent'], fail); },
  'capa.close': (c, r, fail) => { lacks(r.data, ['lessons'], fail); const d = r.data, p = luck(d.before_bad, d.before_n, d.after_bad, d.after_n); if (p !== null && yes(d.effective) && d.after_bad / d.after_n >= d.before_bad / d.before_n) fail('The share of faulty units did not go down, so the CAPA is not effective'); if (!yes(r.data.effective)) fail('Not effective: send it back to investigation'); if (c.today < r.data.check_on) fail(`The effectiveness check is planned for ${r.data.check_on}`); },
  'audit_program.submit': (c, r, fail) => {
    r.data.rows.forEach((x, i) => { const at = `Row ${i + 1}`, bad = clauseList(x.clauses).filter((k) => !QUESTIONS[k]); if (bad.length) fail(`${at}: clause ${bad.join(', ')} is not known`); if (!x.lead) fail(`${at}: choose a lead auditor`); else if (c.deptsOf(x.lead)[x.department]) fail(`${at}: the lead auditor belongs to the audited department`); if (!x.planned.startsWith(String(r.data.year))) fail(`${at}: the date is not in ${r.data.year}`); });
  },
  'audit.start': (c, r, fail) => {
    if (r.data.kind === 'Internal') { if (!r.data.department) fail('Choose the audited department'); else if (c.deptsOf(r.data.lead)[r.data.department]) fail('The lead auditor belongs to the audited department'); }
    if (r.data.kind === 'Supplier' && !r.data.supplier) fail('Choose the supplier');
  },
  'audit.report': (c, r, fail) => {
    if (c.user.id !== r.data.lead) fail('The lead auditor signs the report');
    for (const q of r.data.checklist ?? []) if (!q.result) fail(`Clause ${q.clause}: "${q.question}" has no result`); else if (q.result === 'Does not conform' && !(r.data.findings ?? []).some((f) => f.clause.trim() === q.clause.trim() && ['Major', 'Minor'].includes(f.grade))) fail(`Clause ${q.clause} does not conform: write a major or minor finding for it`);
  },
  'audit.close': (c, r, fail) => { for (const x of c.pointing(r.id, 'capa', 'sources')) if (!['closed', 'void'].includes(x.status)) fail(`${x.number} is still open`); },
  'complaint.assess': (c, r, fail) => {
    const d = r.data; if (!yes(d.investigate) && !d.no_investigation) fail('Say why no investigation is needed');
    if (!yes(d.reportable) && !c.has('regulatory', 'manager')) { if (SERIOUS.includes(d.harm)) fail('Only the regulatory manager can decide that serious harm is not reportable'); else if (reportAdvice(d) === 'report') fail('The answers point to a report. Only the regulatory manager can decide otherwise'); }
  },
  'complaint.close': (c, r, fail) => {
    const d = r.data; if (yes(d.investigate) && (!d.investigation || !d.cause)) fail('Investigation and cause are needed');
    if (yes(d.reportable)) { const v = c.pointing(r.id, 'vigilance', 'complaint'); if (!v.length || v.some((x) => x.status === 'draft')) fail('The vigilance report has not been sent'); }
  },
  'process_risk.submit': (c, r, fail) => { if (r.data.r_score > r.data.score) fail('The score after control is higher than before'); if (r.data.r_score >= RISK_HIGH && !r.data.accept) fail(`Still ${r.data.r_score} after control: say why it is accepted, or add controls`); },
};

/** Copies of a document that is no longer effective have to come back. */
const callBack = (c, id, note) => { for (const x of c.pointing(id, 'controlled_copy', 'document')) if (x.status === 'issued') c.setStatus(x.id, 'recall', note); };
export const effects = {
  'document.approve': (c, r) => { if (r.supersedes) callBack(c, r.supersedes, `${r.number} is now at revision ${r.rev}`); },
  'document.obsolete': (c, r) => callBack(c, r.id, `${r.number} was withdrawn`),
  'document_review.complete': (c, r) => {
    const d = r.data, doc = c.get(d.document); if (d.outcome === 'Still valid') { c.patch(doc.id, { review_by: d.next }, `Reviewed in ${r.number}`); return; }
    c.create('change_request', { title: `${d.outcome === 'Withdraw' ? 'Withdraw' : 'Change'} ${doc.data.code} ${doc.title}`.slice(0, 480), kind: 'Document', affects: [doc.id], reason: d.reason, due: plusDays(c.today, 30) }, { note: `From ${r.number}` });
  },
  'extension.approve': (c, r) => { c.patch(r.data.record, { due: r.data.due }, `More time granted in ${r.number}`); },
  'audit_program.approve': (c, r) => {
    const old = c.all('audit').filter((a) => a.status !== 'void' && a.data.programme && c.get(a.data.programme).number === r.number);
    for (const x of r.data.rows) if (!old.some((a) => a.data.department === x.department && a.data.planned === x.planned)) c.create('audit', { title: `Internal audit ${x.planned}`, programme: r.id, kind: 'Internal', department: x.department, clauses: clauseList(x.clauses), planned: x.planned, lead: x.lead, scope: r.data.criteria }, { note: `From ${r.number}` });
  },
  'audit.report': (c, r) => {
    const boss = c.managersOf(r.data.kind === 'Supplier' ? 'purchase' : r.data.department)[0]?.id ?? r.data.lead;
    for (const f of r.data.findings ?? []) if (['Major', 'Minor'].includes(f.grade)) c.create('capa', { title: `${f.clause}: ${f.finding}`.slice(0, 480), kind: 'Corrective', sources: [r.id], ...(f.grade === 'Major' && { method: '8D' }), statement: `Audit finding (${f.grade}) against ${f.clause}: ${f.finding}`, risk: f.grade === 'Major' ? 'High' : 'Medium', owner: boss, due: plusDays(c.today, f.grade === 'Major' ? 30 : 60) });
  },
  'complaint.assess': (c, r) => {
    if (!yes(r.data.reportable) || c.pointing(r.id, 'vigilance', 'complaint').length) return;
    const market = r.data.customer && c.get(r.data.customer).data.market, event = { Death: 'death', 'Serious injury': 'serious' }[r.data.harm] ?? 'recur';
    c.create('vigilance', { title: r.title, complaint: r.id, aware: r.data.received, description: r.data.description, market, severity: { Death: 'Death', 'Serious injury': 'Serious deterioration' }[r.data.harm] ?? 'Malfunction that could recur', deadline: lastDay(market, event, r.data.received) });
  },
};

export const tools = {
  /** One or two questions for each clause in the plan that has none yet. */
  'audit.checklist': (c, r) => { const have = r.data.checklist ?? []; return { checklist: [...have, ...r.data.clauses.filter((k) => !have.some((q) => q.clause.trim() === k)).flatMap((clause) => (QUESTIONS[clause] ?? []).map((question) => ({ clause, question })))] }; },
  /** Keeps the rows that are there; adds the departments that are missing. */
  'audit_program.suggest': (c, r, { departments }) => { const have = r.data.rows ?? []; return { rows: [...have, ...suggestProgramme(c, r.data.year, departments.filter((d) => !have.some((x) => x.department === d.key)), c.today)] }; },
};
