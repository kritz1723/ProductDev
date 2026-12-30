// Regulatory: deadlines, authorisations, the requirement list of a device in a market, and a dossier with its proof.
import { TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { KEY, fileRecords, regReport } from './logic.js';

const MAIN = { deadlines: ['registration', 'submission', 'vigilance'], licences: ['registration'], market: ['device', 'submission'], dossier: ['submission'] };
export function regFiles(e, { ctx, need, out, bundle }) {
  return (user, kind, id, key, format, body) => {
    const c = ctx({}), x = e.makeCtx(user), type = { market: 'device', dossier: 'submission' }[kind], r = type ? e.mustRead(user, id) : null; if (r && r.type !== type) throw new HttpError(404, 'Unknown report.');
    const all = (a) => MAIN[kind].every((t) => e.can(user, t, a)); need(format, all('P'), all('X'));
    const table = regReport(kind, x, { today: today(), state: c.stateLabel, typeName: (t) => TYPES[t].name, ref: (y) => e.brief(user, e.get(y)) }, r?.id, key), name = r ? `${r.number} ${kind === 'market' ? KEY[key] : 'dossier'}` : kind;
    if (format !== 'zip') return out(user, format, table, body, c, name);
    if (!r) throw new HttpError(422, 'Unknown file format.');
    return bundle(user, r, table, fileRecords(x, r, key, today()), `${name} ${r.title}`);
  };
}
