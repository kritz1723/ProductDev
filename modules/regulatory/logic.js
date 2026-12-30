// Regulatory: which requirements apply to a device in a market, what in the system proves them, and every deadline. Runs on the server and in the browser demo.
import { addDays, addMonths } from '../../shared/calc.js';
import { lite, past, same, standing, yes } from '../../shared/checks.js';
import { lastDay, workDays } from '../qms/logic.js';
import { CHANGE_Q, CHECKED, RESULT, SETS, SHORT, dossierFor, dutiesFor, principlesFor, route, traits } from './sets.js';

export const VIEWS = ['device', 'requirement', 'reg_party', 'principles', 'submission', 'declaration', 'registration', 'reg_change', 'pms', 'vigilance', 'recall'];
export const KEY = { in: 'India', eu: 'European Union', us: 'United States' }, keyOf = (m) => Object.keys(KEY).find((k) => KEY[k] === m);
const ids = (l) => l.map((x) => x.id), DEAD = ['void', 'cancelled', 'superseded', 'obsolete', 'inactive', 'rejected'], live = (l) => l.filter((r) => !DEAD.includes(r.status)), GOOD = ['approved', 'completed', 'closed', 'active', 'reported', 'kept'];
const ofDevice = (c, type, dev) => c.all(type).filter((r) => r.data.device && same(c, r.data.device, dev));
const newest = (l) => { const by = new Map(); for (const r of l) by.set(r.number, r); return [...by.values()]; };
export const deviceOf = (c, id) => { const x = id && c.get(id); return x?.type === 'complaint' ? (x.data.item && c.get(x.data.item).data.device) : x?.data.device; };
const licences = (c, dev, market) => ofDevice(c, 'registration', dev).filter((r) => r.status === 'active' && (!market || r.data.market === market));
const running = (r, on) => !past(r.data.expires, on) && !past(r.data.fee_stop, on);
/** Where a device is sold or planned: chosen in its file, or licensed, or being submitted. */
export function marketsOf(c, dev) { return [...new Set([...(dev.data.markets ?? []), ...licences(c, dev.id).map((r) => r.data.market), ...live(ofDevice(c, 'submission', dev.id)).map((r) => r.data.market)])]; }

