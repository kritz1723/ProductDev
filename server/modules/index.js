import management from './management.js'; import hr from './hr.js'; import marketing from './marketing.js'; import commercial from './commercial.js';
import rnd from '../../modules/design/definition.js'; import regulatory from '../../modules/regulatory/definition.js'; import purchase from '../../modules/purchase/definition.js'; import stores from '../../modules/stores/definition.js';
import production from '../../modules/production/definition.js'; import qc from '../../modules/qc/definition.js'; import qms from '../../modules/qms/definition.js'; import maintenance from '../../modules/maintenance/definition.js'; import service from './service.js';
import accounts from './accounts.js'; import tendering from './tendering.js'; import application from './application.js'; import clinical from './clinical.js'; import it from './it.js'; import ehs from './ehs.js';
import { CLAUSES } from '../clauses.js';

export const MODULES = [
  management, qms, regulatory, hr,
  marketing, commercial, tendering, accounts,
  rnd, clinical, purchase, stores, production, qc, maintenance,
  service, application, it, ehs,
];
const GROUPS = { management: 'Quality system', qa: 'Quality system', regulatory: 'Quality system', hr: 'Quality system', marketing: 'Market and money', commercial: 'Market and money', tendering: 'Market and money', accounts: 'Market and money', rnd: 'Product', clinical: 'Product', purchase: 'Product', stores: 'Product', production: 'Product', qc: 'Product', maintenance: 'Product', service: 'After sale and support', application: 'After sale and support', it: 'After sale and support', ehs: 'After sale and support' };
export const MARKETS = ['India', 'European Union', 'United Kingdom', 'United States', 'Canada', 'Australia', 'Japan', 'Brazil', 'China', 'Saudi Arabia', 'UAE', 'Other'];
const LISTS = {
  '@departments': MODULES.map((m) => ({ value: m.key, label: m.name })),
  '@markets': MARKETS,
  '@clauses': Object.entries(CLAUSES).map(([k, v]) => ({ value: k, label: `${k} ${v}` })),
};

/** type id -> definition, with options resolved and a flat field map. */
export const TYPES = {};
// A department with many functions sorts them into groups: the third level of the menu.
for (const m of MODULES) if (m.stages) {
  const listed = Object.values(m.stages).flat(), all = Object.keys(m.types);
  if (listed.length !== all.length || new Set(listed).size !== all.length || listed.some((k) => !m.types[k])) throw new Error(`Groups of ${m.key} must list each function once`);
  m.types = Object.fromEntries(Object.entries(m.stages).flatMap(([stage, keys]) => keys.map((k) => [k, Object.assign(m.types[k], { stage })])));
}
for (const m of MODULES) for (const [id, t] of Object.entries(m.types)) {
  if (TYPES[id]) throw new Error(`Duplicate type ${id}`);
  TYPES[id] = t; t.id = id; t.dept = m.key; t.fields = {}; t.titleT ??= '{title}';
  const seen = (f) => { if (typeof f.options === 'string') f.options = LISTS[f.options]; f.cols?.forEach(seen); };
  for (const k of Object.keys(t.sections)) t.sections[k] = t.sections[k].map((f) => ({ ...f })); // a field object may be shared between types
  for (const [section, fields] of Object.entries(t.sections)) for (const f of fields) {
    if (t.fields[f.key]) throw new Error(`Duplicate field ${id}.${f.key}`);
    seen(f); f.section = section; t.fields[f.key] = f;
  }
  for (const c of t.clauses) if (!CLAUSES[c]) throw new Error(`Unknown clause ${c} in ${id}`);
  for (const x of t.flow.transitions) {
    for (const s of [...x.from, x.to]) if (!t.flow.states[s]) throw new Error(`Bad state ${s} in ${id}.${x.action}`);
    for (const n of x.needs) if (!t.fields[n]) throw new Error(`Bad needs ${n} in ${id}.${x.action}`);
  }
}
for (const t of Object.values(TYPES)) for (const f of Object.values(t.fields)) for (const g of [f, ...(f.cols || [])])
  if (g.type === 'ref') for (const x of [].concat(g.target)) if (x !== '*' && !TYPES[x]) throw new Error(`Bad target ${x} in ${t.id}.${f.key}`);

export const meta = () => MODULES.map((m) => ({
  key: m.key, name: m.name, group: GROUPS[m.key], purpose: m.purpose,
  types: Object.values(m.types).map(({ fields, ...t }) => t),
}));
