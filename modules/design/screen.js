// Design and Development screens: the department home, the project workspace, entry of many records at once, and design tools.
import { S, $, api, badge, btn, card, day, errBox, fmt, go, h, heading, outputDialog, recLink, toast } from '../../ui.js';
import { readTables, sheetEditor } from '../../editor.js';
import { calculate, newSheet } from '../../shared/sheet.js';
import { FILE, MANY, PHASES, RISK_HIGH, riskLevel, sampleSize, toleranceStack, verdict } from './logic.js';

const can = (type, a) => S.M.me.can[type]?.includes(a);
export const canSeeDesign = () => ['design_project', 'design_input', 'user_need', 'design_output', 'verification', 'validation', 'risk', 'design_task', 'design_issue', 'design_change'].every((t) => can(t, 'V'));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ---------- shared pieces ---------- */
/** Risks on a severity by probability grid, before or after control. */
export function riskMatrix(risks) {
  let after = true; const box = h('div');
  const draw = () => { const at = (r) => (after ? [r.rs, r.rp] : [r.s, r.p]), none = risks.filter((r) => !at(r)[0] || !at(r)[1]).length;
    box.replaceChildren(h('div', { cls: 'seg inline', role: 'group', 'aria-label': 'Risk shown' }, [['After control', true], ['Before control', false]].map(([l, v]) => h('label', {}, h('input', { type: 'radio', name: 'riskview', checked: after === v, onchange: () => { after = v; draw(); $('input:checked', box).focus(); } }), h('span', {}, l)))),
      h('div', { cls: 'matrix' }, [5, 4, 3, 2, 1].map((p) => [h('span', {}, `P${p}`), [1, 2, 3, 4, 5].map((s) => h('div', { cls: { High: 'c', Medium: 'b', Low: 'a' }[riskLevel(s, p)] }, risks.filter((r) => at(r)[0] === s && at(r)[1] === p).map((r) => [h('a', { href: `#r-${r.id}`, 'data-tip': `${r.title}: ${riskLevel(s, p).toLowerCase()} risk` }, r.number), ' '])))]), h('span'), [1, 2, 3, 4, 5].map((s) => h('span', {}, `S${s}`))),
      h('p', { cls: 'small soft', style: 'margin:8px 0 0' }, `S = severity, P = probability. Low below 5, medium from 5, high from ${RISK_HIGH}.${none ? ` ${plural(none, 'risk')} not scored yet.` : ''}`)); };
  draw(); return box;
}
const meter = ([n, of], label) => h('div', { cls: 'meter' }, h('span', {}, label), h('b', {}, of ? `${n} of ${of}` : 'None yet'), h('i', { style: `--w:${of ? n / of : 0}`, cls: of && n === of ? 'full' : '' }));
const covers = (c) => h('div', { cls: 'meters' }, meter(c.linked, 'Needs with an input'), meter(c.outputs, 'Inputs with an output'), meter(c.verified, 'Inputs verified'), meter(c.validated, 'Needs validated'), meter(c.risks, 'Risks controlled'));
const track = (phase) => h('div', { cls: 'track six', role: 'img', 'aria-label': `Phase ${phase + 1} of 6: ${PHASES[phase]?.[1]}` }, PHASES.map(([, l], i) => h('span', { cls: i < phase ? 'was' : i === phase ? 'now' : '' }, l)));

/** rows: [{ label, href, bars: [{ from, to, label, state, late }] }] */
function timeline(rows) {
  const all = rows.flatMap((r) => r.bars); if (!all.length) return h('p', { cls: 'soft' }, 'Add a phase plan or tasks to see the timeline.');
  const ms = (d) => Date.parse(d), today = new Date().toISOString().slice(0, 10), lo = new Date(Math.min(...all.map((b) => ms(b.from)), ms(today))); lo.setUTCDate(1); const hi = Math.max(...all.map((b) => ms(b.to)), ms(today)) + 6 * 864e5, x = (t) => ((t - lo) / (hi - lo)) * 100;
  const marks = []; for (const d = new Date(lo); d < hi; d.setUTCMonth(d.getUTCMonth() + 1)) marks.push(new Date(d)); const every = Math.ceil(marks.length / 12);
  return h('div', { cls: 'scroll' }, h('div', { cls: 'gantt' }, h('div', { cls: 'gmonths' }, h('span'), h('div', {}, marks.filter((_, i) => i % every === 0).map((d) => h('span', { style: `left:${x(d)}%` }, d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }))))),
    rows.map((r) => h('div', { cls: r.main ? 'main' : '' }, h('a', { href: r.href }, r.label), h('div', {}, h('u', { style: `left:${x(ms(today))}%` }), r.bars.map((b) => h('i', { tabindex: 0, cls: `${b.state || 'plan'} ${b.late ? 'late' : ''}`, style: `left:${x(ms(b.from))}%;width:${Math.max(0.8, x(ms(b.to)) - x(ms(b.from)))}%`, 'data-tip': `${b.label}: ${day(b.from)} to ${day(b.to)}, ${b.late ? 'late' : { done: 'done', now: 'in progress' }[b.state] ?? 'planned'}` }, b.short ?? '')))))),
    h('p', { cls: 'small soft key' }, [['done', 'Done'], ['now', 'In progress'], ['plan', 'Planned'], ['late', 'Late']].map(([k, l]) => h('span', {}, h('i', { cls: k }), l)), h('span', {}, h('u'), 'Today')));
}
const phaseBars = (p) => p.phases.map((b) => ({ ...b, short: b.label }));

