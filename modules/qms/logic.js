// QMS: what the department's records mean together. Runs on the server and in the browser demo.
// `c` is anything offering get(id), all(type) and pointing(id, type, field).
export const AUDIT_KINDS = ['Internal', 'Supplier', 'Certification body', 'Authority inspection'];
export const PROBLEM_CODES = ['Performance', 'Safety', 'Labelling or instructions', 'Packaging or delivery', 'Use error', 'Software', 'Sterility or contamination', 'Appearance', 'Other'];
export const TREND = { days: 90, count: 3 }; // this many of the same kind in this time is a signal
export const RISK_HIGH = 10; // severity x probability at or above this has to be justified
export const CAPA_PHASES = [['draft', 'Open'], ['investigation', 'Root cause'], ['implementation', 'Actions'], ['effectiveness', 'Effectiveness']];
const OFF = ['void', 'superseded', 'obsolete', 'rejected'], DAY = 864e5;
const none = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
export const plusDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const born = (r) => r.data.received ?? r.created_at.slice(0, 10), yes = (v) => v === 'Yes';
export const lite = (r) => ({ id: r.id, type: r.type, number: r.number, rev: r.rev, title: r.title, status: r.status });

/* ---------- reporting to authorities ---------- */
export const EVENTS = [['threat', 'Serious public health threat, or urgent action needed'], ['death', 'Death'], ['serious', 'Serious deterioration in health'], ['recur', 'No harm, but it could cause it if it happens again']];
/** Longest time a manufacturer has, in calendar days from becoming aware; 'w' means work days. */
export const LIMITS = {
  'European Union': { threat: 2, death: 10, serious: 10, recur: 15, basis: 'Regulation (EU) 2017/745, Article 87. 15 days if the deterioration was anticipated.' },
  'United Kingdom': { threat: 2, death: 10, serious: 10, recur: 15, basis: 'Post-market surveillance rules in force from June 2025. 15 days if the deterioration was anticipated.' },
  'United States': { threat: '5w', death: 30, serious: 30, recur: 30, basis: '21 CFR Part 803.50 and 803.53' },
  Canada: { threat: 10, death: 10, serious: 10, recur: 30, basis: 'Medical Devices Regulations, sections 59 and 60' },
  Australia: { threat: 2, death: 10, serious: 10, recur: 30, basis: 'Therapeutic goods rules: 48 hours for a serious public health threat' },
};
function workDays(d, n) { let x = d; while (n > 0) { x = plusDays(x, 1); if (![0, 6].includes(new Date(x).getUTCDay())) n--; } return x; }
export const lastDay = (market, event, aware) => { const l = LIMITS[market]?.[event]; return !l || !aware ? undefined : typeof l === 'string' ? workDays(aware, parseInt(l)) : plusDays(aware, l); };
export const eventOf = (harm) => ({ Death: 'death', 'Serious injury': 'serious' }[harm] ?? 'recur');
/** What the three assessment questions add up to: 'report', 'no' or 'open'. */
export function reportAdvice(d) {
  if (d.q_device === 'No') return 'no';
  if (yes(d.q_device) && (yes(d.q_serious) || yes(d.q_recur))) return 'report';
  return yes(d.q_device) && d.q_serious === 'No' && d.q_recur === 'No' ? 'no' : 'open';
}

