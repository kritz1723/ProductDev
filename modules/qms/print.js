// QMS: master document list, CAPA status, audit cover, and the complete file of one case.
import { CLAUSES } from '../../server/clauses.js';
import { MODULES, TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { caseRecords, qmsReport } from './logic.js';

const MAIN = { documents: 'document', capas: 'capa', audits: 'audit' }, CASES = ['nc', 'complaint', 'capa', 'audit'];
export function qmsFiles(e, { ctx, need, out, bundle }) {
  return (user, kind, id, format, body) => {
    const c = ctx({}), r = kind === 'case' ? e.mustRead(user, id) : null; if (r && !CASES.includes(r.type)) throw new HttpError(404, 'Unknown report.');
    const main = r?.type ?? MAIN[kind]; need(format, e.can(user, main, 'P'), e.can(user, main, 'X'));
    const table = qmsReport(kind, e, { today: today(), clauses: CLAUSES, since: (x) => e.db.get("SELECT max(at) at FROM signatures WHERE record_id=? AND to_status='approved'", x.id)?.at, state: c.stateLabel, dept: (k) => MODULES.find((m) => m.key === k)?.name ?? '', user: (x) => c.users[x]?.name ?? '', typeName: (t) => TYPES[t].name, ref: (x) => e.brief(user, e.get(x)) }, r?.id);
    if (format !== 'zip') return out(user, format, table, body, c, r ? `case of ${r.number}` : kind);
    if (!r) throw new HttpError(422, 'Unknown file format.');
    return bundle(user, r, table, caseRecords(e, r.id), `${r.number} case file ${r.title}`);
  };
}
