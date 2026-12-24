// QMS screens: the department home, the live tabs of its records, and its calculator.
import { S, api, badge, bars, btn, card, day, go, h, isoLocal, outputDialog, recLink } from '../../ui.js';
import { riskMatrix } from '../design/screen.js';
import { CAPA_PHASES, EVENTS, LIMITS, TREND, eventOf, lastDay, reportAdvice } from './logic.js';

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], can = (t, a) => S.M.me.can[t]?.includes(a);
export const canSeeBoard = () => ['nc', 'capa', 'audit', 'complaint', 'document', 'process_risk'].every((t) => can(t, 'V'));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, soft = (x) => h('p', { cls: 'soft' }, x), late = () => h('span', { cls: 'st bad' }, 'Overdue');
const list = (rows, more) => h('ul', { cls: 'list' }, rows.map((r) => h('li', {}, recLink(r, 't'), h('div', { cls: 'small soft' }, more(r)))));
const table = (heads, rows) => h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows)));
const bar = (...b) => (b.some(Boolean) ? h('div', { cls: 'row filters' }, b) : null);
const add = (type, label, data = {}, refs = {}) => (S.T[type]?.canCreate ? btn('plus', label, () => { S.draft = { type, data, refs }; go(`new-${type}`); }) : null);
const print = (id, title, type, whole) => (can(type, 'P') || can(type, 'X') ? btn('print', whole ? 'Case file' : 'Print or download', () => outputDialog({ kind: 'report', id, title, landscape: true, print: can(type, 'P'), download: can(type, 'X'), whole })) : null);
const mon = (m) => `${MONTH[m.slice(5) - 1]} ${m.slice(2, 4)}`;

