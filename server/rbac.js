// Role-based access control. A role grants actions per department; a function-level grant ("t:<type>") replaces the department's.
import { MODULES, TYPES } from './modules/index.js';
import { HttpError } from './util.js';
import { effective } from '../shared/access.js';

export const ACTIONS = { V: 'View', C: 'Create', E: 'Edit', A: 'Approve', X: 'Export', P: 'Print' };
export const CAPS = { raise: 'Draft pages, documents and change requests, and raise nonconformities, complaints and other company-wide records', audit: 'Read the full audit trail', settings: 'Change company and design defaults' };
const order = Object.keys(ACTIONS), sort = (s) => order.filter((a) => s.includes(a)).join('');

const everyone = (letters, except = []) => Object.fromEntries(MODULES.filter((m) => !except.includes(m.key)).map((m) => [m.key, letters]));
const base = () => everyone('VP', ['accounts']);
/** Starting roles. Administrators can change them or add their own. */
export const STARTER_ROLES = [
  { name: 'Reader', description: 'Reads and prints everything except Accounts. Can raise reports.', grants: base(), caps: ['raise'] },
  { name: 'External auditor', description: 'Reads and exports. Cannot change anything.', grants: everyone('VXP'), caps: ['audit'] },
  { name: 'Document controller', description: 'Prepares documents, changes and retention rules. Does not approve.', grants: { ...base(), 't:document': 'VCEXP', 't:change_request': 'VCEXP', 't:record_register': 'VCEXP', 't:document_review': 'VCEXP', 't:controlled_copy': 'VCEXP' }, caps: ['raise'] },
  ...MODULES.flatMap((m) => [
    { name: `${m.name} staff`, description: `Creates and edits in ${m.name}. Reads the rest.`, grants: { ...base(), [m.key]: 'VCEP' }, caps: ['raise'] },
    { name: `${m.name} manager`, description: `Creates, edits, approves and exports in ${m.name}. Reads the rest.`, grants: { ...base(), [m.key]: 'VCEAXP' }, caps: m.key === 'qa' ? ['raise', 'audit', 'settings'] : ['raise'] },
  ]),
];

export function makeRbac(db, audit) {
  let cache;
  const parse = (r) => r && ({ id: r.id, name: r.name, description: r.description, active: !!r.active, grants: JSON.parse(r.grants), caps: JSON.parse(r.caps) });
  const roles = () => (cache ??= db.all('SELECT * FROM roles ORDER BY name').map(parse));
  const byName = (n) => roles().find((r) => r.name === n);

  function clean({ name, description, active, grants = {}, caps = [] }) {
    if (!name?.trim() || name.trim().length > 80) throw new HttpError(422, 'Give the role a name of up to 80 characters.');
    const out = {};
    for (const [k, v] of Object.entries(grants)) {
      const type = k.startsWith('t:') && k.slice(2);
      if (type ? !Object.hasOwn(TYPES, type) : !MODULES.some((m) => m.key === k)) throw new HttpError(422, `Unknown department or function: ${k}`);
      if (typeof v !== 'string' || [...v].some((a) => !ACTIONS[a])) throw new HttpError(422, 'Unknown permission.');
      const s = sort(v);
      if (s && !s.includes('V')) throw new HttpError(422, 'Every other permission needs View.');
      // An empty function-level grant is meaningful: it hides that function.
      if (s || type) out[k] = s;
    }
    if (!Array.isArray(caps) || caps.some((c) => !Object.hasOwn(CAPS, c))) throw new HttpError(422, 'Unknown company-wide right.');
    return { name: name.trim(), description: String(description ?? '').trim().slice(0, 300), active: active !== false, grants: out, caps: [...new Set(caps)] };
  }
  const inUse = (id) => db.all('SELECT name, roles FROM users WHERE active=1').filter((u) => JSON.parse(u.roles).includes(id)).map((u) => u.name);

  const access = (ids) => effective(roles().filter((r) => r.active && ids.includes(r.id)), Object.values(TYPES), MODULES.map((m) => m.key), Object.keys(CAPS));

  const api = {
    list: () => roles().map((r) => ({ ...r, users: inUse(r.id) })), effective: access, byName,
    ids: (list) => { const ids = [...new Set((list ?? []).map(Number))]; for (const id of ids) if (!roles().some((r) => r.id === id)) throw new HttpError(422, 'Unknown role.'); return ids; },
    names: (ids) => roles().filter((r) => ids.includes(r.id)).map((r) => r.name),
    save(actor, id, input) {
      const r = clean(input), old = id && roles().find((x) => x.id === id);
      if (id && !old) throw new HttpError(404, 'Role not found.');
      if (roles().some((x) => x.id !== id && x.name.toLowerCase() === r.name.toLowerCase())) throw new HttpError(409, 'A role with this name exists.');
      const vals = [r.name, r.description, +r.active, JSON.stringify(r.grants), JSON.stringify(r.caps)];
      try {
        return db.tx(() => {
          const nid = id || Number(db.run('INSERT INTO roles(name,description,active,grants,caps) VALUES(?,?,?,?,?)', ...vals).lastInsertRowid);
          if (id) db.run('UPDATE roles SET name=?,description=?,active=?,grants=?,caps=? WHERE id=?', ...vals, id);
          audit(actor, null, id ? 'role changed' : 'role created', id ? { role: r.name, before: old, after: r, affects: inUse(id) } : { role: r.name, after: r });
          cache = null; return { id: nid, ...r };
        });
      } finally { cache = null; }
    },
  };
  if (!db.get('SELECT 1 x FROM roles')) db.tx(() => { for (const r of STARTER_ROLES) api.save(null, 0, r); });
  // The department was renamed; starter roles follow unless someone already uses the new name.
  for (const r of roles()) { const m = /^R&D \/ Design & Development (staff|manager)$/.exec(r.name); if (m && !byName(`Design and Development ${m[1]}`)) api.save(null, r.id, { ...r, name: `Design and Development ${m[1]}`, description: r.description.replace('R&D / Design & Development', 'Design and Development') }); }
  // Databases from before roles existed stored {department: level} on each user.
  for (const u of db.all('SELECT id, roles FROM users')) {
    const old = JSON.parse(u.roles); if (Array.isArray(old)) continue;
    const ids = Object.entries(old).map(([d, l]) => byName(`${MODULES.find((m) => m.key === d).name} ${l === 'manager' ? 'manager' : 'staff'}`).id);
    db.tx(() => { db.run('UPDATE users SET roles=? WHERE id=?', JSON.stringify(ids.length ? ids : [byName('Reader').id]), u.id); audit(null, null, 'roles migrated', { user: u.id, before: old, after: ids }); });
  }
  return api;
}