/* ---------- what proves a requirement ---------- */
/** state: ok, part (there is something, not approved or not valid), none, ask (only a person can say). */
function find(c, dev, market, key, on) {
  const [kind, arg] = key.split(':'), d = dev.data, say = (state, l = [], note) => ({ state, ids: ids(l).slice(0, 6), ...(note && { note }) });
  const judge = (l, none) => { const x = newest(live(l)), good = x.filter((r) => GOOD.includes(r.status)); return good.length ? say('ok', good) : x.length ? say('part', x, 'Not approved yet') : say('none', [], none); };
  const mine = (type) => { const p = ofDevice(c, 'design_project', dev.id).filter((x) => x.status !== 'cancelled'); return p.flatMap((x) => c.pointing(x.id, type, 'project')); };
  const year = addMonths(on, -12);
  switch (kind) {
    case 'ask': return say('ask');
    case 'device': return dev.status === 'approved' ? say('ok', [dev]) : say('part', [dev], 'The device file is not approved');
    case 'field': return d[arg] ? say(dev.status === 'approved' ? 'ok' : 'part', [dev], dev.status === 'approved' ? undefined : 'The device file is not approved') : say('none', [], 'Not entered in the device file');
    case 'made': return judge(arg === 'pmcf' ? ofDevice(c, arg, dev.id) : mine(arg), 'No record for this device');
    case 'made-any': return judge(c.all(arg), 'No record yet');
    case 'test': {
      const l = live(mine('verification')).filter((r) => r.data.topics?.includes(arg)), v = live(mine('validation')).filter((r) => (arg === 'Shelf life' || arg === 'Transport and packaging') && r.data.kind === 'Transport / shelf life'), all = [...l, ...v], good = all.filter((r) => r.status === 'completed' && r.data.outcome === 'Pass'), bad = all.filter((r) => r.status === 'completed' && r.data.outcome === 'Fail');
      return good.length ? say('ok', good) : all.length ? say('part', all, bad.length ? 'The test failed' : 'Not finished') : say('none', [], `No verification is marked as proof of ${arg.toLowerCase()}`);
    }
    case 'sterile': return judge([...c.all('process_validation').filter((r) => ['Sterilization', 'Sterile barrier sealing'].includes(r.data.kind)), ...live(mine('verification')).filter((r) => r.data.topics?.includes('Sterility'))], 'No sterilization validation');
    case 'process': return judge(c.all('process_validation'), 'No process validation');
    case 'suppliers': return judge(c.all('supplier').filter((r) => r.status === 'approved' && r.data.criticality !== 'Minor'), 'No approved supplier');
    case 'facility': return judge(c.all('facility'), 'No qualified facility');
    case 'bom': return judge(c.all('bom').filter((r) => { const x = c.get(r.data.item).data.device; return x && same(c, x, dev.id); }), 'No device master record');
    case 'manual': return judge(c.all('document').filter((r) => r.data.level === 'Quality manual'), 'No quality manual');
    case 'proc': return judge(c.all('document').filter((r) => r.data.clauses?.includes(arg)), `No document covers clause ${arg}`);
    case 'audit': { const l = live(c.all('audit')).filter((r) => ['reported', 'closed'].includes(r.status) && !r.data.supplier), now = l.filter((r) => (r.data.planned ?? r.created_at) >= year); return now.length ? say('ok', now) : say(l.length ? 'part' : 'none', l, l.length ? 'The last audit is more than a year old' : 'No finished internal audit'); }
    case 'clinical': { const l = newest(live(ofDevice(c, 'clinical_evaluation', dev.id))), good = l.filter((r) => r.status === 'approved' && !past(r.data.next, on)); return good.length ? say('ok', good) : say(l.length ? 'part' : 'none', l, l.length ? 'Not approved, or its review is overdue' : 'No clinical evaluation'); }
    case 'pms': { const l = live(ofDevice(c, 'pms', dev.id)), last = l.filter((r) => r.status === 'approved').sort((a, b) => a.data.next.localeCompare(b.data.next)).at(-1); return last && !past(last.data.next, on) ? say('ok', [last]) : say(l.length ? 'part' : 'none', l, last ? 'The next report is overdue' : l.length ? 'Not approved yet' : 'No surveillance plan or report'); }
    case 'principles': return judge(ofDevice(c, 'principles', dev.id).filter((r) => r.data.market === arg), 'No checklist');
    case 'declaration': return judge(ofDevice(c, 'declaration', dev.id), 'Not signed');
    case 'party': { const l = c.all('reg_party').filter((r) => r.data.role === arg && !DEAD.includes(r.status)), good = l.filter((r) => r.status === 'active' && !past(r.data.expires, on)); return good.length ? say('ok', good) : say(l.length ? 'part' : 'none', l, l.length ? 'Not active, or it has ended' : 'Not entered under agents and registrations'); }
    case 'standards': return judge(c.all('requirement').filter((r) => r.data.markets.includes(market) && (!r.data.devices?.length || r.data.devices.some((x) => same(c, x, dev.id)))), 'No standard listed for this market');
    case 'predicate': { const l = live(ofDevice(c, 'submission', dev.id)).filter((r) => r.data.market === market), good = l.filter((r) => r.data.predicate_no && r.data.compare?.length && r.data.compare.every((x) => yes(x.same) || x.why)); return good.length ? say('ok', good) : say(l.length ? 'part' : 'none', l, 'The comparison is not complete'); }
    case 'licence': { const l = licences(c, dev.id, market), good = l.filter((r) => running(r, on)); return good.length ? say('ok', good) : say(l.length ? 'part' : 'none', l, l.length ? 'It has ended' : 'Nothing granted yet'); }
    case 'fee': { const l = licences(c, dev.id, market); return l.length ? (l.every((r) => !past(r.data.fee_due, on)) ? say('ok', l) : say('part', l, 'The fee is overdue')) : say('none', [], 'Starts with the licence'); }
    case 'inspected': return judge(c.all('inspection_plan'), 'No inspection plan');
    case 'samples': return judge(c.all('retained_sample'), 'No sample kept');
    case 'reports': { const l = lateReports(c, on, market); return l.length ? say('part', l, 'Overdue') : say('ok', []); }
    case 'changes': { const l = [...unchecked(c, dev.id), ...live(ofDevice(c, 'reg_change', dev.id)).filter((r) => r.status === 'approved' && r.data.actions?.some((a) => !a.done && !a.reference && past(a.by, on)))]; return l.length ? say('part', l, 'Not checked, or an authority was not told in time') : say('ok', []); }
    default: return say('ask');
  }
}
const lateReports = (c, on, market) => [...c.all('vigilance', 'draft').filter((r) => r.data.market === market && past(r.data.deadline, on)), ...c.all('recall', 'active').filter((r) => r.data.reports?.some((x) => x.market === market && !x.sent && !x.reference && past(x.by, on)))];
/** Changes to an authorised device that nobody has checked against the markets. */
export function unchecked(c, dev) {
  const seen = new Set(live(c.all('reg_change')).flatMap((r) => r.data.source ?? []).map((id) => c.get(id).number));
  return newest([...c.all('design_change').filter((r) => !DEAD.includes(r.status) && r.data.device && (!dev || same(c, r.data.device, dev)) && licences(c, r.data.device).length), ...c.all('supplier_change').filter((r) => !dev && r.status === 'approved' && yes(r.data.q_regulatory))]).filter((r) => !seen.has(r.number));
}
/** Every requirement of a market with its proof. A person's answer in a dossier counts where the system finds nothing. */
export function requirements(c, dev, market, on) {
  const said = live(ofDevice(c, 'submission', dev.id)).filter((r) => r.data.market === market).flatMap((r) => (r.data.dossier ?? []).map((x) => ({ ...x, id: r.id }))), row = (part) => (q) => {
    const x = find(c, dev, market, q.find, on), a = x.state !== 'ok' && said.findLast((s) => s.section === q.what && ['Yes', 'Not needed'].includes(s.ready) && (s.evidence || s.record));
    return { ...q, part, ...x, ...(a && (a.ready === 'Not needed' || ['ask', 'none'].includes(x.state)) && { state: a.ready === 'Yes' ? 'ok' : 'na', ids: [a.record, a.id].filter(Boolean), note: a.evidence }) };
  };
  return [...dossierFor(dev.data, market).map(row('dossier')), ...dutiesFor(dev.data, market).map(row('duty'))];
}
const tally = (l) => ({ ok: l.filter((x) => ['ok', 'na'].includes(x.state)).length, total: l.length });
const naming = (c, x) => x.ids.slice(0, 3).map((id) => { const r = c.get(id); return `${r.number} r${r.rev}`; }).join(', ');
/** The rows for a dossier. What a person entered stays. Nobody but a person says "ready". */
export function dossierRows(c, dev, market, old, on) {
  const l = dossierFor(dev.data, market), was = (what) => old.find((x) => x.section === what);
  return [...l.map((q) => { const x = find(c, dev, market, q.find, on), a = was(q.what), record = a?.record ?? (x.state === 'ok' ? x.ids[0] : undefined), evidence = a?.evidence ?? (x.state === 'ok' ? naming(c, x) : undefined); return { section: q.what, rule: q.rule, ...(evidence && { evidence }), ...(record && { record }), ...(a?.ready && { ready: a.ready }) }; }), ...old.filter((x) => !l.some((q) => q.what === x.section))];
}
export function principleRows(c, dev, market, old, on) {
  return principlesFor(dev.data, market).map((q) => { const a = old.find((x) => x.no === q.no), x = q.applies ? find(c, dev, market, q.find, on) : { state: 'none', ids: [] }; return { no: q.no, what: q.what, applies: a?.applies ?? (q.applies ? 'Yes' : 'No'), ...(a?.standard && { standard: a.standard }), ...((a?.evidence || x.state === 'ok') && { evidence: a?.evidence ?? naming(c, x) }), ...((a?.record || x.state === 'ok') && { record: a?.record ?? x.ids[0] }) }; });
}