/* ---------- department home ---------- */
export async function designHome() {
  const d = await api('/api/design');
  return [
    d.projects.length ? d.projects.map((p) => h('section', { cls: 'cardbox project' }, h('div', {}, h('h2', {}, recLink(p)), h('p', { cls: 'small soft' }, `Led by ${S.USERS[p.owner]?.name ?? 'nobody'}${p.target ? `, transfer planned ${day(p.target)}` : ''} `, p.late ? h('span', { cls: 'st bad' }, 'Late') : null, p.issues ? h('span', { cls: 'st open' }, plural(p.issues, 'open issue')) : null), track(p.phase), covers(p.cover)),
      h('div', {}, h('h3', {}, p.blockers.length ? `Before the ${PHASES[p.phase][1].toLowerCase()} gate` : `The ${PHASES[p.phase][1].toLowerCase()} gate`), p.blockers.length ? h('ul', { cls: 'todo' }, p.blockers.map((b) => h('li', {}, b)), p.more ? h('li', { cls: 'soft' }, h('a', { href: `#r-${p.id}` }, `and ${p.more} more`)) : null) : h('div', { cls: 'note good' }, 'Ready to sign.')))) : card('Projects', h('p', { cls: 'soft' }, 'No running project. Start one with the button above.')),
    d.projects.length ? card('Timeline', timeline(d.projects.map((p) => ({ label: p.title, href: `#r-${p.id}`, bars: phaseBars(p.plan) })))) : null,
    h('div', { cls: 'cols two' }, card('Risks in running projects', d.heat.length ? riskMatrix(d.heat) : h('p', { cls: 'soft' }, 'No risks recorded yet.')),
      h('div', {}, card('Open design issues', d.issues.length ? h('ul', { cls: 'list' }, d.issues.slice(0, 6).map((r) => h('li', {}, recLink(r, 't'), h('span', { cls: 'small soft' }, h('span', { cls: `st ${r.severity === 'Minor' ? '' : 'bad'}` }, r.severity), ` ${r.project.title}`)))) : h('p', { cls: 'soft' }, 'None open.')),
        card('Design changes in progress', d.changes.length ? h('ul', { cls: 'list' }, d.changes.slice(0, 6).map((r) => h('li', {}, recLink(r, 't'), badge(r.type, r.status), h('span', { cls: 'small soft' }, ` ${r.significance}`)))) : h('p', { cls: 'soft' }, 'None.')),
        d.done.length ? card('Transferred to production', h('ul', { cls: 'list' }, d.done.slice(0, 6).map((r) => h('li', {}, recLink(r, 't'))))) : null)),
  ];
}