/* ---------- trends ---------- */
const kindOf = (r) => (r.type === 'nc' || r.type === 'complaint' ? r.data.category : undefined);
const cases = (c) => [...c.all('nc'), ...c.all('complaint')].filter((r) => r.status !== 'void' && kindOf(r));
const itemOf = (c, r) => r.data.item ?? (r.data.lot && c.get(r.data.lot)?.data.item);
const capasOf = (c, r) => { const ids = new Set(c.pointing(r.id, 'capa', 'sources').map((x) => x.id)); if (r.data.capa) ids.add(r.data.capa); return [...ids].filter((id) => c.get(id)?.status !== 'void'); };
/** Same kind of problem often enough in a short time to need a decision. */
export function signals(c, today) {
  const by = new Map(), from = plusDays(today, -TREND.days);
  for (const r of cases(c)) if (born(r) >= from) { const k = `${r.type}|${kindOf(r)}`; by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by].filter(([, l]) => l.length >= TREND.count).map(([k, l]) => { const [type, category] = k.split('|'), capas = [...new Set(l.flatMap((r) => capasOf(c, r)))].filter((id) => c.get(id).status !== 'closed'); return { type, category, ids: l.map((r) => r.id), capas }; }).sort((a, b) => a.capas.length - b.capas.length || b.ids.length - a.ids.length);
}
/** Earlier cases of the same kind, or on the same item, in the last year. */
export function similar(c, r, today) {
  const item = itemOf(c, r), from = plusDays(today, -365);
  return c.all(r.type).filter((x) => x.id !== r.id && x.status !== 'void' && born(x) >= from).map((x) => ({ id: x.id, kind: !!kindOf(r) && kindOf(x) === kindOf(r), item: !!item && itemOf(c, x) === item })).filter((x) => x.kind || x.item).sort((a, b) => (b.kind + b.item) - (a.kind + a.item) || b.id - a.id).slice(0, 200);
}
/** Cases of the CAPA's own kind that came in after its last action was finished. */
export function recurrence(c, capa) {
  const src = (capa.data.sources ?? []).map(c.get).filter((r) => r && kindOf(r)), done = (capa.data.actions ?? []).map((a) => a.done), since = done.length && done.every(Boolean) ? [...done].sort().at(-1) : null;
  const kinds = [...new Set(src.map((r) => `${r.type}|${kindOf(r)}`))], items = new Set(src.map((r) => itemOf(c, r)).filter(Boolean));
  const hits = !since ? [] : cases(c).filter((r) => kinds.includes(`${r.type}|${kindOf(r)}`) && born(r) > since && !src.some((s) => s.id === r.id) && (!items.size || !itemOf(c, r) || items.has(itemOf(c, r))));
  return { since, kinds: kinds.map((k) => k.split('|')[1]), ids: hits.map((r) => r.id) };
}

/* ---------- one record ---------- */
const EXIT = /^(void|cancel|return|reject|revise|obsolete|reopen)$/;
/** The forward steps of a record and everything that still stops each of them. */
export function nextSteps(c, t, r, guards) {
  const fields = Object.values(t.sections).flat();
  return t.flow.transitions.filter((x) => x.from.includes(r.status) && !EXIT.test(x.action)).map((x) => {
    const problems = fields.filter((f) => (f.req || x.needs.includes(f.key)) && none(r.data[f.key])).map((f) => `${f.label} is required`);
    if (!problems.length) guards[`${t.id}.${x.action}`]?.(c, r, (m) => problems.push(m));
    return { action: x.action, label: x.label, problems: [...new Set(problems)] };
  });
}
export const VIEWS = ['document', 'change_request', 'nc', 'complaint', 'capa', 'audit', 'audit_program', 'improvement', 'process_risk'];
/** Live state of one QMS record. c.today is the day to judge by. */
export function qmsView(c, t, r, guards) {
  const ids = (l) => l.map((x) => x.id), closed = t.flow.states[r.status].kind !== 'open', due = t.due && r.data[t.due];
  const v = { next: closed ? [] : nextSteps(c, t, r, guards), due, late: !closed && !!due && due < c.today && (!t.dueStates || t.dueStates.includes(r.status)), age: closed ? null : daysBetween(r.created_at.slice(0, 10), c.today), closed, extensions: ids(c.pointing(r.id, 'extension', 'record').filter((x) => x.status !== 'void')) };
  if (r.type === 'nc' || r.type === 'complaint') Object.assign(v, { similar: similar(c, r, c.today), capas: capasOf(c, r), signal: signals(c, c.today).find((s) => s.ids.includes(r.id)) ?? null });
  if (r.type === 'complaint') v.market = r.data.customer ? c.get(r.data.customer)?.data.market : undefined;
  if (r.type === 'capa') v.repeat = recurrence(c, r);
  if (r.type === 'document') Object.assign(v, { late: r.status === 'approved' && r.data.review_by < c.today, due: r.data.review_by, readers: c.pointing(r.id, 'training', 'document').filter((x) => x.status !== 'void').map((x) => ({ id: x.id, employee: x.data.employee, due: x.data.due, late: x.status === 'assigned' && x.data.due < c.today })), copies: ids(c.pointing(r.id, 'controlled_copy', 'document').filter((x) => x.status !== 'void')), reviews: ids(c.pointing(r.id, 'document_review', 'document').filter((x) => x.status !== 'void')) });
  if (r.type === 'audit') Object.assign(v, { capas: ids(c.pointing(r.id, 'capa', 'sources').filter((x) => x.status !== 'void')) });
  if (r.type === 'audit_program') Object.assign(v, { audits: ids(c.pointing(r.id, 'audit', 'programme').filter((x) => x.status !== 'void')), planned: [...new Set((r.data.rows ?? []).flatMap((x) => clauseList(x.clauses)))] });
  return v;
}
export const clauseList = (s) => String(s ?? '').split(/[\s,;]+/).filter(Boolean);

