// Stores: stock list, reorder levels, the stock card of an item, and the complete file of one lot.
import { TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { lotRecords, storesReport } from './logic.js';

const MAIN = { stock: ['lot', 'item'], levels: ['item', 'lot', 'purchase_order'], item: ['item', 'lot'], lot: ['lot'] };
export function storesFiles(e, { ctx, need, out, bundle }) {
  return (user, kind, id, format, body) => {
    const c = ctx({}), r = id ? e.mustRead(user, id) : null; if (r && r.type !== kind) throw new HttpError(404, 'Unknown report.');
    const all = (a) => MAIN[kind].every((t) => e.can(user, t, a)); need(format, all('P'), all('X'));
    const table = storesReport(kind, e.makeCtx(user), { today: today(), state: c.stateLabel, typeName: (t) => TYPES[t].name, ref: (x) => e.brief(user, e.get(x)) }, r?.id);
    if (format !== 'zip') return out(user, format, table, body, c, r ? `${kind === 'lot' ? 'file' : 'stock card'} of ${r.number}` : kind);
    if (kind !== 'lot') throw new HttpError(422, 'Unknown file format.');
    return bundle(user, r, table, lotRecords(e, r.id), `${r.number} lot file ${r.data.lot_no}`);
  };
}
