// Quality Control: results, capability and measuring equipment as printable lists.
import { today } from '../../server/util.js';
import { qcReport } from './logic.js';

const MAIN = { results: ['inspection', 'process_check'], capability: ['inspection', 'process_check'], instruments: ['equipment'] };
export function qcFiles(e, { ctx, need, out }) {
  return (user, kind, _id, format, body) => {
    const c = ctx({}), all = (a) => MAIN[kind].every((t) => e.can(user, t, a)); need(format, all('P'), all('X'));
    return out(user, format, qcReport(kind, e.makeCtx(user), { today: today(), state: c.stateLabel, ref: (x) => e.brief(user, e.get(x)) }), body, c, kind);
  };
}