/** Everything that tells the story of a case: what it came from, what it led to. Two steps out from the record. */
const CASE = ['nc', 'complaint', 'capa', 'audit', 'vigilance', 'recall', 'change_request', 'design_change', 'extension', 'rework', 'inspection', 'lot', 'document', 'process_risk', 'risk', 'service_request', 'rma', 'calibration', 'feedback', 'app_ticket', 'security_incident'];
const HUB = ['lot', 'document', 'risk', 'audit'], REFS = ['source', 'sources', 'capa', 'complaint', 'nc', 'lot', 'lots', 'changed', 'affects', 'record'];
export function caseRecords(c, id) {
  const seen = new Set([id]); let edge = [id];
  for (let step = 0; step < 2; step++) {
    const found = [];
    for (const x of edge) { const r = c.get(x); if (step && HUB.includes(r.type)) continue; // a lot or document links to many unrelated cases
      for (const k of REFS) for (const to of [].concat(r.data[k] ?? [])) if (Number.isInteger(to) && CASE.includes(c.get(to)?.type)) found.push(to);
      for (const type of CASE) for (const p of c.pointing(x, type)) if (p.status !== 'void') found.push(p.id); }
    edge = [...new Set(found)].filter((x) => !seen.has(x)); edge.forEach((x) => seen.add(x));
  }
  return [...seen].sort((a, b) => (a === id ? -1 : b === id ? 1 : CASE.indexOf(c.get(a).type) - CASE.indexOf(c.get(b).type) || a - b));
}

