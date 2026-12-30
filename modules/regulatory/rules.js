// Regulatory: when a dossier may go out, what a granted licence starts, and which authority has to know. The guards also run in the browser demo.
import { addDays, addMonths, round } from '../../shared/calc.js';
import { past, yes } from '../../shared/checks.js';
import { traceForward } from '../../server/reports.js';
import { settleLot } from '../qc/rules.js';
import { changeMarkets, dossierRows, fees, fieldReports, judgeChange, lastReport, marketsOf, principleRows, reportEvery } from './logic.js';
import { COMPARE, SETS, dossierFor, principlesFor, route, traits } from './sets.js';

const later = (c, d, fail, label = 'Date') => { if (d && d > c.today) fail(`${label} is in the future`); };
const approvedFor = (c, type, device, market) => c.all(type, 'approved').some((r) => c.get(r.data.device).number === c.get(device).number && (!market || r.data.market === market));

export const derive = {
  registration: (d, c) => { delete d.fee_due; delete d.fee_stop; Object.assign(d, fees(c, d)); },
  reg_change: (d, c, r) => {
    if (!r || r.status === 'draft') d.results = judgeChange(d, changeMarkets(c, d)).map(({ level, ...x }) => x); if (!d.results?.length) delete d.results;
    if (d.used) d.actions = d.actions?.map((x) => (x.when === 'After use' && !x.by ? { ...x, by: addDays(d.used, 30) } : x));
  },
  // The date set by hand may be earlier than the rules allow, never later.
  vigilance: (d) => { const last = lastReport(d.market, d.severity, d.aware, d.anticipated); if (last && (!d.deadline || d.deadline > last)) d.deadline = last; },
};

