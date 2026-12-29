// Maintenance and calibration: due list, reliability, and the complete file of one piece of equipment.
import { TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { equipmentRecords, mntReport } from './logic.js';

const MAIN = { due: ['equipment', 'maintenance_order', 'facility'], reliability: ['equipment', 'maintenance_order'], equipment: ['equipment'] };
export function mntFiles(e, { ctx, need, out, bundle }) {
  return (user, kind, id, format, body) => {
    const c = ctx({}), r = kind === 'equipment' ? e.mustRead(user, id) : null; if (r && r.type !== 'equipment') throw new HttpError(404, 'Unknown report.');
    const all = (a) => MAIN[kind].every((t) => e.can(user, t, a)); need(format, all('P'), all('X'));
    const table = mntReport(kind, e.makeCtx(user), { today: today(), state: c.stateLabel, typeName: (t) => TYPES[t].name, ref: (x) => e.brief(user, e.get(x)) }, r?.id);
    if (format !== 'zip') return out(user, format, table, body, c, r ? `file of ${r.number}` : kind);
    if (!r) throw new HttpError(422, 'Unknown file format.');
    return bundle(user, r, table, equipmentRecords(e, r.id), `${r.number} equipment file ${r.title}`);
  };
}