/* ---------- department home ---------- */
/** clauses: { number: label }. levels: document levels. kind(r): open, done, bad or off. brief(r): the record as the reader may see it. */
export function qmsBoard(c, { today, clauses, levels, kind, brief = lite }) {
  const by = (type, ...s) => c.all(type).filter((r) => s.includes(r.status)).length, open = (type) => c.all(type).filter((r) => kind(r) === 'open'), phases = CAPA_PHASES.map(([k]) => k);
  const docs = c.all('document'), soon = plusDays(today, 60), start = `${today.slice(0, 7)}-01`, shift = (n) => { const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const audits = c.all('audit').filter((a) => a.status !== 'void'), held = (a) => ['reported', 'closed'].includes(a.status);
  const covered = new Set(audits.filter((a) => held(a) && a.data.done >= plusDays(today, -365)).flatMap((a) => a.data.clauses)), planned = new Set(audits.filter((a) => ['draft', 'active'].includes(a.status)).flatMap((a) => a.data.clauses));
  const near = ['capa', 'nc', 'complaint', 'change_request', 'improvement', 'audit'].flatMap((type) => open(type).map((r) => ({ r, due: type === 'audit' ? (r.status === 'reported' ? undefined : r.data.planned) : r.data.due }))).filter((x) => x.due && x.due <= plusDays(today, 14)).map(({ r, due }) => ({ ...brief(r), due, late: due < today })).sort((a, b) => a.due.localeCompare(b.due));
  const count = (l) => Object.entries(l.reduce((o, r) => { const k = kindOf(r); if (k) o[k] = (o[k] ?? 0) + 1; return o; }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value), live = (type) => c.all(type).filter((r) => r.status !== 'void');
  return {
    loop: [
      { label: 'Find', note: 'New reports to assess', n: by('nc', 'draft') + by('complaint', 'draft') + by('audit', 'active'), go: 't-complaint' }, { label: 'Decide', note: 'Awaiting disposition', n: by('nc', 'evaluation'), go: 't-nc' },
      { label: 'Investigate', note: 'Root cause open', n: by('capa', 'draft', 'investigation') + by('complaint', 'investigation'), go: 't-capa' }, { label: 'Fix', note: 'Actions running', n: by('capa', 'implementation') + by('nc', 'disposed'), go: 't-capa' },
      { label: 'Prove', note: 'Effectiveness checks', n: by('capa', 'effectiveness'), go: 't-capa' },
    ], near,
    documents: levels.map((level) => { const d = docs.filter((r) => r.data.level === level); return { level, effective: d.filter((r) => r.status === 'approved').length, drafts: d.filter((r) => ['draft', 'review'].includes(r.status)).length, due: d.filter((r) => r.status === 'approved' && r.data.review_by <= soon).length }; }),
    reviews: docs.filter((r) => r.status === 'approved' && r.data.review_by <= soon).map((r) => ({ ...brief(r), due: r.data.review_by, late: r.data.review_by < today })).sort((a, b) => a.due.localeCompare(b.due)),
    recall: c.all('controlled_copy').filter((r) => r.status === 'recall').map((r) => ({ ...brief(r), copies: r.data.copies, place: r.data.place })),
    changes: open('change_request').map((r) => ({ ...brief(r), due: r.data.due, kind: r.data.kind })),
    capas: open('capa').map((r) => ({ ...brief(r), phase: phases.indexOf(r.status), age: daysBetween(r.created_at.slice(0, 10), today), due: r.data.due, late: r.data.due < today, risk: r.data.risk })).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '')),
    months: Array.from({ length: 12 }, (_, i) => shift(i - 3)).map((m) => ({ month: m, audits: audits.filter((a) => a.data.planned.startsWith(m)).map((a) => ({ ...brief(a), done: held(a) })) })),
    programme: c.all('audit_program').filter((r) => ['draft', 'review', 'approved'].includes(r.status)).map(brief).at(-1) ?? null,
    clauses: Object.keys(clauses).map((k) => ({ clause: k, label: clauses[k], state: covered.has(k) ? 'audited' : planned.has(k) ? 'planned' : 'open' })),
    signals: signals(c, today).map((s) => ({ ...s, records: s.ids.map((id) => brief(c.get(id))), capas: s.capas.map((id) => brief(c.get(id))) })),
    ncs: count(live('nc')), complaints: count(live('complaint')),
    flow: Array.from({ length: 6 }, (_, i) => shift(i - 5)).map((m) => ({ month: m, nc: live('nc').filter((r) => born(r).startsWith(m)).length, complaint: live('complaint').filter((r) => born(r).startsWith(m)).length })),
    risks: c.all('process_risk').filter((r) => !OFF.includes(r.status)).map((r) => ({ ...brief(r), s: r.data.severity, p: r.data.probability, rs: r.data.r_severity, rp: r.data.r_probability })),
    ideas: open('improvement').map((r) => ({ ...brief(r), due: r.data.due })),
  };
}

/* ---------- audit programme ---------- */
/** One audit per department, spread over the year; most pressing first. depts: [{ key, name, clauses }]. */
export function suggestProgramme(c, year, depts, today) {
  const audits = c.all('audit').filter((a) => ['reported', 'closed'].includes(a.status) && a.data.department), capas = c.all('capa').filter((r) => !['closed', 'void'].includes(r.status)), risks = c.all('process_risk').filter((r) => !OFF.includes(r.status));
  const rows = depts.filter((d) => d.clauses.length).map((d) => {
    const last = audits.filter((a) => a.data.department === d.key).map((a) => a.data.done).filter(Boolean).sort().at(-1), high = risks.filter((r) => r.data.department === d.key && (r.data.r_score ?? r.data.score) >= RISK_HIGH).length, open = capas.filter((k) => (k.data.sources ?? []).some((s) => c.get(s)?.data.department === d.key)).length;
    const why = [last ? null : 'never audited here', high ? `${high} high process ${high === 1 ? 'risk' : 'risks'}` : null, open ? `${open} open CAPA from earlier findings` : null, last ? `last audited ${last}` : null].filter(Boolean).join(', ');
    return { d, why, weight: high * 3 + open * 2 + (last ? Math.min(2, daysBetween(last, today) / 365) : 2) };
  }).sort((a, b) => b.weight - a.weight);
  const first = `${year}-01-15` < today && String(year) === today.slice(0, 4) ? plusDays(today, 14) : `${year}-01-15`, room = Math.max(0, daysBetween(first, `${year}-12-10`));
  return rows.map(({ d, why }, i) => ({ department: d.key, clauses: d.clauses.join(', '), planned: plusDays(first, Math.round((room * i) / Math.max(1, rows.length - 1))), why: why.charAt(0).toUpperCase() + why.slice(1) }));
}