export const guards = {
  'principles.submit': (c, r, fail) => {
    const want = principlesFor(c.get(r.data.device).data, r.data.market); for (const q of want) if (!r.data.rows.some((x) => x.no === q.no)) fail(`Principle ${q.no} is missing`);
    for (const x of r.data.rows) if (!x.applies) fail(`Principle ${x.no}: say whether it applies`); else if (yes(x.applies) && !x.evidence && !x.record) fail(`Principle ${x.no}: name the proof`); else if (!yes(x.applies) && !x.standard) fail(`Principle ${x.no}: say why it does not apply`);
  },
  'submission.submit': (c, r, fail) => {
    const d = r.data, dev = c.get(d.device); later(c, d.submitted, fail, 'Submitted on'); if (!c.current(d.device)) fail('The medical device file must be approved');
    if (SETS.includes(d.market)) for (const q of dossierFor(dev.data, d.market)) if (!d.dossier.some((x) => x.section === q.what)) fail(`Section missing: ${q.what}`);
    for (const x of d.dossier) if (!x.ready || x.ready === 'No') fail(`Not ready: ${x.section}`); else if (!x.evidence && !x.record) fail(`${x.section}: ${x.ready === 'Yes' ? 'name the proof' : 'say why it is not needed'}`);
    if (['India', 'European Union'].includes(d.market) && !approvedFor(c, 'principles', d.device, d.market)) fail('The checklist of essential principles is not approved');
    if (d.market === 'United States') { if (!d.predicate || !d.predicate_no) fail('Name the predicate device and its 510(k) number'); if (!d.compare?.length) fail('Compare the device with the predicate'); for (const x of d.compare ?? []) if (!x.same || !x.theirs) fail(`Comparison not complete: ${x.point}`); else if (!yes(x.same) && !x.why) fail(`${x.point} is different: say why it is as safe and effective`); }
  },
  'submission.close': (c, r, fail) => {
    const d = r.data; later(c, d.decided, fail, 'Decided on'); if (d.decided < d.submitted) fail('The decision is before the submission'); if (d.outcome === 'Granted' && !d.granted_no) fail('Enter the number granted');
    if (d.outcome !== 'Withdrawn') for (const q of d.questions ?? []) if (!q.response || !q.answered) fail(`Question not answered: ${q.question}`);
  },
  'declaration.submit': (c, r, fail) => {
    const d = r.data, dev = c.get(d.device), t = traits(dev.data, 'European Union'); if (!c.current(d.device)) fail('The medical device file must be approved'); if (!t.cls) fail('Choose the EU class in the device file');
    if (!approvedFor(c, 'principles', d.device, 'European Union')) fail('The checklist of safety and performance requirements is not approved'); if (!approvedFor(c, 'clinical_evaluation', d.device)) fail('The clinical evaluation is not approved');
    if (route(t, 'European Union')?.nb && (!d.body || !d.procedure)) fail('This class needs a notified body: enter its name, number and the certificate'); if (t.outsideEu && !d.ar) fail('A maker outside the EU has to name its authorised representative');
  },
  'registration.activate': (c, r, fail) => {
    const d = r.data; if (past(d.expires, c.today)) fail('The certificate has expired'); if (past(d.fee_stop, c.today)) fail('The retention fee is too late: the licence has lapsed'); if (!c.current(d.device)) fail('The medical device file must be approved'); later(c, d.issued, fail, 'Issued');
    if (d.grant === 'EU certificate' && (!d.expires || d.expires > addMonths(d.issued, 60))) fail('An EU certificate runs for five years at most: enter its end date'); if (d.grant?.startsWith('EU') && !approvedFor(c, 'declaration', d.device)) fail('The EU declaration of conformity is not approved');
  },
  'reg_party.activate': (c, r, fail) => { if (past(r.data.expires, c.today)) fail('It has already ended'); },
  'reg_change.submit': (c, r, fail) => { if (!r.data.results?.length) fail('Choose the markets in the device file first'); if (yes(r.data.q_design) && yes(r.data.q_design_minor)) fail('The design change cannot both touch quality and not touch it'); if (yes(r.data.q_process) && yes(r.data.q_process_minor)) fail('The process change cannot both touch quality and not touch it'); },
  'reg_change.complete': (c, r, fail) => {
    later(c, r.data.used, fail, 'In use since'); for (const x of r.data.actions ?? []) if (!x.done && !x.reference) fail(`${x.market}: enter the date, or why it is not needed`); else if (x.when === 'Before use' && x.done && x.done > r.data.used) fail(`${x.market}: approval came after the change was in use. Raise a nonconformity and write it in the reference`);
  },
  'pms.submit': (c, r, fail) => { const dev = c.get(r.data.device); for (const m of marketsOf(c, dev)) { const e = reportEvery(dev, m); if (e?.months && r.data.next > addMonths(c.today, e.months)) fail(`The next report is too late. ${e.rule}`); } },
  'vigilance.submit': (c, r, fail) => { const d = r.data; later(c, d.reported, fail, 'Reported on'); if (d.reported < d.aware) fail('The report is before the event was known'); if (d.reported > d.deadline && !d.late) fail(`Reported after the last day (${d.deadline}): write why`); },
  'vigilance.close': (c, r, fail) => { for (const f of r.data.followups ?? []) if (!f.date) fail(`A follow-up report${f.due ? ` due ${f.due}` : ''} was not sent`); },
  'recall.close': (c, r, fail) => {
    for (const x of r.data.consignees) { const n = c.get(x.customer).title; if (!x.notified || !x.acknowledged) fail(`${n} has not been notified and acknowledged`); if ((x.accounted ?? 0) < x.qty) fail(`${n}: ${x.qty - (x.accounted ?? 0)} units not accounted for`); }
    for (const x of r.data.reports ?? []) if (!x.sent && !x.reference) fail(`${x.market}: enter when the authority was told, or why no report is needed`);
  },
};

