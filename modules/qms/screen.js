// QMS screens: the department home, the live tabs of its records, and its calculator.
import { S, api, badge, bars, btn, card, day, go, h, isoLocal, outputDialog, recLink, tabset } from '../../ui.js';
import { riskMatrix } from '../design/screen.js';
import { ASKS, BRANCHES, NEED, PATHS, actionScore, is8D, luck, needed, pareto, progress } from './capa.js';
import { CAPA_PHASES, EVENTS, LIMITS, TREND, eventOf, lastDay, reportAdvice } from './logic.js';

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], can = (t, a) => S.M.me.can[t]?.includes(a);
export const canSeeBoard = () => ['nc', 'capa', 'audit', 'complaint', 'document', 'process_risk'].every((t) => can(t, 'V'));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, soft = (x) => h('p', { cls: 'soft' }, x), late = () => h('span', { cls: 'st bad' }, 'Overdue');
const list = (rows, more) => h('ul', { cls: 'list' }, rows.map((r) => h('li', {}, recLink(r, 't'), h('div', { cls: 'small soft' }, more(r)))));
const table = (heads, rows) => h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x, i) => h('th', { cls: rows[0]?.children[i]?.classList.contains('num') ? 'num' : '' }, x)))), h('tbody', {}, rows)));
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
    { label: 'Open CAPAs', count: d.capas.length, body: card('Open CAPAs', bar(add('capa', '8D CAPA', { method: '8D' }), print('qms_capas', 'CAPA status', 'capa')), d.capas.length ? [h('p', { cls: 'small soft' }, over ? `${over} past the due date.` : 'All within their due date.'), h('ul', { cls: 'list' }, d.capas.map((c) => h('li', {}, recLink(c, 't'), track(c.phase), h('div', { cls: 'small soft' }, `Risk ${c.risk?.toLowerCase()}, open ${plural(c.age, 'day')}, due ${day(c.due)} `, c.late ? late() : null))))] : soft('None open.')) },
    { label: 'Audits', body: [card('Audit programme', bar(d.programme ? recLink(d.programme) : add('audit_program', 'Audit programme', { year: +now.slice(0, 4) + (now.slice(5) > '10') }), add('audit', 'Single audit')), h('div', { cls: 'months' }, d.months.map((m) => h('div', { cls: m.month === now ? 'now' : '' }, h('span', { cls: 'small' }, mon(m.month)), m.audits.map((a) => h('a', { href: `#r-${a.id}`, cls: a.done ? 'done' : '', 'data-tip': `${a.number}: ${a.title}, ${a.done ? 'reported' : 'planned'}` }, `${a.done ? '✓ ' : ''}${a.title}`)))))),
      card('Clauses audited in the last 12 months', bar(print('qms_audits', 'Audit cover by clause', 'audit')), h('p', { cls: 'small soft' }, `${n.audited} audited, ${n.planned} planned, ${d.clauses.length - n.audited - n.planned} without an audit yet.`), h('div', { cls: 'heat' }, d.clauses.map((c) => h('span', { tabindex: 0, cls: c.state, 'data-tip': `${c.clause} ${c.label}: ${c.state === 'open' ? 'no audit yet' : c.state}` }, c.state === 'audited' ? '✓ ' : c.state === 'planned' ? '◷ ' : '', c.clause))))] },
    { label: 'Trends', count: news, body: [
      card('Signals', h('p', { cls: 'small soft' }, `${TREND.count} or more of the same kind within ${TREND.days} days.`), d.signals.length ? h('ul', { cls: 'list' }, d.signals.map((s) => h('li', {}, h('strong', {}, `${s.category}: ${s.ids.length} ${s.type === 'nc' ? 'nonconformities' : 'complaints'}`), ' ', s.capas.length ? h('span', { cls: 'small' }, 'Handled in ', s.capas.map((c, i) => [i ? ', ' : '', recLink(c)])) : h('span', { cls: 'st bad' }, 'No CAPA yet'), h('div', { cls: 'small' }, s.records.map((r, i) => [i ? ', ' : '', h('a', { href: `#r-${r.id}`, 'data-tip': r.title }, r.number)])), s.capas.length ? null : add('capa', 'Open a CAPA', { method: '8D', title: `Repeated ${s.type === 'nc' ? 'nonconformities' : 'complaints'}: ${s.category.toLowerCase()}`, kind: 'Corrective', sources: s.ids, statement: `${s.ids.length} ${s.type === 'nc' ? 'nonconformities' : 'complaints'} of the kind "${s.category}" within ${TREND.days} days: ${s.records.map((r) => r.number).join(', ')}.` }, Object.fromEntries(s.records.map((r) => [r.id, r])))))) : soft('No signal now.')),
      card('New cases each month', table(['Month', 'Nonconformities', 'Complaints'], d.flow.map((m) => h('tr', {}, h('td', {}, mon(m.month)), h('td', { cls: 'num' }, m.nc), h('td', { cls: 'num' }, m.complaint))))),
      card('Nonconformities by category', d.ncs.length ? bars(d.ncs, 'Nonconformities', true) : soft('None recorded.')), card('Complaints by problem code', d.complaints.length ? bars(d.complaints, 'Complaints', true) : soft('No complaint has a problem code yet.'))] },
    { label: 'Process risks', body: [card('Risks of the quality system', bar(add('process_risk', 'Process risk')), d.risks.length ? riskMatrix(d.risks) : soft('No process risks recorded yet.')), card('Improvement ideas', bar(add('improvement', 'Idea')), d.ideas.length ? list(d.ideas, (r) => [badge('improvement', r.status), r.due ? ` by ${day(r.due)}` : '']) : soft('No open ideas.'))] },
    capaTools(),
  ];
}
const track = (at) => h('div', { cls: 'track', role: 'img', 'aria-label': `Stage: ${CAPA_PHASES[at]?.[1] ?? 'closed'}` }, CAPA_PHASES.map(([, p], i) => h('span', { cls: i < at || at < 0 ? 'was' : i === at ? 'now' : '' }, p)));