/* ---------- project workspace ---------- */
const tabOf = {};
export function projectPanel(v, body) {
  const d = v.design, p = v.record, T = S.T, live = !['closed', 'cancelled'].includes(p.status), box = h('div');
  const L = (id) => (v.refs[id] ? h('span', {}, recLink(v.refs[id]), ['approved', 'completed'].includes(v.refs[id].status) || !T[v.refs[id].type] ? null : [' ', badge(v.refs[id].type, v.refs[id].status)]) : `#${id}`), many = (ids) => (ids.length ? ids.map((x) => h('div', {}, L(x))) : h('span', { cls: 'st bad' }, 'Missing'));
  const add = (type, label) => (live && T[type]?.canCreate ? btn('plus', label, () => { S.draft = { type, data: { project: p.id }, refs: { [p.id]: p } }; go(`new-${type}`); }) : null);
  const several = (type, label) => (live && T[type]?.canCreate ? btn('sheet', label, () => go(`many-${type}-${p.id}`)) : null);
  const print = (kind, type, title) => (can('design_project', 'P') && can(type, 'P') || can('design_project', 'X') && can(type, 'X') ? btn('print', 'Print or download', () => outputDialog({ kind: 'report', id: `${kind}_${p.id}`, title, landscape: true, print: can('design_project', 'P') && can(type, 'P'), download: can('design_project', 'X') && can(type, 'X'), whole: kind === 'file' })) : null);
  const bar = (...b) => (b.some(Boolean) ? h('div', { cls: 'row filters' }, b) : null), table = (heads, rows) => h('div', { cls: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows)));
  let gaps = false;
  const tabs = {
    Overview: () => [live ? (d.blockers.length ? h('div', { cls: 'note' }, h('strong', {}, `Before the ${T.design_project.flow.states[p.status].label.slice(2).toLowerCase()} gate can be signed`), h('ul', {}, d.blockers.map((b) => h('li', {}, b)))) : h('div', { cls: 'note good' }, h('strong', {}, 'This phase gate is ready to sign.'))) : null, card('Progress', covers(d.cover)), body],
    'Trace matrix': () => {
      const full = (t) => t.needs.length && t.outputs.length && t.verified && t.validations.length, rows = d.trace.filter((t) => !gaps || !full(t)), lone = d.needTrace.filter((n) => !n.inputs.length);
      return [d.stale.length ? h('div', { cls: 'note' }, h('strong', {}, 'Links to check'), h('ul', {}, d.stale.map((s) => h('li', {}, L(s.from), ` still points to ${v.refs[s.to].number} rev ${v.refs[s.to].rev}, which has been replaced.`)))) : null, d.retest.length ? h('div', { cls: 'note' }, h('strong', {}, 'Consider testing again'), h('ul', {}, d.retest.map((s) => h('li', {}, L(s.from), ` tested ${v.refs[s.to].number} rev ${v.refs[s.to].rev}, which has been replaced.`)))) : null,
        card('Trace matrix', bar(add('user_need', 'User need'), add('design_input', 'Design input'), several('user_need', 'Many needs'), several('design_input', 'Many inputs'), print('trace', 'design_input', 'Trace matrix'), h('label', { cls: 'tick' }, h('input', { type: 'checkbox', checked: gaps, onchange: (e) => { gaps = e.target.checked; draw(); $('.workspace .tick input')?.focus(); } }), 'Only rows with gaps')),
          rows.length || lone.length ? table(['User needs', 'Design input', 'Outputs', 'Verification', 'Verified', 'Validation', 'Controls risk'], [rows.map((t) => h('tr', {}, h('td', {}, many(t.needs)), h('td', {}, L(t.input)), h('td', {}, many(t.outputs)), h('td', {}, many([...t.verifications, ...t.testing])), h('td', {}, h('span', { cls: `st ${{ Passed: 'done', Failed: 'bad' }[verdict(t)] ?? 'open'}` }, verdict(t))), h('td', {}, many(t.validations)), h('td', {}, t.risks.map((x) => h('div', {}, L(x)))))), lone.map((n) => h('tr', {}, h('td', {}, L(n.need)), h('td', { colspan: 4 }, h('span', { cls: 'st bad' }, 'No design input')), h('td', {}, many(n.validations)), h('td')))]) : h('p', { cls: 'soft' }, gaps ? 'No gaps.' : 'Add user needs and design inputs to start the matrix.'))];
    },
    Risks: () => [card('Risk matrix', d.heat.length ? riskMatrix(d.heat) : h('p', { cls: 'soft' }, 'No risks recorded yet.')), card('Risk register', bar(add('risk', 'Risk'), several('risk', 'Many risks'), add('fmea', 'FMEA worksheet'), print('risks', 'risk', 'Risk register')),
      d.heat.length ? table(['Risk', 'Before', 'After', 'Status'], [...d.heat].sort((a, b) => (b.rs ?? 9) * (b.rp ?? 9) - (a.rs ?? 9) * (a.rp ?? 9)).map((r) => h('tr', {}, h('td', { cls: 't' }, recLink({ ...r, rev: 1 })), [[r.s, r.p], [r.rs, r.rp]].map(([s, q]) => h('td', {}, s && q ? h('span', { cls: `st ${{ High: 'bad', Medium: 'open', Low: 'done' }[riskLevel(s, q)]}` }, `${riskLevel(s, q)} (${s * q})`) : h('span', { cls: 'soft' }, 'Not scored'))), h('td', {}, badge('risk', v.refs[r.id].status))))) : null),
      ...[['riskPlans', 'Risk management plan'], ['fmeas', 'FMEA worksheets'], ['riskReports', 'Risk management report']].map(([k, l]) => card(l, d[k].length ? d[k].map((x) => h('p', {}, L(x))) : [h('p', { cls: 'soft' }, 'None yet.'), k === 'riskPlans' ? add('risk_plan', 'Risk management plan') : k === 'riskReports' ? add('risk_report', 'Risk management report') : null]))],
    Plan: () => [card('Timeline', timeline([{ label: 'Phases', href: `#r-${p.id}`, main: true, bars: phaseBars(d.plan) }, ...d.plan.tasks.map((t) => ({ label: t.label, href: `#r-${t.id}`, bars: [t] }))])),
      card('Tasks', bar(add('design_task', 'Task'), several('design_task', 'Many tasks')), d.plan.tasks.length ? table(['Task', 'Owner', 'Due', 'Status'], d.plan.tasks.map((t) => h('tr', {}, h('td', { cls: 't' }, recLink(v.refs[t.id])), h('td', {}, S.USERS[t.owner]?.name ?? ''), h('td', { cls: 'nw' }, day(t.to)), h('td', {}, t.late ? h('span', { cls: 'st bad' }, 'Late') : badge('design_task', v.refs[t.id].status))))) : h('p', { cls: 'soft' }, 'No tasks yet.'))],
    'Design file': () => [card('Design and development file', h('p', { cls: 'soft' }, 'Every record of this project, always current. "Everything (ZIP)" gives one folder with each record as PDF, its attached files, the index and the matrices.'), bar(print('file', 'design_project', 'Design file')),
      h('div', { cls: 'cols' }, FILE.filter(([t]) => T[t]).map(([type, key]) => h('div', { cls: 'filepart' }, h('h3', {}, `${T[type].name} (${d[key].length})`), d[key].length ? d[key].map((x) => h('div', {}, L(x))) : h('p', { cls: 'small soft' }, 'None yet.'), add(type, 'Add')))))],
  };
  const draw = () => { const now = tabs[tabOf[p.id]] ? tabOf[p.id] : 'Overview'; box.replaceChildren(h('div', { cls: 'tabs', role: 'tablist' }, Object.keys(tabs).map((k) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === now), onclick: () => { if (S.dirty && k !== 'Overview') { toast('Save or cancel your changes first.'); return; } tabOf[p.id] = k; draw(); $('[aria-selected=true]', box).focus(); } }, k))), ...[tabs[now]()].flat(9).filter(Boolean)); };
  // "Edit" works on the project's own fields, which live on the overview.
  body.addEventListener('show', () => { if (tabOf[p.id] && tabOf[p.id] !== 'Overview') { tabOf[p.id] = 'Overview'; draw(); } });
  box.className = 'workspace'; draw(); return box;
}