export const effects = {
  /** A granted submission starts the authorisation. It is checked and signed there before anything can be sold. */
  'submission.close': (c, r) => {
    const d = r.data; if (d.outcome !== 'Granted') return; const w = SETS.includes(d.market) ? route(traits(c.get(d.device).data, d.market), d.market) : null;
    c.create('registration', { device: d.device, market: d.market, number: d.granted_no, authority: w?.who ?? '', issued: d.decided, submission: r.id, ...(w && { grant: d.market === 'India' ? (w.free ? 'Online registration (Class A)' : 'Licence') : d.market === 'United States' ? '510(k) clearance' : w.nb ? 'EU certificate' : 'EU own declaration (Class I)' }) }, { note: `Opened by ${r.number}` });
  },
  'reg_change.approve': (c, r) => {
    const WHEN = { first: 'Before use', after: 'After use', file: 'On file' };
    c.patch(r.id, { actions: judgeChange(r.data, changeMarkets(c, r.data)).map((x) => ({ market: x.market, action: x.action, when: WHEN[x.level], ...(x.level === 'first' && { by: r.data.planned }), ...(x.level === 'file' && { reference: `This check, ${r.number}` }) })) }, 'What to do in each market');
  },
  'recall.start': (c, r) => { for (const l of r.data.lots) settleLot(c, l, `${r.number} started`); c.patch(r.id, { reports: fieldReports(c, r, c.today) }, 'Last days to report'); },
  'recall.close': (c, r) => { for (const l of r.data.lots) c.setStatus(l, 'rejected', `${r.number} closed`); },
};

export const tools = {
  'principles.fill': (c, r) => ({ rows: principleRows(c, c.get(r.data.device), r.data.market, r.data.rows ?? [], c.today) }),
  'submission.checklist': (c, r) => { const d = r.data, dev = c.get(d.device), w = route(traits(dev.data, d.market), d.market); return { dossier: dossierRows(c, dev, d.market, d.dossier ?? [], c.today), ...(!d.route && w && { route: `${w.name}${w.apply === 'None' ? '' : `, ${w.apply}`}` }) }; },
  'submission.compare': (c, r) => {
    const d = r.data; if (d.market !== 'United States') return {}; const x = c.get(d.device).data, ours = { 'Intended use': x.intended_use, 'Sterile or not, shelf life': yes(x.sterile) ? 'Sterile' : 'Not sterile', Performance: x.specifications }, old = d.compare ?? [];
    return { compare: [...COMPARE.map((point) => old.find((o) => o.point === point) ?? { point, ...(ours[point] && { ours: ours[point] }) }), ...old.filter((o) => !COMPARE.includes(o.point))] };
  },
  'declaration.fill': (c, r) => {
    const d = r.data, x = c.get(d.device).data, t = traits(x, 'European Union'), who = (role) => c.all('reg_party', 'active').find((p) => p.data.role === role)?.data, nb = who('Notified body'), std = c.all('requirement', 'approved').filter((q) => q.data.markets.includes('European Union')).map((q) => `${q.title} ${q.data.edition}`).join('\n');
    const put = { maker: [c.settings.company, c.settings.address].filter(Boolean).join(', '), srn: who('EUDAMED actor (SRN)')?.number, ar: who('Authorised representative (EU)')?.name, basic_udi: x.basic_udi, product: [x.name, x.model].filter(Boolean).join(', '), purpose: x.intended_use, class: [t.cls && `Class ${t.cls}`, x.rule_eu && `rule ${x.rule_eu}`].filter(Boolean).join(', '), conforms: 'Regulation (EU) 2017/745', specs: std, body: nb && [nb.name, nb.number].filter(Boolean).join(', ') };
    return Object.fromEntries(Object.entries(put).filter(([k, v]) => v && !d[k]));
  },
  'recall.consignees': (c, r) => {
    const out = {}; for (const l of r.data.lots) for (const s of traceForward(c, l).shipments) { const k = `${s.customer}/${s.lot}`; out[k] ??= { customer: s.customer, lot: s.lot, qty: 0 }; out[k].qty = round(out[k].qty + s.qty); }
    return { consignees: Object.values(out) };
  },
  'recall.reports': (c, r) => ({ reports: fieldReports(c, r, r.status === 'draft' ? undefined : c.today) }),
};