/* ---------- department home ---------- */
export async function qmsHome() {
  const d = await api('/api/qms'), now = isoLocal(new Date()).slice(0, 7), over = d.capas.filter((c) => c.late).length, news = d.signals.filter((s) => !s.capas.length).length;
  const n = { audited: d.clauses.filter((c) => c.state === 'audited').length, planned: d.clauses.filter((c) => c.state === 'planned').length };
  return [
    { label: 'Overview', body: [h('ol', { cls: 'loop' }, d.loop.map((s) => h('li', {}, h('a', { href: `#${s.go}` }, h('span', { cls: 'soft' }, s.label), h('b', {}, s.n), h('span', { cls: 'small soft' }, s.note))))),
      card('Late or due within 14 days', d.near.length ? list(d.near, (r) => [`${S.T[r.type]?.name ?? ''}, due ${day(r.due)} `, r.late ? late() : null]) : soft('Nothing is due in the next 14 days.'))] },
    { label: 'Documents', count: d.reviews.length + d.recall.length, body: [
      card('Documents', bar(print('qms_documents', 'Master document list', 'document')), h('div', { cls: 'tiers' }, d.documents.map((x, i) => h('a', { href: '#t-document', style: `--t:${i < 4 ? 46 + i * 18 : 100}%`, 'data-tip': `${x.level}: ${x.effective} effective, ${x.drafts} in preparation, ${x.due} to review within 60 days` }, h('strong', {}, x.level), h('span', {}, `${x.effective} effective`), x.drafts ? h('span', {}, `${x.drafts} in preparation`) : null, x.due ? h('span', { cls: 'st open' }, `${x.due} to review`) : null)))),
      card('To review within 60 days', bar(add('document_review', 'Review a document')), d.reviews.length ? list(d.reviews, (r) => [`Review by ${day(r.due)} `, r.late ? late() : null]) : soft('No document is due for review.')),
      card('Old copies to call back', d.recall.length ? list(d.recall, (r) => `${plural(r.copies, 'copy', 'copies')} at ${r.place}`) : soft('No outdated copies on the floor.')),
      card('Changes in progress', bar(add('change_request', 'Change')), d.changes.length ? list(d.changes, (r) => [badge('change_request', r.status), ` ${r.kind}, by ${day(r.due)}`]) : soft('None.'))] },
    { label: 'Open CAPAs', count: d.capas.length, body: card('Open CAPAs', bar(add('capa', 'CAPA'), print('qms_capas', 'CAPA status', 'capa')), d.capas.length ? [h('p', { cls: 'small soft' }, over ? `${over} past the due date.` : 'All within their due date.'), h('ul', { cls: 'list' }, d.capas.map((c) => h('li', {}, recLink(c, 't'), track(c.phase), h('div', { cls: 'small soft' }, `Risk ${c.risk?.toLowerCase()}, open ${plural(c.age, 'day')}, due ${day(c.due)} `, c.late ? late() : null))))] : soft('None open.')) },
    { label: 'Audits', body: [card('Audit programme', bar(d.programme ? recLink(d.programme) : add('audit_program', 'Audit programme', { year: +now.slice(0, 4) + (now.slice(5) > '10') }), add('audit', 'Single audit')), h('div', { cls: 'months' }, d.months.map((m) => h('div', { cls: m.month === now ? 'now' : '' }, h('span', { cls: 'small' }, mon(m.month)), m.audits.map((a) => h('a', { href: `#r-${a.id}`, cls: a.done ? 'done' : '', 'data-tip': `${a.number}: ${a.title}, ${a.done ? 'reported' : 'planned'}` }, `${a.done ? '✓ ' : ''}${a.title}`)))))),
      card('Clauses audited in the last 12 months', bar(print('qms_audits', 'Audit cover by clause', 'audit')), h('p', { cls: 'small soft' }, `${n.audited} audited, ${n.planned} planned, ${d.clauses.length - n.audited - n.planned} without an audit yet.`), h('div', { cls: 'heat' }, d.clauses.map((c) => h('span', { tabindex: 0, cls: c.state, 'data-tip': `${c.clause} ${c.label}: ${c.state === 'open' ? 'no audit yet' : c.state}` }, c.state === 'audited' ? '✓ ' : c.state === 'planned' ? '◷ ' : '', c.clause))))] },
    { label: 'Trends', count: news, body: [
      card('Signals', h('p', { cls: 'small soft' }, `${TREND.count} or more of the same kind within ${TREND.days} days.`), d.signals.length ? h('ul', { cls: 'list' }, d.signals.map((s) => h('li', {}, h('strong', {}, `${s.category}: ${s.ids.length} ${s.type === 'nc' ? 'nonconformities' : 'complaints'}`), ' ', s.capas.length ? h('span', { cls: 'small' }, 'Handled in ', s.capas.map((c, i) => [i ? ', ' : '', recLink(c)])) : h('span', { cls: 'st bad' }, 'No CAPA yet'), h('div', { cls: 'small' }, s.records.map((r, i) => [i ? ', ' : '', h('a', { href: `#r-${r.id}`, 'data-tip': r.title }, r.number)])), s.capas.length ? null : add('capa', 'Open a CAPA', { title: `Repeated ${s.type === 'nc' ? 'nonconformities' : 'complaints'}: ${s.category.toLowerCase()}`, kind: 'Corrective', sources: s.ids, statement: `${s.ids.length} ${s.type === 'nc' ? 'nonconformities' : 'complaints'} of the kind "${s.category}" within ${TREND.days} days: ${s.records.map((r) => r.number).join(', ')}.` }, Object.fromEntries(s.records.map((r) => [r.id, r])))))) : soft('No signal now.')),
      card('New cases each month', table(['Month', 'Nonconformities', 'Complaints'], d.flow.map((m) => h('tr', {}, h('td', {}, mon(m.month)), h('td', { cls: 'num' }, m.nc), h('td', { cls: 'num' }, m.complaint))))),
      card('Nonconformities by category', d.ncs.length ? bars(d.ncs, 'Nonconformities', true) : soft('None recorded.')), card('Complaints by problem code', d.complaints.length ? bars(d.complaints, 'Complaints', true) : soft('No complaint has a problem code yet.'))] },
    { label: 'Process risks', body: [card('Risks of the quality system', bar(add('process_risk', 'Process risk')), d.risks.length ? riskMatrix(d.risks) : soft('No process risks recorded yet.')), card('Improvement ideas', bar(add('improvement', 'Idea')), d.ideas.length ? list(d.ideas, (r) => [badge('improvement', r.status), r.due ? ` by ${day(r.due)}` : '']) : soft('No open ideas.'))] },
  ];
}
const track = (at) => h('div', { cls: 'track', role: 'img', 'aria-label': `Stage: ${CAPA_PHASES[at]?.[1] ?? 'closed'}` }, CAPA_PHASES.map(([, p], i) => h('span', { cls: i < at || at < 0 ? 'was' : i === at ? 'now' : '' }, p)));

