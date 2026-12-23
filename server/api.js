import { HttpError } from './util.js';
import { meta } from './modules/index.js';
import { designStatus } from './rules.js';
import { samplingPlan, capability, AQLS } from './sampling.js';
import * as rep from './reports.js';

/** Route table: [method, pattern, handler({ e, user, params, query, body })]. Everything here needs a login. */
export const routes = [
  ['GET', '/api/meta', ({ e, user }) => ({ modules: meta().map((m) => ({ ...m, types: m.types.filter((t) => e.canRead(user, t.id)).map((t) => ({ ...t, canCreate: e.canCreate(user, t.id) })) })), users: e.auth.list().map(({ id, name, active }) => ({ id, name, active })), me: user, aqls: AQLS })],
  ['GET', '/api/home', ({ e, user }) => ({ work: rep.workList(e, user), kpis: rep.kpis(e), counts: rep.moduleCounts(e, user), nc: rep.pareto(e, 'nc', 'category'), complaints: rep.monthly(e, 'complaint', 'received') })],
  ['GET', '/api/search', ({ e, user, query }) => e.search(user, query.q)],
  ['GET', '/api/clauses', ({ e, user }) => rep.clauseMatrix(e, user)],
  ['GET', '/api/skills', ({ e }) => rep.skillMatrix(e)],
  ['GET', '/api/risks', ({ e }) => e.all('risk').filter((r) => !['void', 'superseded'].includes(r.status)).map((r) => ({ id: r.id, number: r.number, title: r.title, s: r.data.severity, p: r.data.probability, rs: r.data.r_severity, rp: r.data.r_probability }))],
  ['GET', '/api/records', ({ e, user, query }) => e.list(user, query)],
  ['POST', '/api/records/:type', ({ e, user, params, body }) => e.create(user, params.type, body.data ?? {})],
  ['GET', '/api/record/:id', ({ e, user, params }) => {
    const v = e.view(user, params.id), r = v.record, brief = (id) => { const x = e.get(id); v.refs[id] ??= e.brief(user, x); return id; };
    if (r.type === 'design_project') {
      const { gate, ...d } = designStatus(e, r.id); Object.values(d).flat().forEach((x) => typeof x === 'number' && brief(x));
      v.design = { ...d, blockers: gate(r.status) };
    }
    if (r.type === 'lot') {
      const f = rep.traceForward(e, r.id), walk = (n) => { brief(n.lot); if (n.source) brief(n.source); if (n.supplier) brief(n.supplier); n.item = e.brief(user, e.get(e.get(n.lot).data.item)); n.parts.forEach(walk); return n; };
      f.used.forEach((u) => { brief(u.work_order); u.lots.forEach(brief); }); f.shipments.forEach((s) => { brief(s.customer); brief(s.ref); brief(s.lot); });
      v.trace = { back: walk(rep.traceBack(e, r.id)), ...f };
      v.moves = e.db.all('SELECT qty,kind,ref_id,at FROM moves WHERE lot_id=? ORDER BY id DESC LIMIT 200', r.id); v.moves.forEach((m) => brief(m.ref_id));
    }
    if (r.type === 'work_order') { v.issued = e.db.all("SELECT lot_id, -sum(qty) qty FROM moves WHERE parent_id=? AND kind IN ('issue','return to stock') GROUP BY lot_id HAVING abs(sum(qty))>0.0000001", r.id); v.issued.forEach((m) => { brief(m.lot_id); m.item = e.brief(user, e.get(e.get(m.lot_id).data.item)); }); }
    if (r.type === 'supplier') v.card = rep.supplierCard(e, r.id);
    return v;
  }],
  ['PUT', '/api/record/:id', ({ e, user, params, body }) => e.update(user, params.id, body.data ?? {}, body.version)],
  ['POST', '/api/record/:id/do/:action', ({ e, user, params, body }) => e.transition(user, params.id, params.action, body)],
  ['POST', '/api/record/:id/tool/:tool', ({ e, user, params }) => e.runTool(user, params.id, params.tool)],
  ['GET', '/api/tools/aql', ({ query }) => samplingPlan(query.lot, query.aql) ?? (() => { throw new HttpError(422, 'Enter a lot size and an AQL.'); })()],
  ['POST', '/api/tools/capability', ({ body }) => capability([].concat(body.values ?? []).slice(0, 10000), body.lsl ?? NaN, body.usl ?? NaN) ?? (() => { throw new HttpError(422, 'Enter at least two measurements.'); })()],
  ['GET', '/api/audit', ({ e, user, query }) => {
    if (!e.has(user, 'qa', 'manager') && !user.admin) throw new HttpError(403, 'Only QA managers and administrators can read the full audit trail.');
    const before = Number(query.before) || Number.MAX_SAFE_INTEGER;
    return e.db.all('SELECT a.id,a.at,a.user_name,a.record_id,a.action,a.detail,r.number,r.type FROM audit a LEFT JOIN records r ON r.id=a.record_id WHERE a.id<? ORDER BY a.id DESC LIMIT 200', before).map((a) => ({ ...a, detail: a.type && !e.canRead(user, a.type) ? { restricted: true } : JSON.parse(a.detail) }));
  }],
  ['GET', '/api/audit/verify', ({ e, user }) => { if (!e.has(user, 'qa', 'manager') && !user.admin) throw new HttpError(403, 'Not allowed.'); return e.verifyAudit(); }],
  ['GET', '/api/users', ({ e, user }) => { if (!user.admin) throw new HttpError(403, 'Administrators only.'); return e.auth.list(); }],
  ['POST', '/api/users', ({ e, user, body }) => { if (!user.admin) throw new HttpError(403, 'Administrators only.'); return e.auth.create(user, body); }],
  ['PUT', '/api/users/:id', ({ e, user, params, body }) => { if (!user.admin) throw new HttpError(403, 'Administrators only.'); return e.auth.update(user, Number(params.id), body); }],
].map(([method, path, fn]) => ({ method, path, fn, re: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }));
