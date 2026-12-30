// Purchase: approved suppliers, open orders, performance, and the complete file of one supplier.
import { TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { purReport, supplierRecords } from './logic.js';

const MAIN = { approved: ['supplier', 'quality_agreement'], orders: ['purchase_order', 'supplier'], performance: ['supplier', 'purchase_order'], supplier: ['supplier'] };
export function purFiles(e, { ctx, need, out, bundle }) {
  return (user, kind, id, format, body) => {
    const c = ctx({}), r = kind === 'supplier' ? e.mustRead(user, id) : null; if (r && r.type !== 'supplier') throw new HttpError(404, 'Unknown report.');
    const all = (a) => MAIN[kind].every((t) => e.can(user, t, a)); need(format, all('P'), all('X'));
    const table = purReport(kind, e.makeCtx(user), { today: today(), state: c.stateLabel, typeName: (t) => TYPES[t].name, ref: (x) => e.brief(user, e.get(x)) }, r?.id);
    if (format !== 'zip') return out(user, format, table, body, c, r ? `file of ${r.number}` : kind);
    if (!r) throw new HttpError(422, 'Unknown file format.');
    return bundle(user, r, table, supplierRecords(e, r.id), `${r.number} supplier file ${r.title}`);
  };
}