/* ---------- many records from one table ---------- */
export async function manyPage(rest) {
  const [, type, id] = /^(\w+)-(\d+)$/.exec(rest) ?? [], t = S.T[type], keys = Object.hasOwn(MANY, type ?? '') && MANY[type]; if (!keys || !t?.canCreate) throw new Error('You cannot create these records.');
  const v = await api(`/api/record/${id}`), p = v.record, fs = keys.map((k) => Object.values(t.sections).flat().find((f) => f.key === k)), err = h('div'), box = h('div');
  const fresh = () => { const b = newSheet('Rows', 9, keys.length); b.cells[0] = fs.map((f) => f.label); b.cols.forEach((c, i) => { c.w = ['area', 'text'].includes(fs[i].type) ? 230 : 130; }); return b; }; let sheet = fresh();
  const changed = () => { S.dirty = true; }, draw = () => box.replaceChildren(sheetEditor(sheet, changed));
  const file = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv,.txt', cls: 'hide', onchange: async () => { try { const [s] = await readTables(file.files[0]); if (!s) throw new Error('The file has no table.'); sheet = s; changed(); draw(); toast('File loaded. Check it, then create the records.'); } catch (x) { err.replaceChildren(errBox(x)); } file.value = ''; } });
  draw();
  const help = (f) => (f.type === 'select' ? f.options.map((o) => o.label ?? o).join(', ') : f.type === 'user' ? 'Full name of a user' : f.type === 'ref' ? `Record numbers from this project, such as ${S.T[[].concat(f.target)[0]]?.prefix ?? 'UN'}-0001` : f.type === 'date' ? 'As 2026-12-31' : f.type === 'number' ? `${f.min} to ${f.max}` : 'Text');
  return [h('p', { cls: 'crumb' }, h('a', { href: `#r-${p.id}` }, p.title)), heading(`Add many: ${t.name}`, 'Each row becomes one draft record. Type, paste from Excel, or load a file. If one row has a mistake, nothing is saved.', btn('down', 'Excel or CSV file', () => file.click())), file, err, h('section', { cls: 'cardbox' }, box),
    card('What goes in each column', h('dl', {}, fs.map((f) => h('div', {}, h('dt', { cls: f.req ? 'reqd' : '' }, f.label), h('dd', { cls: 'small' }, help(f)))))),
    h('div', { cls: 'row' }, btn('', 'Create the records', async (e) => { const b = e.currentTarget; b.disabled = true; try { const made = await api(`/api/design/${p.id}/many/${type}`, 'POST', { cells: calculate(sheet.cells).map((r) => r.map((x) => String(x ?? ''))) }); S.dirty = false; toast(`${plural(made.length, 'record')} created: ${made[0]} to ${made.at(-1)}`); tabOf[p.id] = { risk: 'Risks', design_task: 'Plan' }[type] ?? 'Trace matrix'; go(`r-${p.id}`); } catch (x) { err.replaceChildren(errBox(x)); scrollTo(0, 0); } b.disabled = false; }, 'main'), h('button', { onclick: () => go(`r-${p.id}`) }, 'Cancel'))];
}

