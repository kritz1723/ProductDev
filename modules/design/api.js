// Design and Development: its own addresses and the live project view.
import { HttpError, today } from '../../server/util.js';
import { TYPES } from '../../server/modules/index.js';
import { MANY, designBoard, parseMany, projectView } from './logic.js';

const NEEDED = ['design_project', 'design_input', 'user_need', 'design_output', 'verification', 'validation', 'risk', 'design_task', 'design_issue', 'design_change'];
export const routes = [
  ['GET', '/api/design', ({ e, user }) => { if (!NEEDED.every((t) => e.canRead(user, t))) throw new HttpError(403, 'Your role does not include this view.'); return designBoard(e, today()); }],
  ['POST', '/api/design/:id/many/:type', ({ e, user, params, body }) => {
    const p = e.mustRead(user, params.id); if (p.type !== 'design_project' || !Object.hasOwn(MANY, params.type)) throw new HttpError(404, 'Not found.');
    if (!e.canCreate(user, params.type)) throw new HttpError(403, 'You cannot create these records.');
    const find = (number) => e.db.all("SELECT r.id FROM records r JOIN refs f ON f.from_id=r.id AND f.field='project' AND f.to_id=? WHERE r.number=? COLLATE NOCASE AND r.status NOT IN ('void','superseded','obsolete') ORDER BY r.rev DESC", p.id, number)[0]?.id;
    const { rows, problems } = parseMany(TYPES[params.type], MANY[params.type], body.cells, { find, users: e.auth.list().filter((u) => u.active) });
    if (problems.length) throw new HttpError(422, 'Please correct the table. Nothing was saved.', problems.slice(0, 40));
    // One transaction: either every row becomes a record or none does.
    return e.db.tx(() => rows.map((data, i) => { try { return e.create(user, params.type, { ...data, project: p.id }).number; } catch (x) { throw x.problems ? new HttpError(x.status, 'Please correct the table. Nothing was saved.', x.problems.map((m) => `Record ${i + 1}: ${m}`)) : x; } }));
  }],
];
/** Adds the live state to a project record. brief(id) makes a linked record known to the reader. */
export function extend(e, user, v, brief) {
  const r = v.record;
  const d = v.design = projectView(e, r, today()), may = e.canRead(user, 'risk');
  for (const l of [...Object.values(d), ...d.trace.flatMap((t) => [t.needs, t.outputs, t.verifications, t.validations, t.risks, t.testing])]) if (Array.isArray(l)) l.forEach((x) => typeof x === 'number' && brief(x));
  [...d.stale, ...d.retest].forEach((x) => { brief(x.from); brief(x.to); }); if (!may) d.heat = []; if (!e.canRead(user, 'design_task')) d.plan.tasks = [];
}