/* ---------- one record ---------- */
const CASES = ['nc', 'complaint', 'capa', 'audit'];
/** The tabs of a QMS record. fields: one tab for each of its sections. */
export function qmsTabs(v, fields) {
  const q = v.qms, r = v.record, L = (id) => (v.refs[id] ? recLink(v.refs[id]) : `#${id}`), state = (id) => badge(v.refs[id].type, v.refs[id].status), rows = (ids) => h('ul', { cls: 'list' }, ids.map((id) => h('li', {}, recLink(v.refs[id], 't'), state(id)))), self = { [r.id]: r };
  const forward = q.next.map((s) => (s.problems.length ? h('div', { cls: 'note' }, h('strong', {}, `Before "${s.label}" can be done`), h('ul', {}, s.problems.map((p) => h('li', {}, p)))) : h('div', { cls: 'note good' }, h('strong', {}, `Ready for "${s.label}".`))));
  const status = { label: 'Status', body: h('section', { cls: 'cardbox' }, bar(CASES.includes(r.type) ? print(`case_${r.id}`, `Case file ${r.number}`, r.type, true) : null, !q.closed && S.T[r.type].due === 'due' ? add('extension', 'Ask for more time', { record: r.id }, self) : null), r.type === 'capa' ? track(CAPA_PHASES.findIndex(([k]) => k === r.status)) : null,
    h('p', { cls: 'soft' }, q.closed ? [`${S.T[r.type].flow.states[r.status].label}. No step is open.`, r.type === 'document' && r.status === 'approved' ? [` Next review by ${day(q.due)}. `, q.late ? late() : null] : null] : [`Open for ${plural(q.age, 'day')}`, q.due ? `, due ${day(q.due)} ` : ' ', q.late ? late() : null]), forward,
    q.signal ? h('div', { cls: 'note' }, h('strong', {}, `Part of a trend: ${q.signal.ids.length} times "${q.signal.category}" within ${TREND.days} days`), h('p', {}, q.signal.capas.length ? ['Handled in ', q.signal.capas.map((x, i) => [i ? ', ' : '', L(x)])] : 'No open CAPA covers it yet.')) : null,
    q.capas?.length ? [h('h3', {}, 'CAPA'), rows(q.capas)] : null, q.extensions.length ? [h('h3', {}, 'More time asked'), rows(q.extensions)] : null) };
  const more = {
    nc: () => [alike()], complaint: () => [{ label: 'Reportability', body: reporting(r, q) }, alike()],
    capa: () => [{ label: 'Cause diagram', body: card('Cause and effect', (r.data.causes ?? []).length ? h('div', { cls: 'fish' }, ['Man', 'Machine', 'Method', 'Material', 'Measurement', 'Environment'].map((m) => h('div', {}, h('strong', {}, m), r.data.causes.filter((c) => c.m === m).map((c) => h('p', { cls: 'small' }, h('span', { cls: `st ${{ 'Root cause': 'bad', Contributing: 'open' }[c.verdict] ?? ''}` }, c.verdict), ` ${c.cause}`))))) : soft('Add possible causes in the investigation to see them by branch.'), r.data.root_cause ? h('div', { cls: 'note' }, h('strong', {}, 'Root cause: '), r.data.root_cause) : null) },
      { label: 'Repeats', body: card('Did it happen again?', !q.repeat.kinds.length ? soft('Link a nonconformity or complaint as the source, and new cases of the same kind are counted here.') : !q.repeat.since ? soft(`Counting starts when every action has a done date. Watching: ${q.repeat.kinds.join(', ')}.`) : [q.repeat.ids.length ? h('div', { cls: 'note' }, `${plural(q.repeat.ids.length, 'new case')} of the same kind since the last action on ${day(q.repeat.since)}.`) : h('div', { cls: 'note good' }, `No new case of the same kind since the last action on ${day(q.repeat.since)}.`), rows(q.repeat.ids)]) }],
    audit: () => [],
    document: () => [{ label: 'Read and understood', count: q.readers.length, body: card('Read and understood', q.readers.length ? [h('p', { cls: 'soft' }, `${q.readers.filter((x) => v.refs[x.id].status === 'completed').length} of ${q.readers.length} people are trained on this revision.`), table(['Person', 'Training', 'Due', 'Status'], q.readers.map((x) => h('tr', {}, h('td', { cls: 't' }, L(x.employee)), h('td', {}, L(x.id)), h('td', { cls: 'nw' }, day(x.due)), h('td', {}, x.late ? late() : state(x.id)))))] : soft(r.status === 'approved' ? 'No department was chosen for training on this revision.' : 'Training is assigned when the document becomes effective.')) },
      { label: 'Copies and reviews', count: q.copies.length + q.reviews.length, body: [card('Controlled copies', bar(r.status === 'approved' ? add('controlled_copy', 'Issue a copy', { document: r.id }, self) : null), q.copies.length ? rows(q.copies) : soft('No printed copies issued.')), card('Periodic reviews', bar(r.status === 'approved' ? add('document_review', 'Review now', { document: r.id }, self) : null), q.reviews.length ? rows(q.reviews) : soft('Not reviewed yet.'))] }],
    audit_program: () => [{ label: 'Audits', count: q.audits.length, body: card('Audits of this programme', q.audits.length ? rows(q.audits) : soft('The audits are opened when the programme is approved.')) }, { label: 'Clause cover', body: cover(q.planned) }],
  }[r.type]?.() ?? [];
  function alike() { return { label: 'Similar cases', count: q.similar.length, body: card('Similar cases in the last 12 months', q.similar.length ? table(['Record', 'Alike in', 'Status'], q.similar.map((x) => h('tr', {}, h('td', { cls: 't' }, L(x.id)), h('td', {}, [x.kind && 'Kind', x.item && 'Item'].filter(Boolean).join(' and ')), h('td', {}, state(x.id))))) : soft('No other case of this kind or on this item.')) }; }
  // People open a document to read it; a case, to see where it stands.
  return r.type === 'document' ? [...fields, status, ...more] : [status, ...fields, ...more];
}
function cover(planned) {
  const box = h('div', { cls: 'heat' }), note = h('p', { cls: 'small soft' });
  api('/api/clauses').then((d) => { note.textContent = `${d.filter((c) => planned.includes(c.clause)).length} of ${d.length} clauses are in this programme.`; box.replaceChildren(...d.map((c) => h('span', { tabindex: 0, cls: planned.includes(c.clause) ? 'planned' : '', 'data-tip': `${c.clause} ${c.label}: ${planned.includes(c.clause) ? 'in the programme' : 'not in the programme'}` }, planned.includes(c.clause) ? '◷ ' : '', c.clause))); });
  return card('Clauses in this programme', note, box);
}

