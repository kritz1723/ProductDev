// Quality Control: its own addresses and the live view on its records.
import { HttpError, today } from '../../server/util.js';
import { TYPES } from '../../server/modules/index.js';
import { VIEWS, qcBoard, qcIds, qcView } from './logic.js';
import { guards } from './rules.js';

const NEEDED = ['inspection', 'process_check', 'retest', 'inspection_plan', 'retained_sample', 'certificate', 'test_method'];
export const routes = [
  ['GET', '/api/qc', ({ e, user }) => { if (!NEEDED.every((t) => e.canRead(user, t))) throw new HttpError(403, 'Your role does not include this view.'); return qcBoard(e.makeCtx(user), { today: today(), brief: (r) => e.brief(user, r) }); }],
];
export function extend(e, user, v, brief) {
  if (!VIEWS.includes(v.record.type)) return;
  v.qc = qcView(e.makeCtx(user), TYPES[v.record.type], v.record, guards); qcIds(v.qc).forEach(brief);
}