/* ---------- design tools ---------- */
export function designTools() {
  const f = (id, label, value, o = {}) => { const i = h('input', { id, type: 'number', step: 'any', value, oninput: () => calc(), ...o }); return [h('div', {}, h('label', { for: id }, label), i), i]; };
  const out = h('p', { role: 'status', style: 'margin-top:10px' }), [cb, ci] = f('ss-c', 'Confidence %', 95), [rb, ri] = f('ss-r', 'Reliability %', 90), [fb, fi] = f('ss-f', 'Failures allowed', 0, { step: 1, min: 0 });
  const calc = () => { const n = sampleSize(ci.value / 100, ri.value / 100, Number(fi.value)); out.replaceChildren(...(n ? [h('strong', {}, `Test ${fmt(n)} units. `), `With ${plural(Number(fi.value), 'failure')} or fewer, you have ${ci.value} % confidence that at least ${ri.value} % of units conform.`] : ['Enter confidence and reliability between 0 and 100, and 0 to 20 failures.'])); };
  const start = '25.00 0.05\n-12.00 0.03\n-8.00 0.02\n-4.80 0.04', parts = h('textarea', { id: 'ts-v', oninput: () => stack() }, start), res = h('div', { role: 'status', style: 'margin-top:10px' });
  const stack = () => { const list = parts.value.split('\n').filter((l) => l.trim()).map((l) => l.trim().split(/[\s;±]+/).map(Number)).map(([nominal, tol]) => ({ nominal, tol })), s = toleranceStack(list), x = (n) => n.toFixed(3); res.replaceChildren(s ? h('dl', {}, [['Gap', x(s.nominal)], ['Worst case', `${x(s.nominal - s.worst)} to ${x(s.nominal + s.worst)}`], ['Statistical (RSS)', `${x(s.nominal - s.rss)} to ${x(s.nominal + s.rss)}`]].map(([k, y]) => h('div', {}, h('dt', {}, k), h('dd', {}, h('strong', {}, y))))) : h('p', { cls: 'soft' }, 'Write one part per line: size, then tolerance.')); };
  calc(); stack();
  return h('div', { cls: 'cols' }, card('Sample size for a test', h('p', { cls: 'soft small' }, 'For pass or fail results, exact binomial.'), h('div', { cls: 'form' }, cb, rb, fb), out), card('Tolerance stack', h('label', { for: 'ts-v', cls: 'lab' }, 'One part per line: size and ± tolerance. Use a minus to subtract.'), parts, res, h('p', { cls: 'soft small' }, 'RSS assumes centred, independent and normally distributed sizes.')));
}
