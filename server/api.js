import { HttpError } from './util.js';
import { meta } from './modules/index.js';
import * as design from '../modules/design/api.js';
import * as qms from '../modules/qms/api.js';
import * as production from '../modules/production/api.js';
import * as qc from '../modules/qc/api.js';
import * as maintenance from '../modules/maintenance/api.js';
import * as purchase from '../modules/purchase/api.js';
import * as regulatory from '../modules/regulatory/api.js';
import * as stores from '../modules/stores/api.js';
import { samplingPlan, capability, AQLS } from '../shared/sampling.js';
import * as rep from './reports.js';
import { ACTIONS, CAPS } from './rbac.js';
import { TYPES } from './modules/index.js';

const sees = (e, user, type) => { if (!e.canRead(user, type)) throw new HttpError(403, 'Your role does not include this view.'); };
const adminOnly = (user) => { if (!user.admin) throw new HttpError(403, 'Administrators only.'); };
const auditOnly = (user) => { if (!user.caps.includes('audit') && !user.admin) throw new HttpError(403, 'Your role does not include the full audit trail.'); };

/** Route table: [method, pattern, handler({ e, user, params, query, body })]. Everything here needs a login. */
export const routes = [
  ['GET', '/api/meta', ({ e, user }) => ({ modules: meta().map((m) => ({ ...m, types: m.types.filter((t) => e.canRead(user, t.id) || e.canCreate(user, t.id)).map((t) => ({ ...t, canCreate: e.canCreate(user, t.id) })) })).filter((m) => m.types.length), settings: e.settings.get(), actions: ACTIONS, caps: CAPS, users: e.auth.list().map(({ id, name, active }) => ({ id, name, active })), me: user, aqls: AQLS, allModules: rep.modulesFor({ admin: true }) })],
  ['GET', '/api/home', ({ e, user }) => ({ work: rep.workList(e, user), kpis: rep.kpis(e).filter((k) => e.canRead(user, k.type)), counts: rep.moduleCounts(e, user), nc: e.canRead(user, 'nc') ? rep.pareto(e, 'nc', 'category') : null, complaints: e.canRead(user, 'complaint') ? rep.monthly(e, 'complaint', 'received') : null })],
  ...qms.routes, ...production.routes, ...qc.routes, ...maintenance.routes, ...purchase.routes, ...stores.routes, ...regulatory.routes,
  ...design.routes,
  ['GET', '/api/search', ({ e, user, query }) => e.search(user, query.q)],
  ['GET', '/api/clauses', ({ e, user }) => rep.clauseMatrix(e, user)],
  ['GET', '/api/skills', ({ e, user }) => { ['employee', 'training', 'course'].forEach((t) => sees(e, user, t)); return rep.skillMatrix(e); }],
  ['GET', '/api/risks', ({ e, user }) => !e.canRead(user, 'risk') ? [] : e.all('risk').filter((r) => !['void', 'superseded'].includes(r.status)).map((r) => ({ id: r.id, number: r.number, title: r.title, s: r.data.severity, p: r.data.probability, rs: r.data.r_severity, rp: r.data.r_probability }))],
  ['GET', '/api/records', ({ e, user, query }) => e.list(user, query)],
  ['POST', '/api/records/:type', ({ e, user, params, body }) => e.create(user, params.type, body.data ?? {})],
  ['GET', '/api/record/:id', ({ e, user, params }) => {
    const v = e.view(user, params.id), r = v.record, brief = (id) => { const x = e.get(id); v.refs[id] ??= e.brief(user, x); return id; };
    if (r.type === 'design_project') design.extend(e, user, v, brief);
    for (const m of [qms, production, qc, maintenance, purchase, stores, regulatory]) m.extend(e, user, v, brief);
    if (r.type === 'lot') {
      const f = rep.traceForward(e, r.id), walk = (n) => { brief(n.lot); if (n.source) brief(n.source); if (n.supplier) brief(n.supplier); n.item = e.brief(user, e.get(e.get(n.lot).data.item)); n.parts.forEach(walk); return n; };
      f.used.forEach((u) => { brief(u.work_order); u.lots.forEach(brief); }); f.shipments.forEach((s) => { brief(s.customer); brief(s.ref); brief(s.lot); });
      v.trace = { back: walk(rep.traceBack(e, r.id)), ...f };
      v.moves = e.db.all('SELECT id,qty,kind,ref_id,parent_id,at FROM moves WHERE lot_id=? ORDER BY id DESC LIMIT 200', r.id); v.moves.forEach((m) => brief(m.ref_id));
    }
    if (r.type === 'work_order') { v.issued = e.db.all("SELECT lot_id, -sum(qty) qty FROM moves WHERE parent_id=? AND kind IN ('issue','return to stock') GROUP BY lot_id HAVING abs(sum(qty))>0.0000001", r.id); v.issued.forEach((m) => { brief(m.lot_id); m.item = e.brief(user, e.get(e.get(m.lot_id).data.item)); }); }
    return v;
  }],
  ['PUT', '/api/record/:id', ({ e, user, params, body }) => e.update(user, params.id, body.data ?? {}, body.version)],
  ['POST', '/api/record/:id/do/:action', ({ e, user, params, body }) => e.transition(user, params.id, params.action, body)],
  ['POST', '/api/record/:id/tool/:tool', ({ e, user, params }) => e.runTool(user, params.id, params.tool)],
  ['GET', '/api/tools/aql', ({ query }) => samplingPlan(query.lot, query.aql, !!query.tight) ?? (() => { throw new HttpError(422, 'Enter a lot size and an AQL.'); })()],
  ['POST', '/api/tools/capability', ({ body }) => capability([].concat(body.values ?? []).slice(0, 10000), body.lsl ?? NaN, body.usl ?? NaN) ?? (() => { throw new HttpError(422, 'Enter at least two measurements.'); })()],
  ['GET', '/api/audit', ({ e, user, query }) => {
    auditOnly(user);
    const before = Number(query.before) || Number.MAX_SAFE_INTEGER;
    return e.db.all('SELECT a.id,a.at,a.user_name,a.record_id,a.action,a.detail,r.number,r.type FROM audit a LEFT JOIN records r ON r.id=a.record_id WHERE a.id<? ORDER BY a.id DESC LIMIT 200', before).map((a) => ({ ...a, detail: a.type && !user.admin && !e.canRead(user, a.type) || TYPES[a.type]?.restricted && !e.canRead(user, a.type) ? { restricted: true } : JSON.parse(a.detail) }));
  }],
  ['GET', '/api/audit/verify', ({ e, user }) => { auditOnly(user); return e.verifyAudit(); }],
  ['GET', '/api/roles', ({ e, user }) => { adminOnly(user); return e.rbac.list(); }],
  ['POST', '/api/roles', ({ e, user, body }) => { adminOnly(user); return e.rbac.save(user, 0, body); }],
  ['PUT', '/api/roles/:id', ({ e, user, params, body }) => { adminOnly(user); return e.rbac.save(user, Number(params.id), body); }],
  ['PUT', '/api/settings', ({ e, user, body }) => { if (!user.admin && !user.caps.includes('settings')) throw new HttpError(403, 'Your role cannot change the company defaults.'); return e.settings.set(user, body); }],
  ['GET', '/api/users', ({ e, user }) => { adminOnly(user); return e.auth.list(); }],
  ['POST', '/api/users', ({ e, user, body }) => { adminOnly(user); return e.auth.create(user, body); }],
  ['PUT', '/api/users/:id', ({ e, user, params, body }) => { adminOnly(user); return e.auth.update(user, Number(params.id), body); }],
].map(([method, path, fn]) => ({ method, path, fn, re: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }));
