// Regulatory: its own address and the live view on its records.
import { HttpError, today } from '../../server/util.js';
import { TYPES } from '../../server/modules/index.js';
import { VIEWS, regBoard, regIds, regView } from './logic.js';
import { guards } from './rules.js';

export const routes = [
  ['GET', '/api/regulatory', ({ e, user }) => { if (!VIEWS.every((t) => e.canRead(user, t))) throw new HttpError(403, 'Your role does not include this view.'); return regBoard(e.makeCtx(user), { today: today(), brief: (r) => e.brief(user, r) }); }],
];
export function extend(e, user, v, brief) {
  if (!VIEWS.includes(v.record.type)) return;
  v.reg = regView(e.makeCtx(user), TYPES[v.record.type], v.record, guards); regIds(v.reg).forEach(brief);
}
