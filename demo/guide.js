// The parts of the screen that only the demo has: who you are, the guided workflows and the bar that leads through them.
import { $, PRE, S, badge, btn, dept, dialog, errBox, go, h, heading, iconBtn, openTab, recLink, tabset, toast } from '../ui.js';

/** Choice of person, and a fresh start. */
export function people(redraw) {
  PRE.onSwitch(redraw); const { users, roles } = PRE.people(), at = PRE.who();
  const opt = (v, l) => h('option', { value: v, selected: v === at }, l);
  return [h('label', { cls: 'viewas' }, h('select', { 'aria-label': 'Work as this person', onchange: (e) => { if (e.target.value.startsWith('role:')) location.hash = 'home'; PRE.be(e.target.value); } }, h('optgroup', { label: 'Work as a person' }, users.map((u) => opt(`user:${u.id}`, `${u.name}, ${u.role_names.includes('Sample: all departments') ? 'all departments' : u.role_names[0] ?? 'administrator'}`))), h('optgroup', { label: 'See it through a role' }, roles.map((r) => opt(`role:${r.id}`, r.name))))),
    iconBtn('undo', 'Start over with the sample company', () => dialog('Start over?', h('p', {}, 'Everything you added or changed in this demo is removed, and the sample company comes back as it was.'), 'Start over', async () => { await PRE.again(); location.hash = 'home'; await redraw(); toast('The sample company is back'); }))];
}
const act = async (fn) => { try { await fn(); } catch (x) { dialog('This step is not possible now', errBox(x), null); } };
const forMe = () => act(async () => { const { record: r, user } = PRE.step(); toast(`${r.number}: ${S.T[r.type]?.flow.states[r.status].label ?? 'saved'}`); await PRE.be(user); go(`r-${r.id}`); });
const myself = () => act(async () => { const { steps, at } = PRE.run(), s = steps[at]; await PRE.be(s.who.id); if (s.data) { S.draft = PRE.draft(); go(`new-${s.type}`); } else { S.draft = PRE.draft(); go(`r-${s.record}`); } });
const start = (id) => { PRE.begin(id); openTab('flows', 'Steps'); go('flows'); };
const deptsOf = (f) => [...new Set(f.steps.map((s) => s.type ?? (typeof s.on === 'string' ? s.on : 'inspection')).map((t) => S.M.allModules.find((m) => m.types.some((x) => x.id === t))?.name))].filter(Boolean).join(', ');

/** Shows the next step on every page while a workflow runs. */
export function coach() {
  const box = $('#coach'), r = PRE.run(); if (!box) return; box.classList.toggle('hide', !r); if (!r) return box.replaceChildren();
  const s = r.steps[r.at], n = r.steps.length;
  box.replaceChildren(...[h('div', { cls: 'grow' }, h('strong', {}, s ? s.text : 'All steps are done'), h('div', { cls: 'small' }, s ? `${r.flow.title}, step ${r.at + 1} of ${n}, ${s.who.name}` : r.flow.title)),
    s ? btn('', 'Do it for me', forMe, 'main') : null, s ? btn('', 'Do it myself', myself) : null, location.hash === '#flows' ? null : btn('', 'Steps', () => { openTab('flows', 'Steps'); go('flows'); }, 'link'), iconBtn('x', 'Leave this workflow', () => { PRE.end(); coach(); if (location.hash === '#flows') S.route(); })].filter(Boolean));
}
export function flowsPage() {
  const r = PRE.run();
  const choose = h('div', { cls: 'funcs' }, PRE.flows.map((f) => h('section', { cls: 'func' }, h('strong', {}, f.title), h('p', {}, f.about), h('div', { cls: 'row' }, h('span', { cls: 'small grow' }, `${f.steps.length} steps: ${deptsOf(f)}`), btn('', r?.flow.id === f.id ? 'Start again' : 'Start', () => start(f.id))))));
  const list = r && h('section', { cls: 'cardbox' }, h('h2', {}, r.flow.title), h('div', { cls: 'scroll' }, h('table', { cls: 'walk' }, h('thead', {}, h('tr', {}, ['', 'Step', 'Record'].map((x) => h('th', {}, x)))), h('tbody', {}, r.steps.map((s, i) => h('tr', { cls: i === r.at ? 'now' : '', 'aria-current': i === r.at ? 'step' : null }, h('td', { cls: 'nw' }, s.done ? h('span', { cls: 'st done' }, 'Done') : i === r.at ? h('span', { cls: 'st open' }, 'Next') : `${i + 1}`), h('td', { cls: 't' }, s.text, h('div', { cls: 'small soft' }, s.who.name)), h('td', {}, s.rec ? [recLink({ ...s.rec, title: '' }), ' ', badge(s.rec.type, s.rec.status)] : ''))))))) ;
  return [heading('Workflows', 'Follow real work from start to finish. Do each step yourself with sample data filled in, or let the demo do it. Your records stay in this browser.'), tabset([r && { label: 'Steps', body: list }, { label: 'Choose a workflow', body: choose }].filter(Boolean), 'flows')];
}
