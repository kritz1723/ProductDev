// Read-only views across departments. `c` is anything offering get/all/pointing/db.
import { sum, round, today, addDays } from './util.js';
import { MODULES, TYPES } from './modules/index.js';
import { CLAUSES } from './clauses.js';

export const RISK_HIGH = 10; // severity x probability at or above this needs a benefit-risk justification
const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
const isOpen = (r) => TYPES[r.type].flow.states[r.status].kind === 'open';

/* ---------- traceability ---------- */
const partyOf = (c, ref) => { const r = c.get(ref); if (r.type === 'dispatch') return c.get(r.data.order).data.customer; if (r.type === 'service_request') return c.get(r.data.unit).data.customer; };
const lotsMade = (c, wo) => c.all('lot').filter((l) => l.data.source === wo);
export function traceForward(c, lotId, seen = new Set()) {
  if (seen.has(lotId)) return { used: [], shipments: [] }; seen.add(lotId);
  const used = [], shipments = c.db.all("SELECT ref_id, -sum(qty) qty, min(at) at FROM moves WHERE lot_id=? AND kind IN ('dispatch','service') GROUP BY ref_id", lotId).map((m) => ({ lot: lotId, customer: partyOf(c, m.ref_id), ref: m.ref_id, qty: round(m.qty), date: m.at.slice(0, 10) }));
  for (const m of c.db.all("SELECT parent_id wo, -sum(qty) qty FROM moves WHERE lot_id=? AND kind IN ('issue','return to stock') GROUP BY parent_id", lotId)) if (m.qty > 0) {
    const lots = lotsMade(c, m.wo).map((l) => l.id); used.push({ work_order: m.wo, qty: round(m.qty), lots });
    for (const l of lots) { const f = traceForward(c, l, seen); shipments.push(...f.shipments); used.push(...f.used); }
  }
  return { used, shipments };
}
export function traceBack(c, lotId, depth = 0) {
  const lot = c.get(lotId), src = lot.data.source && c.get(lot.data.source), node = { lot: lotId, source: src?.id, parts: [] };
  if (src?.type === 'grn') node.supplier = c.get(src.data.po).data.supplier;
  if (src?.type === 'work_order' && depth < 20) for (const m of c.db.all("SELECT lot_id, -sum(qty) qty FROM moves WHERE parent_id=? AND kind IN ('issue','return to stock') GROUP BY lot_id", src.id)) if (m.qty > 0) node.parts.push({ ...traceBack(c, m.lot_id, depth + 1), qty: round(m.qty) });
  return node;
}

/* ---------- indicators ---------- */
export function kpis(c) {
  const t = today(), all = (x) => c.all(x), capas = all('capa'), ncs = all('nc').filter((r) => r.status !== 'void'), ins = all('inspection').filter((r) => ['accepted', 'rejected'].includes(r.status)), complaints = all('complaint').filter((r) => r.status !== 'void');
  const eq = all('equipment').filter((e) => e.status === 'active' && e.data.calibrate === 'Yes'), tr = all('training').filter((r) => r.status !== 'void'), wos = all('work_order').filter((w) => w.data.good !== undefined);
  const disp = all('dispatch').filter((d) => d.status === 'posted'), audits = all('audit').filter((a) => a.status !== 'void' && a.data.planned <= t);
  const shipped = -c.db.get("SELECT coalesce(sum(qty),0) q FROM moves WHERE kind='dispatch'").q, inc = ins.filter((i) => i.data.stage === 'Incoming');
  const k = (key, label, value, unit, target, dir, type) => ({ key, label, value, unit, target, type, ok: value === null ? null : dir === 'up' ? value >= target : value <= target });
  return [
    k('capa_overdue', 'CAPAs overdue', capas.filter((r) => isOpen(r) && r.data.due < t).length, '', 0, 'down', 'capa'),
    k('nc_open', 'Open nonconformities', ncs.filter(isOpen).length, '', 5, 'down', 'nc'),
    k('complaints', 'Complaints per 1,000 shipped', shipped ? Math.round(complaints.length / shipped * 10000) / 10 : null, '', 10, 'down', 'complaint'),
    k('yield', 'Production yield', pct(sum(wos, (w) => w.data.good), sum(wos, (w) => w.data.good + w.data.scrap)), '%', 97, 'up', 'work_order'),
    k('incoming', 'Incoming lots accepted', pct(inc.filter((i) => i.status === 'accepted').length, inc.length), '%', 95, 'up', 'inspection'),
    k('ontime', 'Dispatched on time', pct(disp.filter((d) => d.data.date <= c.get(d.data.order).data.due).length, disp.length), '%', 95, 'up', 'dispatch'),
    k('calibration', 'Instruments in calibration', pct(eq.filter((e) => e.data.cal_due >= t).length, eq.length), '%', 100, 'up', 'equipment'),
    k('training', 'Training completed', pct(tr.filter((r) => r.status === 'completed').length, tr.length), '%', 95, 'up', 'training'),
    k('audits', 'Audits held as planned', pct(audits.filter((a) => a.status !== 'draft').length, audits.length), '%', 100, 'up', 'audit'),
  ];
}
export function pareto(c, type, field) {
  const n = {}; for (const r of c.all(type)) if (r.status !== 'void' && r.data[field]) n[r.data[field]] = (n[r.data[field]] ?? 0) + 1;
  return Object.entries(n).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}