/* ---------- one record ---------- */
const CASES = ['nc', 'complaint', 'capa', 'audit'];
/** The tabs of a QMS record. fields: one tab for each of its sections. */
export function qmsTabs(v, fields) {
  const q = v.qms, r = v.record, L = (id) => (v.refs[id] ? recLink(v.refs[id]) : `#${id}`), state = (id) => badge(v.refs[id].type, v.refs[id].status), rows = (ids) => h('ul', { cls: 'list' }, ids.map((id) => h('li', {}, recLink(v.refs[id], 't'), state(id)))), self = { [r.id]: r };
  const forward = q.next.map((s) => (s.problems.length ? h('div', { cls: 'note' }, h('strong', {}, `Before "${s.label}" can be done`), h('ul', {}, s.problems.map((p) => h('li', {}, p)))) : h('div', { cls: 'note good' }, h('strong', {}, `Ready for "${s.label}".`))));
  const status = { label: 'Status', body: h('section', { cls: 'cardbox' }, bar(CASES.includes(r.type) ? print(`case_${r.id}`, `Case file ${r.number}`, r.type, true) : null, !q.closed && S.T[r.type].due === 'due' ? add('extension', 'Ask for more time', { record: r.id }, self) : null), r.type === 'capa' ? (is8D(r.data) ? steps8(r.data) : track(CAPA_PHASES.findIndex(([k]) => k === r.status))) : null,
    h('p', { cls: 'soft' }, q.closed ? [`${S.T[r.type].flow.states[r.status].label}. No step is open.`, r.type === 'document' && r.status === 'approved' ? [` Next review by ${day(q.due)}. `, q.late ? late() : null] : null] : [`Open for ${plural(q.age, 'day')}`, q.due ? `, due ${day(q.due)} ` : ' ', q.late ? late() : null]), forward,
    q.signal ? h('div', { cls: 'note' }, h('strong', {}, `Part of a trend: ${q.signal.ids.length} times "${q.signal.category}" within ${TREND.days} days`), h('p', {}, q.signal.capas.length ? ['Handled in ', q.signal.capas.map((x, i) => [i ? ', ' : '', L(x)])] : 'No open CAPA covers it yet.')) : null,
    q.capas?.length ? [h('h3', {}, 'CAPA'), rows(q.capas)] : null, q.extensions.length ? [h('h3', {}, 'More time asked'), rows(q.extensions)] : null) };
  const more = {
    nc: () => [alike()], complaint: () => [{ label: 'Reportability', body: reporting(r, q) }, alike()],
    capa: () => [{ label: 'Diagrams', body: [card('Cause and effect', (r.data.causes ?? []).length ? fishbone(r.title, r.data.causes) : soft('Add possible causes in the investigation to see the diagram.')), card('5-Why', (r.data.whys ?? []).length ? whyChain(r.data.whys) : soft('Add the questions in the investigation to see the chain.')), r.data.options?.length ? card('Possible actions by value', bars(r.data.options.filter((o) => o.score).map((o) => ({ label: `${o.chosen === 'Yes' ? '✓ ' : ''}${o.action}`, value: o.score })).sort((x, y) => y.value - x.value), 'Value of each action')) : null, r.data.luck !== undefined ? card('Before and after', proof(r.data)) : null] },
      { label: 'Repeats', body: card('Did it happen again?', !q.repeat.kinds.length ? soft('Link a nonconformity or complaint as the source, and new cases of the same kind are counted here.') : !q.repeat.since ? soft(`Counting starts when every action has a done date. Watching: ${q.repeat.kinds.join(', ')}.`) : [q.repeat.ids.length ? h('div', { cls: 'note' }, `${plural(q.repeat.ids.length, 'new case')} of the same kind since the last action on ${day(q.repeat.since)}.`) : h('div', { cls: 'note good' }, `No new case of the same kind since the last action on ${day(q.repeat.since)}.`), rows(q.repeat.ids)]) }],
    audit: () => [],
    document: () => [{ label: 'Read and understood', count: q.readers.length, body: card('Read and understood', q.readers.length ? [h('p', { cls: 'soft' }, `${q.readers.filter((x) => v.refs[x.id].status === 'completed').length} of ${q.readers.length} people are trained on this revision.`), table(['Person', 'Training', 'Due', 'Status'], q.readers.map((x) => h('tr', {}, h('td', { cls: 't' }, L(x.employee)), h('td', {}, L(x.id)), h('td', { cls: 'nw' }, day(x.due)), h('td', {}, x.late ? late() : state(x.id)))))] : soft(r.status === 'approved' ? 'No department was chosen for training on this revision.' : 'Training is assigned when the document becomes effective.')) },
      { label: 'Copies and reviews', count: q.copies.length + q.reviews.length, body: [card('Controlled copies', bar(r.status === 'approved' ? add('controlled_copy', 'Issue a copy', { document: r.id }, self) : null), q.copies.length ? rows(q.copies) : soft('No printed copies issued.')), card('Periodic reviews', bar(r.status === 'approved' ? add('document_review', 'Review now', { document: r.id }, self) : null), q.reviews.length ? rows(q.reviews) : soft('Not reviewed yet.'))] }],
    audit_program: () => [{ label: 'Audits', count: q.audits.length, body: card('Audits of this programme', q.audits.length ? rows(q.audits) : soft('The audits are opened when the programme is approved.')) }, { label: 'Clause cover', body: cover(q.planned) }],
  }[r.type]?.() ?? [];
  function alike() { return { label: 'Similar cases', count: q.similar.length, body: card('Similar cases in the last 12 months', q.similar.length ? table(['Record', 'Alike in', 'Status'], q.similar.map((x) => h('tr', {}, h('td', { cls: 't' }, L(x.id)), h('td', {}, [x.kind && 'Kind', x.item && 'Item'].filter(Boolean).join(' and ')), h('td', {}, state(x.id))))) : soft('No other case of this kind or on this item.')) }; }
  // People open a document to read it; a case, to see where it stands.
  if (r.type === 'capa' && is8D(r.data)) return [status, { label: '8D form', body: fields.map((x) => x.body) }, ...more];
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

/* ---------- 8D and CAPA tools ---------- */
const steps8 = (d) => h('div', { cls: 'eight', role: 'list', 'aria-label': 'Progress of the 8D' }, progress(d).map((x) => h('div', { role: 'listitem', cls: x.missing.length ? '' : 'ok' }, h('strong', {}, `${x.missing.length ? '' : '✓ '}${x.d}`), h('span', {}, x.label))));
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, a, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); e.append(...kids); return e; };
const cut = (x, n) => (x.length > n ? `${x.slice(0, n - 1)}…` : x);
const wrap = (x, n, max) => { const out = ['']; for (const w of x.split(/\s+/)) if (`${out.at(-1)} ${w}`.trim().length <= n) out[out.length - 1] = `${out.at(-1)} ${w}`.trim(); else out.push(cut(w, n)); const l = out.filter(Boolean); return l.length > max ? [...l.slice(0, max - 1), cut(`${l[max - 1]} …`, n)] : l; };
/** Fishbone (Ishikawa) diagram: six branches, the problem at the head. */
export function fishbone(effect, causes) {
  const g = s('svg', { viewBox: '0 0 980 420', class: 'bone', role: 'img', 'aria-label': `Cause and effect: ${effect}. ${causes.map((c) => `${c.m}: ${c.cause}${c.verdict ? ` (${c.verdict})` : ''}`).join('. ')}` }), line = (x1, y1, x2, y2, cls) => s('line', { x1, y1, x2, y2, class: cls });
  g.append(line(20, 210, 790, 210, 'spine'), s('path', { d: 'M790 200 L808 210 L790 220 Z', class: 'tip' }), s('rect', { x: 808, y: 150, width: 162, height: 120, rx: 8, class: 'head' }));
  wrap(effect || 'The problem', 19, 5).forEach((t, i, l) => g.append(s('text', { x: 889, y: 214 + (i - (l.length - 1) / 2) * 19, 'text-anchor': 'middle', class: 'headt' }, t)));
  BRANCHES.forEach((m, i) => {
    const up = i < 3, foot = 270 + (i % 3) * 250, top = foot - 90, y0 = up ? 44 : 376, mine = causes.filter((c) => c.m === m), at = (k) => (up ? 72 + k * 33 : 348 - k * 33);
    g.append(line(top, y0, foot, 210, 'rib'), s('text', { x: top, y: up ? 32 : 398, 'text-anchor': 'middle', class: 'branch' }, m));
    mine.slice(0, 4).forEach((c, k) => { const y = at(k), x = top + ((y - y0) / (210 - y0)) * 90, last = k === 3 && mine.length > 4; const full = `${c.verdict === 'Root cause' ? '● ' : ''}${c.cause}`, l = last ? [`and ${mine.length - 3} more`] : wrap(full, 22, 2); g.append(line(x - 14, y, x, y, 'twig'), s('text', { 'text-anchor': 'end', class: c.verdict === 'Root cause' ? 'root' : c.verdict === 'Ruled out' ? 'ruled' : '', 'data-tip': last ? mine.slice(3).map((z) => z.cause).join(', ') : `${c.cause}${c.verdict ? `: ${c.verdict.toLowerCase()}` : ''}` }, ...l.map((t, n) => s('tspan', { x: x - 18, y: y + 5 + (n - (l.length - 1) / 2) * 15 }, t)))); });
  });
  return h('div', {}, h('div', { cls: 'scroll' }, g), h('p', { cls: 'small soft' }, '● and bold: root cause. Crossed out: ruled out. Point at a cause to read it in full.'));
}
const whyChain = (whys) => h('div', { cls: 'chains' }, [...new Set(whys.map((w) => w.path ?? ''))].map((p) => h('div', {}, p ? h('h3', {}, p) : null, h('ol', { cls: 'chain' }, whys.filter((w) => (w.path ?? '') === p && (w.why || w.because)).map((w) => h('li', {}, h('span', { cls: 'soft small' }, w.why), h('strong', {}, w.because), w.evidence ? h('span', { cls: 'small' }, `Evidence: ${w.evidence}`) : null))))));
const pct = (x) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)} %`;
function proof(d) {
  const p = luck(d.before_bad, d.before_n, d.after_bad, d.after_n); if (p === null) return soft('Enter whole numbers. Faulty units cannot be more than the units checked.');
  const a = d.before_bad / d.before_n, b = d.after_bad / d.after_n, good = b < a && p <= 0.05;
  return h('div', {}, table(['', 'Faulty', 'Checked', 'Share'], [['Before', d.before_bad, d.before_n, a], ['After', d.after_bad, d.after_n, b]].map(([l, x, n, r]) => h('tr', {}, h('td', {}, l), h('td', { cls: 'num' }, x), h('td', { cls: 'num' }, n), h('td', { cls: 'num' }, pct(r))))),
    h('div', { cls: `note ${good ? 'good' : ''}`, style: 'margin-top:12px' }, h('strong', {}, b >= a ? 'No improvement: the share of faulty units did not go down.' : good ? 'The improvement is real.' : 'Better, but not proven yet.'), h('p', {}, b >= a ? 'Go back to the root cause.' : `If nothing had changed, a result this good would still happen by luck ${p < 0.001 ? 'in fewer than 1 of 1,000 cases' : `${(p * 100).toFixed(1)} % of the time`}. ${good ? 'That is below the usual limit of 5 %.' : 'The usual limit is 5 %: check more units.'}`)), h('p', { cls: 'small soft' }, "Fisher's exact test, one-sided."));
}
// What is typed in the tools stays until the page is reloaded, and can start an 8D.
const W = { effect: '', whys: [{ path: PATHS[0] }], causes: [{}], isnot: ASKS.map((ask) => ({ ask })), options: [{}, {}], need: {}, before_bad: 8, before_n: 200, after_bad: 1, after_n: 250, pareto: 'Scratches 14\nWrong label 9\nLoose screw 3\nDust 2\nOther 1' };
/** A small table to type in. cols: [key, label, options or 'n'] */
function grid(rows, cols, changed) {
  const box = h('div'), draw = () => box.replaceChildren(h('div', { cls: 'scroll' }, h('table', { cls: 'rows' }, h('thead', {}, h('tr', {}, cols.map(([, l]) => h('th', {}, l)), h('th'))), h('tbody', {}, rows.map((r, i) => h('tr', {}, cols.map(([k, l, o]) => h('td', { cls: o === 'n' ? 'n' : Array.isArray(o) ? '' : 'w' }, Array.isArray(o) ? h('select', { 'aria-label': `${l}, row ${i + 1}`, onchange: (e) => { r[k] = e.target.value; changed(); } }, h('option', { value: '' }, ''), o.map((x) => h('option', { value: x, selected: r[k] === x }, x))) : h('input', { 'aria-label': `${l}, row ${i + 1}`, value: r[k] ?? '', ...(o === 'n' && { type: 'number', min: 1, max: 5 }), oninput: (e) => { r[k] = o === 'n' ? (e.target.value === '' ? undefined : +e.target.value) : e.target.value; changed(); } }))), h('td', {}, h('button', { type: 'button', cls: 'link', 'aria-label': `Remove row ${i + 1}`, onclick: () => { rows.splice(i, 1); draw(); changed(); } }, 'Remove'))))))), h('button', { type: 'button', onclick: () => { rows.push(cols[0][0] === 'path' ? { path: rows.at(-1)?.path ?? PATHS[0] } : {}); draw(); changed(); } }, 'Add row'));
  draw(); return box;
}
/** One tab with every CAPA tool; its side menu lists them. */
export function capaTools() {
  const full = (rows, ...keys) => rows.filter((r) => keys.every((k) => r[k])).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== '' && v !== undefined)));
  const take = () => { const data = { method: '8D', kind: 'Corrective' }, put = (k, v) => { if (v?.length) data[k] = v; }; put('title', W.effect.trim()); put('whys', full(W.whys, 'why', 'because')); put('causes', full(W.causes, 'm', 'cause', 'verdict')); put('isnot', full(W.isnot, 'ask', 'is')); put('options', full(W.options, 'action')); return data; };
  const start = () => bar(S.T.capa?.canCreate ? btn('plus', 'Start an 8D with this', () => { S.draft = { type: 'capa', data: structuredClone(take()), refs: {} }; go('new-capa'); }, 'main') : null);
  const live = (make) => { const out = h('div', { role: 'status', style: 'margin-top:14px' }), draw = () => out.replaceChildren(make()); draw(); return [out, draw]; };
  const effect = (draw) => h('div', { cls: 'form', style: 'margin-bottom:12px' }, h('div', { cls: 'wide' }, h('label', { cls: 'lab' }, 'The problem', h('input', { value: W.effect, placeholder: 'Such as: label comes off after cleaning', oninput: (e) => { W.effect = e.target.value; draw?.(); } }))));
  const [need, d1] = live(() => { const a = needed(W.need); return h('div', { cls: `note ${a === 'correct' ? 'good' : ''}` }, h('strong', {}, { capa: 'Open a CAPA.', look: 'Correct it, and look again: one more sign points to a CAPA.', correct: 'A correction is enough. Record it and watch the trend.', open: 'Answer the questions to get a suggestion.' }[a])); });
  const [why, d2] = live(() => (W.whys.some((w) => w.because) ? whyChain(W.whys) : soft('Ask "why" until the answer is something you can change. Most problems need three to five steps.')));
  const [bone, d3] = live(() => fishbone(W.effect, W.causes.filter((c) => c.m && c.cause)));
  const [vals, d4] = live(() => { const l = W.options.filter((o) => o.action && actionScore(o)); return l.length ? bars(l.map((o) => ({ label: o.action, value: actionScore(o) })).sort((a, b) => b.value - a.value), 'Value of each action') : soft('Score each action from 1 (poor) to 5 (very good). Effect counts three times, certainty twice, ease once.'); });
  const [few, d5] = live(() => { const l = pareto(W.pareto.split('\n').map((x) => /^(.*?)[\s,;:\t]+(\d+(?:\.\d+)?)\s*$/.exec(x)).filter(Boolean).map(([, label, v]) => ({ label: label.trim(), value: +v }))), n = l.filter((x) => x.vital).length; return l.length ? h('div', {}, h('p', {}, h('strong', {}, `${n} of ${l.length} causes make up ${pct(l[n - 1].sum)} of all cases. `), 'Start there.'), table(['Cause', 'Cases', 'Share', 'Running total'], l.map((x) => h('tr', { cls: x.vital ? 'mine' : '' }, h('td', {}, x.label), h('td', { cls: 'num' }, x.value), h('td', { cls: 'num' }, pct(x.share)), h('td', { cls: 'num' }, pct(x.sum)))))) : soft('One cause per line, with its number at the end.'); });
  const [real, d6] = live(() => proof(W)), n = (k, l) => h('div', {}, h('label', { cls: 'lab' }, l, h('input', { type: 'number', min: 0, step: 1, value: W[k], oninput: (e) => { W[k] = e.target.value === '' ? undefined : +e.target.value; d6(); } })));
  const text = h('textarea', { 'aria-label': 'Causes and counts', rows: 6, oninput: () => { W.pareto = text.value; d5(); } }, W.pareto), load = (key, l) => btn('down', l, async () => { const d = await api('/api/qms'); text.value = W.pareto = d[key].map((x) => `${x.label} ${x.value}`).join('\n'); d5(); });
  return { label: 'CAPA tools', body: [
    card('Is a CAPA needed?', NEED.map(([k, l]) => h('fieldset', { cls: 'seg inline ask' }, h('legend', {}, l), ['Yes', 'No'].map((v) => h('label', {}, h('input', { type: 'radio', name: `need-${k}`, checked: W.need[k] === v, onchange: () => { W.need[k] = v; d1(); } }), h('span', {}, v))))), need, h('p', { cls: 'small soft' }, 'A suggestion. Your CAPA procedure decides.')),
    card('5-Why', start(), tabset([{ label: 'Questions', body: grid(W.whys, [['path', 'Line', PATHS], ['why', 'Why?'], ['because', 'Because'], ['evidence', 'Evidence']], d2) }, { label: 'Chain', body: why }], 'tool-why')),
    card('Fishbone diagram', start(), tabset([{ label: 'Causes', body: [effect(() => d3()), grid(W.causes, [['m', 'Branch', BRANCHES], ['cause', 'Possible cause'], ['verdict', 'Verdict', ['Root cause', 'Contributing', 'Ruled out']]], d3)] }, { label: 'Diagram', body: bone }], 'tool-bone')),
    card('Is and is not', start(), h('p', { cls: 'soft small' }, 'Compare where the problem shows with where it could show but does not. The difference points to the cause.'), grid(W.isnot, [['ask', 'Question', ASKS], ['is', 'The problem is'], ['is_not', 'It could be, but is not'], ['hint', 'What is different']], () => {})),
    card('Pareto', canSeeBoard() ? bar(load('ncs', 'Our nonconformities'), load('complaints', 'Our complaints')) : null, text, few),
    card('Choose the best action', start(), grid(W.options, [['action', 'Action'], ['effect', 'Effect', 'n'], ['sure', 'Certainty', 'n'], ['ease', 'Ease', 'n']], d4), vals),
    card('Did it work?', h('div', { cls: 'form' }, n('before_bad', 'Before: faulty units'), n('before_n', 'Before: units checked'), n('after_bad', 'After: faulty units'), n('after_n', 'After: units checked')), real),
  ] };
}
