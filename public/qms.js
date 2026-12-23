// The quality system home: the improvement loop, documents, CAPA, audits and clause cover on one page.
import { S, api, bars, card, day, h, recLink } from './ui.js';
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export async function qmsBoard() {
  const d = await api('/api/qms'), now = new Date().toISOString().slice(0, 7), late = d.capas.filter((c) => c.late).length, phases = ['Open', 'Root cause', 'Actions', 'Effectiveness'];
  const n = { audited: d.clauses.filter((c) => c.state === 'audited').length, planned: d.clauses.filter((c) => c.state === 'planned').length };
  return [
    h('ol', { cls: 'loop' }, d.loop.map((s, i) => h('li', {}, h('a', { href: `#${s.go}` }, h('span', { cls: 'soft' }, s.label), h('b', {}, s.n), h('span', { cls: 'small soft' }, s.note))))),
    h('div', { cls: 'cols two' },
      card('Documents', h('div', { cls: 'tiers' }, d.documents.map((x, i) => h('a', { href: '#t-document', style: `--t:${i < 4 ? 46 + i * 18 : 100}%`, 'data-tip': `${x.level}: ${x.effective} effective, ${x.drafts} in preparation, ${x.due} to review within 60 days` }, h('strong', {}, x.level), h('span', {}, `${x.effective} effective`), x.drafts ? h('span', {}, `${x.drafts} in preparation`) : null, x.due ? h('span', { cls: 'st open' }, `${x.due} to review`) : null)))),
      card('Open CAPAs', d.capas.length ? [h('p', { cls: 'small soft' }, late ? `${late} past the due date.` : 'All within their due date.'), h('ul', { cls: 'list' }, d.capas.map((c) => h('li', {}, recLink(c, 't'), h('div', { cls: 'track', role: 'img', 'aria-label': `Stage: ${phases[c.phase]}` }, phases.map((p, i) => h('span', { cls: i < c.phase ? 'was' : i === c.phase ? 'now' : '' }, p))), h('div', { cls: 'small soft' }, `Risk ${c.risk?.toLowerCase()}, open ${c.age} days, due ${day(c.due)} `, c.late ? h('span', { cls: 'st bad' }, 'Overdue') : null))))] : h('p', { cls: 'soft' }, 'None open.'))),
    card('Audit programme', h('div', { cls: 'months' }, d.months.map((m) => h('div', { cls: m.month === now ? 'now' : '' }, h('span', { cls: 'small' }, `${MONTH[m.month.slice(5) - 1]} ${m.month.slice(2, 4)}`), m.audits.map((a) => h('a', { href: `#r-${a.id}`, cls: a.done ? 'done' : '', 'data-tip': `${a.number}: ${a.title}, ${a.done ? 'reported' : 'planned'}` }, `${a.done ? '✓ ' : ''}${a.title}`)))))),
    h('div', { cls: 'cols two' },
      card('Clauses audited in the last 12 months', h('p', { cls: 'small soft' }, `${n.audited} audited, ${n.planned} planned, ${d.clauses.length - n.audited - n.planned} without an audit yet.`), h('div', { cls: 'heat' }, d.clauses.map((c) => h('span', { tabindex: 0, cls: c.state, 'data-tip': `${c.clause} ${c.label}: ${c.state === 'open' ? 'no audit yet' : c.state}` }, c.state === 'audited' ? '✓ ' : c.state === 'planned' ? '◷ ' : '', c.clause)))),
      card('Nonconformities by category', d.pareto.length ? bars(d.pareto, 'Nonconformities', true) : h('p', { cls: 'soft' }, 'None recorded.'))),
  ];
}
export const canSeeBoard = () => ['nc', 'capa', 'audit', 'complaint', 'document'].every((t) => S.M.me.can[t]?.includes('V'));