/* ---------- reporting time limits ---------- */
const limitRows = (aware, event, market) => table(['Market', 'Time limit', 'Last day', 'Basis'], Object.entries(LIMITS).map(([m, l]) => { const last = lastDay(m, event, aware), over = last && last < isoLocal(new Date()).slice(0, 10); return h('tr', { cls: m === market ? 'mine' : '' }, h('td', {}, m === market ? h('strong', {}, `${m} (this customer)`) : m), h('td', { cls: 'nw' }, typeof l[event] === 'string' ? `${parseInt(l[event])} work days` : `${l[event]} days`), h('td', { cls: 'nw' }, day(last), ' ', over && m === market ? h('span', { cls: 'st bad' }, 'Passed') : null), h('td', { cls: 'small soft' }, l.basis)); }));
const caution = () => h('p', { cls: 'small soft' }, 'These are the longest times for a manufacturer, counted from the day you became aware. Many rules say "immediately". Confirm against the regulation in force. Other markets have to be looked up.');
function reporting(r, q) {
  const a = reportAdvice(r.data), sent = r.data.reportable;
  return [card('Does it have to be reported?', h('div', { cls: `note ${a === 'no' ? 'good' : ''}` }, h('strong', {}, { report: 'The answers point to a report to the authority.', no: 'The answers do not point to a report.', open: 'Answer the three questions in the assessment to get a suggestion.' }[a])), h('p', {}, sent ? `Decision recorded: ${sent === 'Yes' ? 'reportable' : 'not reportable'}.` : 'No decision recorded yet. The signature on the assessment makes the decision, not this suggestion.')),
    card('Time limits', limitRows(r.data.received, eventOf(r.data.harm), q.market), caution(), q.market && !LIMITS[q.market] ? h('div', { cls: 'note' }, `${q.market}: no time limit is built in. Look it up and enter it on the vigilance report.`) : null)];
}
export function qmsTools() {
  const today = isoLocal(new Date()).slice(0, 10), on = h('input', { id: 'rl-d', type: 'date', value: today, oninput: () => draw() }), ev = h('select', { id: 'rl-e', oninput: () => draw() }, EVENTS.map(([k, l]) => h('option', { value: k }, l))), out = h('div', { role: 'status', style: 'margin-top:12px' }); ev.value = 'serious';
  const draw = () => out.replaceChildren(on.value ? limitRows(on.value, ev.value) : soft('Enter the date you became aware.')); draw();
  return [{ label: 'Reporting limits', body: card('Time limits for reporting an incident', h('div', { cls: 'form' }, h('div', {}, h('label', { for: 'rl-d' }, 'Day you became aware'), on), h('div', {}, h('label', { for: 'rl-e' }, 'What happened'), ev)), out, caution()) }];
}