export function monthly(c, type, field, months = 6) {
  const t = today(), out = [];
  for (let i = months - 1; i >= 0; i--) { const d = new Date(`${t.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - i); out.push({ label: d.toISOString().slice(0, 7), value: 0 }); }
  for (const r of c.all(type)) if (r.status !== 'void') { const m = (r.data[field] ?? r.created_at).slice(0, 7), x = out.find((o) => o.label === m); if (x) x.value++; }
  return out;
}

/* ---------- compiled texts ---------- */
const say = (rows, name) => { const n = rows.length, o = rows.filter(isOpen); return `${n} ${name}; ${o.length} open.${o.length ? ` Open: ${o.slice(0, 10).map((r) => `${r.number} ${r.title}`).join('; ')}.` : ''}`; };
const live = (c, t) => c.all(t).filter((r) => !['void', 'superseded'].includes(r.status));
const kpi = (c, ...keys) => kpis(c).filter((k) => keys.includes(k.key)).map((k) => `${k.label}: ${k.value ?? 'no data'}${k.value === null ? '' : k.unit} (target ${k.target}${k.unit})`).join('. ');
export function mgmtInputs(c, r) {
  const prev = c.all('mgmt_review').filter((m) => m.id < r.id && m.status === 'approved').at(-1), since = prev?.data.held ?? '0000';
  const recent = (t) => live(c, t).filter((x) => x.created_at.slice(0, 10) >= since), std = live(c, 'requirement').filter((x) => x.status === 'approved');
  return {
    i_feedback: say(recent('feedback'), 'feedback records'), i_complaints: `${say(recent('complaint'), 'complaints')} ${kpi(c, 'complaints')}.`, i_reporting: say(recent('vigilance'), 'vigilance reports'),
    i_audits: say(recent('audit'), 'audits'), i_process: `${kpi(c, 'training', 'calibration', 'ontime', 'audits')}.`, i_product: `${kpi(c, 'yield', 'incoming')}. ${say(recent('nc'), 'nonconformities')}`,
    i_corrective: say(live(c, 'capa').filter((x) => x.data.kind === 'Corrective'), 'corrective actions'), i_preventive: say(live(c, 'capa').filter((x) => x.data.kind === 'Preventive'), 'preventive actions'),
    i_followup: prev ? say(c.pointing(prev.id, 'action_item', 'source'), `actions from ${prev.number}`) : 'This is the first review in the system.',
    i_changes: `${say(recent('change_request'), 'change requests')} ${say(recent('design_change'), 'design changes')}`, i_recommend: r.data.i_recommend ?? 'To be completed in the meeting.',
    i_regulatory: `${std.length} regulations and standards tracked; ${std.filter((x) => x.data.review_by < addDays(today(), 60)).length} due for an edition check within 60 days.`,
  };
}
export const analysisInputs = (c) => ({
  feedback: `${say(live(c, 'feedback'), 'feedback records')} ${say(live(c, 'complaint'), 'complaints')} ${kpi(c, 'complaints')}.`,
  product: `${kpi(c, 'yield', 'incoming')}. ${say(live(c, 'nc'), 'nonconformities')} By category: ${pareto(c, 'nc', 'category').map((p) => `${p.label} ${p.value}`).join(', ') || 'none'}.`,
  process: `${kpi(c, 'training', 'calibration', 'ontime')}.`, suppliers: c.all('supplier').filter((s) => s.status === 'approved').map((s) => `${s.title}: ${s.data.score ?? '–'} %`).join('; ') || 'No approved suppliers.',
  audits: say(live(c, 'audit'), 'audits'), service: say(live(c, 'service_request'), 'service visits'),
});

/* ---------- matrices ---------- */
export function clauseMatrix(e, user) {
  const n = Object.fromEntries(e.db.all('SELECT type, count(*) n FROM records GROUP BY type').map((r) => [r.type, r.n]));
  const docs = e.all('document', 'approved').filter(() => e.canRead(user, 'document'));
  return Object.entries(CLAUSES).map(([clause, label]) => ({ clause, label, types: Object.values(TYPES).filter((t) => t.clauses.includes(clause)).map((t) => ({ id: t.id, n: e.canRead(user, t.id) ? n[t.id] ?? 0 : null })), documents: docs.filter((d) => d.data.clauses?.includes(clause)).map((d) => e.brief(user, d)) }));
}
export function skillMatrix(c) {
  const courses = c.all('course', 'approved').map((r) => ({ id: r.id, title: r.title })), t = today();
  return { courses, rows: c.all('employee', 'active').map((emp) => {
    const trs = c.pointing(emp.id, 'training', 'employee'), need = c.get(emp.data.job).data.courses ?? [];
    return { id: emp.id, name: emp.title, cells: courses.map((k) => {
      const mine = trs.filter((r) => r.data.course === k.id), ok = mine.some((r) => r.status === 'completed' && !(r.data.expires < t));
      return ok ? 'competent' : mine.some((r) => r.status === 'completed') ? 'expired' : mine.some(isOpen) ? 'in training' : need.includes(k.id) ? 'missing' : '';
    }) };
  }) };
}
export function supplierCard(c, id) {
  const pos = c.pointing(id, 'purchase_order', 'supplier'), grns = pos.flatMap((p) => c.pointing(p.id, 'grn', 'po').filter((g) => g.status === 'posted'));
  const ins = grns.flatMap((g) => c.pointing(g.id, 'inspection', 'source')).filter((i) => ['accepted', 'rejected'].includes(i.status));
  return { orders: pos.length, receipts: grns.length, inspected: ins.length, quality: pct(ins.filter((i) => i.status === 'accepted').length, ins.length), delivery: pct(grns.filter((g) => g.data.date <= c.get(g.data.po).data.due).length, grns.length) };
}

/* ---------- personal work list ---------- */
export function workList(e, user) {
  const t = today(), soon = addDays(t, 30), sign = [], mine = [], due = [];
  const item = (r, date, why) => ({ ...e.brief(user, r), date, why });
  for (const ty of Object.values(TYPES)) {
    if (!e.canRead(user, ty.id)) continue;
    const mineDept = !!user.roles[ty.dept];
    for (const r of e.all(ty.id)) {
      const kind = ty.flow.states[r.status].kind, open = kind === 'open', date = ty.due && (!ty.dueStates || ty.dueStates.includes(r.status)) ? r.data[ty.due] : undefined, steps = ty.flow.transitions.filter((x) => x.from.includes(r.status));
      if (open && !ty.system) {
        if (e.isAssigned(user, r)) mine.push(item(r, date, ty.flow.states[r.status].label));
        // Forward signatures only; drafts belong to their author.
        const x = steps.find((s) => s.sign && !['reject', 'reopen'].includes(s.action));
        if (x && r.status !== ty.flow.initial && e.allowed(user, r, x) && !(x.independent && e.isAuthor(user, r))) sign.push(item(r, date, x.label));
        if (date && date < t && mineDept) due.push(item(r, date, `Overdue: ${ty.fields[ty.due].label.toLowerCase()}`));
      }
      const ex = ty.expiry && r.data[ty.expiry];
      if (ex && mineDept && ex <= soon && !['off', 'bad'].includes(kind) && !(ty.id === 'lot' && !r.data.qty) && (kind === 'done' || ty.system)) due.push(item(r, ex, `${ex < t ? 'Lapsed' : 'Coming up'}: ${ty.fields[ty.expiry].label.toLowerCase()}`));
    }
  }
  const by = (a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999');
  return { sign: sign.sort(by), mine: mine.sort(by), due: due.sort(by) };
}
export const moduleCounts = (e, user) => Object.fromEntries(MODULES.map((m) => [m.key, Object.fromEntries(Object.keys(m.types).filter((k) => e.canRead(user, k)).map((k) => { const rows = e.all(k); return [k, { total: rows.length, open: rows.filter(isOpen).length }]; }))]));

/* ---------- QMS home ---------- */
export const modulesFor = (user) => MODULES.map((m) => ({ key: m.key, name: m.name, types: Object.values(m.types).filter((t) => user.admin || user.can[t.id]).map((t) => ({ id: t.id, name: t.name, restricted: !!t.restricted })) }));
export function qmsBoard(e, user) {
  const t = today(), days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), by = (type, status) => e.all(type).filter((r) => r.status === status).length;
  const docs = e.all('document'), levels = TYPES.document.fields.level.options, soon = addDays(t, 60);
  const phases = ['draft', 'investigation', 'implementation', 'effectiveness', 'closed'], start = `${t.slice(0, 7)}-01`;
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 3 + i); return d.toISOString().slice(0, 7); });
  const audits = e.all('audit').filter((a) => a.status !== 'void');
  const covered = new Set(audits.filter((a) => ['reported', 'closed'].includes(a.status) && a.data.done >= addDays(t, -365)).flatMap((a) => a.data.clauses)), planned = new Set(audits.filter((a) => ['draft', 'active'].includes(a.status)).flatMap((a) => a.data.clauses));
  return {
    loop: [
      { label: 'Find', note: 'New reports to assess', n: by('nc', 'draft') + by('complaint', 'draft') + by('audit', 'active'), go: 't-complaint' }, { label: 'Decide', note: 'Awaiting disposition', n: by('nc', 'evaluation'), go: 't-nc' },
      { label: 'Investigate', note: 'Root cause open', n: by('capa', 'draft') + by('capa', 'investigation') + by('complaint', 'investigation'), go: 't-capa' }, { label: 'Fix', note: 'Actions running', n: by('capa', 'implementation') + by('nc', 'disposed'), go: 't-capa' },
      { label: 'Prove', note: 'Effectiveness checks', n: by('capa', 'effectiveness'), go: 't-capa' },
    ],
    documents: levels.map((level) => { const d = docs.filter((r) => r.data.level === level); return { level, effective: d.filter((r) => r.status === 'approved').length, drafts: d.filter((r) => ['draft', 'review'].includes(r.status)).length, due: d.filter((r) => r.status === 'approved' && r.data.review_by <= soon).length }; }),
    capas: e.all('capa').filter(isOpen).map((r) => ({ ...e.brief(user, r), phase: phases.indexOf(r.status), age: days(r.created_at.slice(0, 10), t), due: r.data.due, late: r.data.due < t, risk: r.data.risk })).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '')),
    months: months.map((m) => ({ month: m, audits: audits.filter((a) => a.data.planned.startsWith(m)).map((a) => ({ ...e.brief(user, a), done: ['reported', 'closed'].includes(a.status) })) })),
    clauses: Object.keys(CLAUSES).map((c) => ({ clause: c, label: CLAUSES[c], state: covered.has(c) ? 'audited' : planned.has(c) ? 'planned' : 'open' })),
    pareto: pareto(e, 'nc', 'category'),
  };
}
