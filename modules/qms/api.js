// QMS: its own addresses and the live view on its records.
import { HttpError, today } from '../../server/util.js';
import { CLAUSES } from '../../server/clauses.js';
import { TYPES } from '../../server/modules/index.js';
import { VIEWS, qmsBoard, qmsView } from './logic.js';
import { guards } from './rules.js';

const NEEDED = ['nc', 'capa', 'audit', 'complaint', 'document', 'process_risk'];
export const routes = [
  ['GET', '/api/qms', ({ e, user }) => { if (!NEEDED.every((t) => e.canRead(user, t))) throw new HttpError(403, 'Your role does not include this view.'); return qmsBoard(e, { today: today(), clauses: CLAUSES, levels: TYPES.document.fields.level.options, kind: (r) => TYPES[r.type].flow.states[r.status].kind, brief: (r) => e.brief(user, r) }); }],
];
/** Adds the live state to a QMS record. brief(id) makes a linked record known to the reader. */
export function extend(e, user, v, brief) {
  if (!VIEWS.includes(v.record.type)) return;
  const q = v.qms = qmsView(e.makeCtx(user), TYPES[v.record.type], v.record, guards);
  // People see only what their role opens to them.
  if (!e.canRead(user, 'training')) q.readers = [];
  q.readers?.forEach((x) => { brief(x.id); brief(x.employee); });
  for (const k of ['extensions', 'capas', 'copies', 'reviews', 'audits']) q[k]?.forEach(brief);
  q.similar?.forEach((x) => brief(x.id)); q.repeat?.ids.forEach(brief); q.signal?.ids.forEach(brief); q.signal?.capas.forEach(brief);
}