/* ---------- calculated fields ---------- */
const score = (d, k, a, b) => { if (a >= 1 && b >= 1) d[k] = a * b; else delete d[k]; };
export const qmsDerive = { process_risk(d) { score(d, 'score', d.severity, d.probability); score(d, 'r_score', d.r_severity, d.r_probability); } };

/* ---------- printable tables ---------- */
/** since(r): when it was approved. state(r): status label. dept(key): name. user(id): name. ref(id): the record as the reader may see it. */
export function qmsReport(kind, c, { today, state, dept, user, typeName, ref, clauses, since }, id) {
  const one = (x) => { const r = ref(x); return r ? `${r.number} ${r.title}` : ''; };
  if (kind === 'documents') { const l = c.all('document').filter((r) => r.status === 'approved').sort((a, b) => a.data.code.localeCompare(b.data.code, 'en', { numeric: true })); return { title: 'Master document list', note: `${l.length} effective documents on ${today}. Printed lists are out of date as soon as a document changes.`, rows: [['Code', 'Title', 'Level', 'Rev', 'Department', 'Clauses', 'Effective since', 'Review by', 'Copies'], ...l.map((r) => [r.data.code, r.title, r.data.level, r.rev, dept(r.data.department), (r.data.clauses ?? []).join(', '), since(r)?.slice(0, 10) ?? '', r.data.review_by, c.pointing(r.id, 'controlled_copy', 'document').filter((x) => x.status === 'issued').reduce((s, x) => s + x.data.copies, 0) || ''])] }; }
  if (kind === 'capas') { const l = c.all('capa').filter((r) => r.status !== 'void'); return { title: 'CAPA status', note: `${l.filter((r) => r.status !== 'closed').length} open, ${l.filter((r) => r.status !== 'closed' && r.data.due < today).length} overdue on ${today}.`, rows: [['CAPA', 'Problem', 'Arising from', 'Risk', 'Owner', 'Opened', 'Due', 'Status', 'Root cause', 'Repeats since'], ...l.map((r) => { const x = recurrence(c, r); return [r.number, r.title, (r.data.sources ?? []).map((s) => ref(s)?.number).join(', '), r.data.risk, user(r.data.owner), r.created_at.slice(0, 10), r.data.due, `${state(r)}${r.status !== 'closed' && r.data.due < today ? ', overdue' : ''}`, r.data.root_cause ?? '', x.since ? x.ids.length : '']; })] }; }
  if (kind === 'audits') { const l = c.all('audit').filter((a) => a.status !== 'void'); return { title: 'Audit cover by clause', note: `Every clause with its latest and next audit on ${today}.`, rows: [['Clause', 'Requirement', 'Last audited', 'Audit', 'Next planned', 'Audit', 'Major', 'Minor'], ...Object.entries(clauses).map(([k, label]) => { const on = l.filter((a) => a.data.clauses.includes(k)), was = on.filter((a) => a.data.done && ['reported', 'closed'].includes(a.status)).sort((a, b) => a.data.done.localeCompare(b.data.done)), next = on.filter((a) => ['draft', 'active'].includes(a.status)).sort((a, b) => a.data.planned.localeCompare(b.data.planned))[0], f = (g) => was.flatMap((a) => a.data.findings ?? []).filter((x) => x.grade === g && x.clause.trim() === k).length || ''; return [k, label, was.at(-1)?.data.done ?? 'Never', was.at(-1)?.number ?? '', next?.data.planned ?? '', next?.number ?? '', f('Major'), f('Minor')]; })] }; }
  if (kind === 'case') { const r = c.get(id); return { title: `Case file: ${r.title}`, number: r.number, note: `${r.number} with everything it came from and led to.`, rows: [['Kind', 'Number', 'Revision', 'Title', 'Status', 'Opened'], ...caseRecords(c, id).map((x) => { const q = ref(x); return [typeName(q.type), q.number, q.rev, q.title, state(q), c.get(x).created_at.slice(0, 10)]; })] }; }
}
