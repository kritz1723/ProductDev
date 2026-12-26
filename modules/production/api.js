// Production: its own addresses and the live view on its records.
import { HttpError, today } from '../../server/util.js';
import { TYPES } from '../../server/modules/index.js';
import { VIEWS, prodBoard, prodIds, prodView } from './logic.js';
import { guards } from './rules.js';

const NEEDED = ['work_order', 'production_plan', 'line_clearance', 'shift_log', 'process_validation', 'environment'];
export const routes = [
  ['GET', '/api/production', ({ e, user }) => { if (!NEEDED.every((t) => e.canRead(user, t))) throw new HttpError(403, 'Your role does not include this view.'); return prodBoard(e.makeCtx(user), { today: today(), types: TYPES, guards, brief: (r) => e.brief(user, r) }); }],
];
/** Adds the live state to a Production record. brief(id) makes a linked record known to the reader. */
export function extend(e, user, v, brief) {
  if (!VIEWS.includes(v.record.type)) return;
  v.prod = prodView(e.makeCtx(user), TYPES[v.record.type], v.record, guards); prodIds(v.prod).forEach(brief);
}
