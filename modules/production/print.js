// Production: open orders, yield, and the complete batch record of one lot.
import { TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { batchRecords, prodReport } from './logic.js';

export function prodFiles(e, { ctx, need, out, bundle }) {
  return (user, kind, id, format, body) => {
    const c = ctx({}), r = kind === 'batch' ? e.mustRead(user, id) : null; if (r && r.type !== 'work_order') throw new HttpError(404, 'Unknown report.');
    need(format, e.can(user, 'work_order', 'P'), e.can(user, 'work_order', 'X'));
    const table = prodReport(kind, e.makeCtx(user), { today: today(), state: c.stateLabel, typeName: (t) => TYPES[t].name, ref: (x) => e.brief(user, e.get(x)) }, r?.id);
    if (format !== 'zip') return out(user, format, table, body, c, r ? `batch record of ${r.number}` : kind);
    if (!r) throw new HttpError(422, 'Unknown file format.');
    return bundle(user, r, table, batchRecords(e, r.id), `${r.number} batch record ${r.data.lot_no}`);
  };
}