/* ---------- time ---------- */
const EVENT = { Death: 'death', 'Serious deterioration': 'serious', 'Serious public health threat': 'threat', 'Malfunction that could recur': 'recur' };
/** Last day to report an event. In the EU and the UK a serious but anticipated deterioration has the longer time. */
export const lastReport = (market, severity, aware, anticipated) => lastDay(market, yes(anticipated) && severity === 'Serious deterioration' && ['European Union', 'United Kingdom'].includes(market) ? 'recur' : EVENT[severity], aware);
/** When a field action has to be reported. */
export function fieldLimit(market, aware, started) {
  if (market === 'India') return { rule: 'Within 15 days of becoming aware: rule 26', ...(aware && { by: addDays(aware, 15) }) };
  if (market === 'European Union') return { rule: 'Before the action starts, unless it is urgent: Article 87', ...(started && { by: started }) };
  if (market === 'United States') return { rule: 'Within 10 work days of the start, if there is a health risk: 21 CFR 806.10', ...(started && { by: workDays(started, 10) }) };
  return { rule: 'No rule is built in for this market. Look it up.' };
}
export function fieldReports(c, r, started) {
  const old = r.data.reports ?? [], markets = [...new Set((r.data.consignees ?? []).map((x) => c.get(x.customer).data.market))];
  return [...markets.map((market) => { const a = old.find((x) => x.market === market), l = fieldLimit(market, r.data.aware ?? started, started); return { market, ...l, ...a, ...(!a?.by && l.by && { by: l.by }) }; }), ...old.filter((x) => !markets.includes(x.market))];
}
/** How often the periodic report is due, in months. */
export function reportEvery(dev, market) {
  const t = traits(dev.data, market); if (market === 'European Union') return { IIa: { months: 24, rule: 'Class IIa: at least every two years, Article 86' }, IIb: { months: 12, rule: 'Class IIb: at least every year, Article 86' }, III: { months: 12, rule: 'Class III: at least every year, Article 86' }, I: { months: null, rule: 'Class I: a report when needed, Article 85' } }[t.cls];
  return market === 'India' && t.nopredicate ? { months: 6, rule: 'Every six months for two years, then yearly for two years, rule 65' } : null;
}
/** India: the licence has no end, but it lapses when the five-year fee is not paid. */
export function fees(c, d) {
  if (d.market !== 'India' || !d.issued || (d.grant && d.grant !== 'Licence')) return {};
  const due = addMonths(d.issued, 60 * ((d.fees?.length ?? 0) + 1)), dev = d.device && c.get(d.device); return { fee_due: due, fee_stop: addDays(due, dev?.data.origin === 'Imported into India' ? 90 : 180) };
}
/** Everything with a date, soonest first. */
export function deadlines(c, on) {
  const out = [], put = (r, date, what, market) => { if (date) out.push({ ...lite(r), date, what, ...(market && { market }), late: date < on }); }, dev = (r) => r.data.device && c.get(r.data.device).title;
  for (const r of c.all('vigilance')) { if (r.status === 'draft') put(r, r.data.deadline, 'Report to the authority', r.data.market); if (r.status === 'submitted') for (const f of r.data.followups ?? []) if (!f.date) put(r, f.due, 'Follow-up report', r.data.market); }
  for (const r of c.all('recall', 'active')) for (const x of r.data.reports ?? []) if (!x.sent && !x.reference) put(r, x.by, 'Report the field action', x.market);
  for (const r of c.all('submission')) { if (r.status === 'draft') put(r, r.data.target, 'Submit the dossier', r.data.market); if (r.status === 'submitted') for (const q of r.data.questions ?? []) if (!q.answered) put(r, q.due, 'Answer the authority', r.data.market); }
  for (const r of c.all('registration', 'active')) { put(r, r.data.expires, 'Authorisation ends', r.data.market); put(r, r.data.fee_due, 'Pay the retention fee', r.data.market); }
  for (const r of c.all('reg_party', 'active')) put(r, r.data.expires, 'Renew');
  for (const r of c.all('reg_change')) { if (['draft', 'review'].includes(r.status)) put(r, r.data.planned, 'Change planned, not decided'); if (r.status === 'approved') for (const a of r.data.actions ?? []) if (!a.done && !a.reference) put(r, a.by, a.when === 'Before use' ? 'Get approval before use' : 'Tell the authority', a.market); }
  const last = new Map(); for (const r of c.all('pms', 'approved')) { const k = c.get(r.data.device).number; if (!last.has(k) || last.get(k).data.next < r.data.next) last.set(k, r); } for (const r of last.values()) put(r, r.data.next, `Surveillance report${dev(r) ? `: ${dev(r)}` : ''}`);
  for (const r of c.all('requirement', 'approved')) put(r, r.data.review_by, 'Check for a new edition');
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- changes ---------- */
/** What the answers mean in each market. Nothing is said before every question is answered. */
export function judgeChange(d, markets) {
  if (!CHANGE_Q.every(([k]) => d[k])) return [];
  return markets.filter((m) => SETS.includes(m)).map((market) => { const i = 2 + SETS.indexOf(market), hit = CHANGE_Q.filter(([k]) => yes(d[k])).map((q) => q[i]), level = ['first', 'after', 'file'].find((x) => hit.includes(x)), [result, action, rule] = RESULT[market][level] ?? ['No effect', 'Keep this check on file.', '']; return { market, result, action, ...(rule && { rule }), level: level ?? 'file' }; });
}
export const changeMarkets = (c, d) => (d.device ? marketsOf(c, c.get(d.device)) : []);

/* ---------- one record ---------- */
const marketView = (c, dev, market, on) => { const t = traits(dev.data, market), rows = requirements(c, dev, market, on), dossier = rows.filter((x) => x.part === 'dossier'), duty = rows.filter((x) => x.part === 'duty'); return { market, short: SHORT[market], key: keyOf(market), cls: t.cls, assumed: t.assumed, route: route(t, market), rows, dossier: tally(dossier), duty: tally(duty), checked: CHECKED[market], every: reportEvery(dev, market), licences: ids(licences(c, dev.id, market)), submissions: ids(live(ofDevice(c, 'submission', dev.id)).filter((r) => r.data.market === market)) }; };
export function regView(c, t, r, guards, on = c.today) {
  const d = r.data, v = { today: on, ...standing(c, t, r, guards) }, dev = d.device && c.get(d.device); if (t.dueStates && !t.dueStates.includes(r.status)) v.late = false;
  if (r.type === 'device') { const l = marketsOf(c, r); Object.assign(v, { markets: l.filter((m) => SETS.includes(m)).map((m) => marketView(c, r, m, on)), others: l.filter((m) => !SETS.includes(m)).map((m) => ({ market: m, licences: ids(licences(c, r.id, m)) })), changes: ids(unchecked(c, r.id)) }); }
  if (r.type === 'principles') { const l = d.rows ?? []; v.count = { total: l.length, applies: l.filter((x) => yes(x.applies)).length, open: l.filter((x) => !x.applies || (yes(x.applies) ? !x.evidence && !x.record : !x.standard)).length }; }
  if (r.type === 'submission' && dev) { const l = d.dossier ?? [], w = requirements(c, dev, d.market, on).filter((x) => x.part === 'dossier'); Object.assign(v, { route: route(traits(dev.data, d.market), d.market), set: SETS.includes(d.market), checked: CHECKED[d.market], ready: { ok: l.filter((x) => ['Yes', 'Not needed'].includes(x.ready)).length, total: l.length }, missing: w.filter((x) => ['none', 'part'].includes(x.state)), open: (d.questions ?? []).filter((q) => !q.answered), result: ids(c.pointing(r.id, 'registration', 'submission')) }); }
  if (r.type === 'declaration' && dev) v.behind = ['made:risk_report', 'clinical', 'principles:European Union', 'party:Person responsible, PRRC (EU)', 'party:EUDAMED actor (SRN)'].map((k, i) => ({ what: ['Risk management report', 'Clinical evaluation', 'Checklist of safety and performance requirements', 'Person responsible, Article 15', 'Registration in EUDAMED'][i], ...find(c, dev, 'European Union', k, on) }));
  if (r.type === 'registration') Object.assign(v, { valid: r.status === 'active' && running(r, on), ends: [d.expires, d.fee_stop].filter(Boolean).sort()[0] });
  if (r.type === 'reg_change' && dev) Object.assign(v, { result: judgeChange(d, changeMarkets(c, d)), left: CHANGE_Q.filter(([k]) => !d[k]).length });
  if (r.type === 'vigilance') { const k = deviceOf(c, d.complaint), l = k ? marketsOf(c, c.get(k)) : [], twins = d.complaint ? live(c.pointing(d.complaint, 'vigilance', 'complaint')) : []; Object.assign(v, { limit: lastReport(d.market, d.severity, d.aware, d.anticipated), others: [...new Set([d.market, ...l])].filter(Boolean).map((m) => ({ market: m, by: lastReport(m, d.severity, d.aware, d.anticipated), here: m === d.market, report: twins.find((x) => x.data.market === m)?.id })) }); }
  if (r.type === 'recall') v.reports = fieldReports(c, r, r.status === 'draft' ? undefined : on).map((x) => ({ ...x, late: !x.sent && !x.reference && past(x.by, on) }));
  if (r.type === 'pms' && dev) v.every = marketsOf(c, dev).map((m) => ({ market: m, ...reportEvery(dev, m) })).filter((x) => x.rule);
  return v;
}
/** Records that a live view points to. */
export function regIds(v) { return [...new Set([...(v.markets ?? []).flatMap((m) => [...m.rows.flatMap((x) => x.ids), ...m.licences, ...m.submissions]), ...(v.others ?? []).flatMap((x) => x.licences ?? [x.report]), ...(v.changes ?? []), ...(v.missing ?? []).flatMap((x) => x.ids), ...(v.behind ?? []).flatMap((x) => x.ids), ...(v.result ?? []).filter((x) => typeof x === 'number')].filter(Boolean))]; }

/* ---------- department home ---------- */
export function regBoard(c, { today, brief }) {
  const names = {}, N = (id) => { if (id) names[id] = brief(c.get(id)); return id; }, devices = newest(c.all('device').filter((r) => !DEAD.includes(r.status))), due = deadlines(c, today), open = (type) => c.all(type).filter((r) => ['draft', 'review', 'submitted', 'active', 'approved'].includes(r.status)), waiting = c.all('submission').filter((r) => ['draft', 'submitted'].includes(r.status));
  const soon = addDays(today, 90), changes = unchecked(c), sent = (r) => ({ ...brief(r), device: N(r.data.device), market: r.data.market });
  return {
    today, names, due, checked: CHECKED,
    loop: [{ label: 'Prepare', note: 'Dossiers in work', n: waiting.filter((r) => r.status === 'draft').length, go: 't-submission' }, { label: 'With authority', note: 'Waiting for an answer', n: waiting.filter((r) => r.status === 'submitted').length, go: 't-submission' }, { label: 'Authorised', note: 'Valid today', n: c.all('registration', 'active').filter((r) => running(r, today)).length, go: 't-registration' }, { label: 'Changes', note: 'Not checked yet', n: changes.length, go: 't-reg_change' }, { label: 'To report', note: 'Events not reported yet', n: c.all('vigilance', 'draft').length, go: 't-vigilance' }],
    devices: devices.map((r) => ({ ...brief(r), markets: marketsOf(c, r).map((m) => { if (!SETS.includes(m)) return { market: m, licence: licences(c, r.id, m).some((x) => running(x, today)) }; const v = marketView(c, r, m, today); return { market: m, short: v.short, cls: v.cls, route: v.route?.name, dossier: v.dossier, duty: v.duty, licence: licences(c, r.id, m).some((x) => running(x, today)) }; }) })),
    submissions: waiting.map((r) => ({ ...sent(r), target: r.data.target, submitted: r.data.submitted, late: r.status === 'draft' && r.data.target < today, ready: (r.data.dossier ?? []).filter((x) => ['Yes', 'Not needed'].includes(x.ready)).length, total: r.data.dossier?.length ?? 0, questions: (r.data.questions ?? []).filter((q) => !q.answered).length })),
    licences: c.all('registration', 'active').map((r) => ({ ...sent(r), number_: r.data.number, expires: r.data.expires, fee: r.data.fee_due, ended: !running(r, today), soon: [r.data.expires, r.data.fee_due].some((x) => x && x <= soon) })), parties: c.all('reg_party', 'active').map((r) => ({ ...brief(r), no: r.data.number, expires: r.data.expires, late: past(r.data.expires, today) })),
    changes: changes.map((r) => ({ ...brief(r), device: N(r.data.device) })), checks: open('reg_change').map((r) => ({ ...brief(r), device: N(r.data.device), results: judgeChange(r.data, changeMarkets(c, r.data)), planned: r.data.planned })),
    reports: c.all('vigilance').filter((r) => ['draft', 'submitted'].includes(r.status)).map((r) => ({ ...brief(r), market: r.data.market, deadline: r.data.deadline, late: r.status === 'draft' && past(r.data.deadline, today) })), actions: c.all('recall').filter((r) => ['draft', 'active'].includes(r.status)).map((r) => ({ ...brief(r), kind: r.data.kind, open: (r.data.reports ?? []).filter((x) => !x.sent && !x.reference).length })),
  };
}

/* ---------- printable tables ---------- */
export const STATE = { ok: 'In place', na: 'Not needed', part: 'Not complete', none: 'Missing', ask: 'Answer in the dossier' };
export function regReport(kind, c, { today, state, ref }, id, key) {
  const one = (x) => { const r = x && ref(x); return r ? `${r.number} ${r.title}` : ''; };
  if (kind === 'deadlines') { const l = deadlines(c, today); return { title: 'Regulatory deadlines', note: `${l.length} dates, ${l.filter((x) => x.late).length} overdue on ${today}.`, rows: [['Date', 'What', 'Market', 'Record', 'Overdue'], ...l.map((x) => [x.date, x.what, x.market ?? '', `${x.number} ${x.title}`, x.late ? 'Yes' : 'No'])] }; }
  if (kind === 'licences') { const l = c.all('registration', 'active'); return { title: 'Market authorisations', note: `${l.length} on file, ${l.filter((r) => running(r, today)).length} valid on ${today}.`, rows: [['Device', 'Market', 'Kind', 'Number', 'Authority', 'Issued', 'Ends', 'Retention fee due', 'Valid today'], ...l.map((r) => [one(r.data.device), r.data.market, r.data.grant ?? '', r.data.number, r.data.authority, r.data.issued, r.data.expires ?? '', r.data.fee_due ?? '', running(r, today) ? 'Yes' : 'No'])] }; }
  const r = c.get(id);
  if (kind === 'market') { const v = marketView(c, r, KEY[key], today); return { title: `${v.short} requirements: ${r.title}`, number: r.number, note: `${v.market}. Class ${v.cls ?? 'not chosen'}. ${v.route ? `${v.route.name}. ` : ''}${v.dossier.ok + v.duty.ok} of ${v.rows.length} in place on ${today}. Basis: ${v.checked} A regulatory expert has to confirm this list.`, rows: [['Group', 'Requirement', 'Rule', 'State', 'Proof', 'Note'], ...v.rows.map((x) => [x.group, x.what, x.rule, STATE[x.state], x.ids.map(one).join('; '), x.note ?? ''])] }; }
  return { title: `Dossier: ${r.title}`, number: r.number, note: `${one(r.data.device)}. ${r.data.market}. ${r.data.route ?? ''}. ${state(r)}.`, rows: [['No.', 'Section', 'Rule', 'Proof', 'Record', 'Ready'], ...(r.data.dossier ?? []).map((x, i) => [i + 1, x.section, x.rule ?? '', x.evidence ?? '', one(x.record), x.ready ?? ''])] };
}
/** What goes into the downloaded file: the records named in the table. */
export const fileRecords = (c, r, key, on) => [...new Set(r.type === 'device' ? [r.id, ...marketView(c, r, KEY[key], on).rows.flatMap((x) => x.ids)] : [r.id, r.data.device, ...(r.data.dossier ?? []).map((x) => x.record)].filter(Boolean))];
