// Stores: its own address and the live view on its records.
import { HttpError, today } from '../../server/util.js';
import { TYPES } from '../../server/modules/index.js';
import { VIEWS, storesBoard, storesIds, storesView } from './logic.js';
import { guards } from './rules.js';

export const routes = [
  ['GET', '/api/stores', ({ e, user }) => { if (!VIEWS.every((t) => e.canRead(user, t))) throw new HttpError(403, 'Your role does not include this view.'); return storesBoard(e.makeCtx(user), { today: today(), brief: (r) => e.brief(user, r) }); }],
];
export function extend(e, user, v, brief) {
  if (!VIEWS.includes(v.record.type)) return;
  v.stores = storesView(e.makeCtx(user), TYPES[v.record.type], v.record, guards); storesIds(v.stores).forEach(brief);
}
