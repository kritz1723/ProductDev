// Design and Development: gates, traceability, risk and planning. Runs on the server and in the browser preview.
// `c` is anything offering get(id), all(type) and pointing(id, type, field).
export const RISK_HIGH = 10; // severity x probability at or above this needs a benefit-risk justification
export const RPN_HIGH = 100; // FMEA rows at or above this need an action
export const PHASES = [['planning', 'Planning'], ['inputs', 'Inputs'], ['outputs', 'Outputs'], ['verification', 'Verification'], ['validation', 'Validation'], ['transfer', 'Transfer']];
/** Everything that belongs to a project's design and development file, in reading order. */
export const FILE = [['user_need', 'needs'], ['design_input', 'inputs'], ['concept', 'concepts'], ['design_output', 'outputs'], ['software_file', 'software'], ['usability_file', 'usability'], ['prototype', 'prototypes'], ['risk_plan', 'riskPlans'], ['risk', 'risks'], ['fmea', 'fmeas'], ['risk_report', 'riskReports'], ['verification', 'verifications'], ['validation', 'validations'], ['design_review', 'reviews'], ['design_issue', 'issues'], ['design_task', 'tasks'], ['design_transfer', 'transfers']];
const OFF = ['void', 'superseded', 'obsolete', 'cancelled'], ok = (r) => ['approved', 'completed'].includes(r.status), openIssue = (r) => !['closed', 'deferred'].includes(r.status);
export const riskLevel = (s, p) => (!s || !p ? '' : s * p >= RISK_HIGH ? 'High' : s * p >= 5 ? 'Medium' : 'Low');

/** The live state of a project: every record by kind (ids), trace rows, gaps and what blocks each gate. */
export function designStatus(c, id) {
  const project = c.get(id), d = Object.fromEntries(FILE.map(([type, key]) => [key, c.pointing(id, type, 'project').filter((r) => !OFF.includes(r.status))]));
  const hit = (list, field, x) => list.filter((r) => ok(r) && (r.data[field] ?? []).includes(x.id)), ids = (l) => l.map((r) => r.id);
  const passed = (list, field, x) => { const l = hit(list, field, x); return l.length > 0 && l.at(-1).data.outcome === 'Pass'; };
  const trace = d.inputs.map((i) => ({ input: i.id, needs: i.data.needs ?? [], outputs: ids(hit(d.outputs, 'inputs', i)), verifications: ids(hit(d.verifications, 'inputs', i)), verified: passed(d.verifications, 'inputs', i), testing: ids(d.verifications.filter((r) => !ok(r) && (r.data.inputs ?? []).includes(i.id))), validations: [...new Set((i.data.needs ?? []).flatMap((n) => ids(hit(d.validations, 'needs', { id: n }))))], risks: ids(d.risks.filter((r) => (r.data.requirements ?? []).includes(i.id))) }));
  const needTrace = d.needs.map((n) => ({ need: n.id, inputs: ids(d.inputs.filter((i) => (i.data.needs ?? []).includes(n.id))), validations: ids(hit(d.validations, 'needs', n)), validated: passed(d.validations, 'needs', n) }));
  const label = (x) => { const r = c.get(x); return `${r.number} "${r.title}"`; };
  // A link that still points at a replaced revision has to be looked at again.
  const stale = [['inputs', 'needs'], ['outputs', 'inputs'], ['risks', 'requirements']].flatMap(([list, field]) => d[list].flatMap((r) => (r.data[field] ?? []).filter((x) => c.get(x).status === 'superseded').map((x) => ({ from: r.id, to: x }))));
  const retest = d.verifications.filter(ok).flatMap((v) => (v.data.outputs ?? []).filter((x) => c.get(x).status === 'superseded').map((x) => ({ from: v.id, to: x })));
  const drafts = (list) => list.filter((r) => !ok(r)).map((r) => `${r.number} is not approved yet`);
  const review = (phase) => { const r = d.reviews.filter((x) => x.data.phase === phase && ok(x)).at(-1); return r && r.data.decision !== 'Repeat review' && (r.data.issues ?? []).every((i) => i.closed === 'Yes') ? [] : [`${phase} design review must be approved with all issues closed`]; };
  const links = stale.map((s) => `${c.get(s.from).number} still points to ${c.get(s.to).number} rev ${c.get(s.to).rev}, which has been replaced`);
  const issues = d.issues.filter((r) => openIssue(r) && r.data.severity !== 'Minor').map((r) => `${r.data.severity} issue ${label(r.id)} is open`);
  const one = (list, name) => (list.some(ok) ? [] : [`${name} must be approved`]), noOutput = trace.filter((t) => !t.outputs.length).map((t) => `Design input ${label(t.input)} has no approved output`);
  const proven = () => [...drafts(d.inputs), ...drafts(d.outputs), ...noOutput, ...trace.filter((t) => !t.verified).map((t) => `Design input ${label(t.input)} has no passed verification`), ...links, ...drafts(d.fmeas), ...issues];
  const gates = {
    planning: () => [...one(d.riskPlans, 'Risk management plan'), ...review('Planning')],
    inputs: () => [...(d.needs.length ? [] : ['At least one user need is needed']), ...(d.inputs.length ? [] : ['At least one design input is needed']), ...drafts(d.needs), ...drafts(d.inputs), ...links, ...needTrace.filter((n) => !n.inputs.length).map((n) => `User need ${label(n.need)} has no design input`), ...(d.risks.length ? [] : ['Risk analysis has not started']), ...review('Inputs')],
    outputs: () => [...drafts(d.inputs), ...drafts(d.outputs), ...noOutput, ...links, ...review('Outputs')],
    verification: () => [...proven(), ...(project.data.software === 'Yes' ? one(d.software, 'Software file') : []), ...review('Verification')],
    validation: () => [...proven(), ...needTrace.filter((t) => !t.validated).map((t) => `User need ${label(t.need)} has no passed validation`), ...drafts(d.risks), ...(project.data.ui === 'Yes' ? one(d.usability, 'Usability file') : []), ...one(d.riskReports, 'Risk management report'), ...review('Validation')],
    transfer: () => [...issues, ...one(d.transfers, 'Design transfer record'), ...review('Transfer')],
  };
  const share = (list, f) => [list.filter(f).length, list.length];
  const cover = { linked: share(needTrace, (n) => n.inputs.length), outputs: share(trace, (t) => t.outputs.length), verified: share(trace, (t) => t.verified), validated: share(needTrace, (n) => n.validated), risks: share(d.risks, (r) => ok(r) && (riskLevel(r.data.r_severity, r.data.r_probability) !== 'High' || !!r.data.benefit_risk)) };
  return { ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, ids(v)])), trace, needTrace, stale, retest, cover, gate: (s) => gates[s]?.() ?? [] };
}

/** Phase bars and tasks of one project, with dates. */
export function plan(c, p, today) {
  const at = PHASES.findIndex(([k]) => k === p.status), done = p.status === 'closed', dates = [...(p.data.milestones ?? [])].filter((m) => m.planned).sort((a, b) => a.planned.localeCompare(b.planned)); let from = p.data.start ?? p.created_at.slice(0, 10);
  const phases = dates.map((m) => { const i = PHASES.findIndex(([, l]) => l === m.phase), x = { label: m.phase, from: from < m.planned ? from : m.planned, to: m.planned, state: done || i < at ? 'done' : i === at ? 'now' : '' }; x.late = x.state !== 'done' && p.status !== 'cancelled' && m.planned < today; from = m.planned; return x; });
  const tasks = c.pointing(p.id, 'design_task', 'project').filter((t) => t.status !== 'cancelled').map((t) => ({ id: t.id, label: t.title, number: t.number, owner: t.data.owner, from: t.data.start ?? t.data.due, to: t.data.due, state: t.status === 'done' ? 'done' : t.status === 'doing' ? 'now' : '', late: t.status !== 'done' && t.data.due < today })).sort((a, b) => a.from.localeCompare(b.from));
  return { phases, tasks };
}
const heat = (r) => ({ id: r.id, number: r.number, title: r.title, s: r.data.severity, p: r.data.probability, rs: r.data.r_severity, rp: r.data.r_probability });
export const projectView = (c, p, today) => { const { gate, ...d } = designStatus(c, p.id); return { ...d, blockers: gate(p.status), plan: plan(c, p, today), heat: d.risks.map((x) => heat(c.get(x))) }; };

/** The department's home: every running project, what blocks it, and the work around it. */
export function designBoard(c, today) {
  const lite = (r) => ({ id: r.id, type: r.type, number: r.number, rev: r.rev, title: r.title, status: r.status }), live = c.all('design_project').filter((p) => !['closed', 'cancelled'].includes(p.status));
  return {
    projects: live.map((p) => { const v = projectView(c, p, today), open = v.issues.map(c.get).filter(openIssue); return { ...lite(p), phase: PHASES.findIndex(([k]) => k === p.status), owner: p.data.owner, target: p.data.target, late: !!p.data.target && p.data.target < today, blockers: v.blockers.slice(0, 4), more: Math.max(0, v.blockers.length - 4), cover: v.cover, plan: v.plan, issues: open.length }; }),
    done: c.all('design_project').filter((p) => p.status === 'closed').map(lite),
    heat: live.flatMap((p) => c.pointing(p.id, 'risk', 'project')).filter((r) => !OFF.includes(r.status)).map(heat),
    issues: c.all('design_issue').filter(openIssue).map((r) => ({ ...lite(r), severity: r.data.severity, project: lite(c.get(r.data.project)) })).sort((a, b) => 'CMm'.indexOf(a.severity === 'Minor' ? 'm' : a.severity[0]) - 'CMm'.indexOf(b.severity === 'Minor' ? 'm' : b.severity[0])),
    changes: c.all('design_change').filter((r) => ['draft', 'review'].includes(r.status)).map((r) => ({ ...lite(r), significance: r.data.significance })),
  };
}

/** Where the proof of one design input stands. */
export const verdict = (t) => (t.verified ? 'Passed' : t.testing.length ? 'In test' : t.verifications.length ? 'Failed' : 'Not tested');

/* ---------- printable tables ---------- */
/** ref(id) gives { number, rev, title, status } as the reader may see it; state(r) its status label. */
export function designReport(kind, project, d, { ref, state, typeName, data }) {
  const name = (id) => { const r = ref(id); return r ? `${r.number}${r.rev > 1 ? ` r${r.rev}` : ''} ${r.title}` : `#${id}`; }, many = (l) => (l.length ? l.map(name).join('\n') : 'Missing'), head = `${project.number} ${project.title}`;
  if (kind === 'trace') return { title: `Trace matrix: ${project.title}`, number: project.number, note: `${head}. ${d.cover.verified[0]} of ${d.cover.verified[1]} design inputs verified, ${d.cover.validated[0]} of ${d.cover.validated[1]} user needs validated.`,
    rows: [['User needs', 'Design input', 'Design outputs', 'Verification', 'Verified', 'Validation', 'Controls risk'], ...d.trace.map((t) => [many(t.needs), name(t.input), many(t.outputs), many([...t.verifications, ...t.testing]), verdict(t), many(t.validations), t.risks.map(name).join('\n')]), ...d.needTrace.filter((n) => !n.inputs.length).map((n) => [name(n.need), 'Missing', '', '', 'Not tested', many(n.validations), ''])] };
  if (kind === 'risks') return { title: `Risk register: ${project.title}`, number: project.number, note: `${head}. Risk = severity × probability; ${RISK_HIGH} or more is high.`,
    rows: [['Risk', 'Hazardous situation', 'Harm', 'S', 'P', 'Initial', 'Control', 'S after', 'P after', 'Residual', 'Status'], ...d.risks.map((id) => { const r = ref(id), x = data(id) ?? {}; return [name(id), x.situation ?? '', x.harm ?? '', x.severity ?? '', x.probability ?? '', riskLevel(x.severity, x.probability), x.control ?? '', x.r_severity ?? '', x.r_probability ?? '', riskLevel(x.r_severity, x.r_probability), r ? state(r) : '']; })] };
  if (kind === 'file') return { title: `Design file index: ${project.title}`, number: project.number, note: `${head}. Every record in the design and development file.`, rows: [['Section', 'Number', 'Revision', 'Title', 'Status'], ...[['design_project', [project.id]], ...FILE.map(([t, k]) => [t, d[k]])].flatMap(([t, l]) => l.map(ref).filter(Boolean).map((r) => [typeName(t), r.number, r.rev, r.title, state(r)]))] };
}

/* ---------- many records from one table ---------- */
export const MANY = { user_need: ['title', 'rationale', 'user_group'], design_input: ['title', 'kind', 'criteria', 'needs', 'source'], risk: ['hazard', 'analysis', 'sequence', 'situation', 'harm', 'severity', 'probability'], design_task: ['title', 'phase', 'owner', 'start', 'due'] };
/** Turns table rows (first row = column names) into record data. find: number -> id within the project. users: [{ id, name }]. */
export function parseMany(type, keys, cells, { find, users }) {
  const problems = [], fields = Object.fromEntries(Object.values(type.sections).flat().map((f) => [f.key, f])), text = (v) => String(v ?? '').trim(), same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase();
  if (!Array.isArray(cells) || !cells.length || cells.length > 501 || cells.some((r) => !Array.isArray(r) || r.length > 40)) return { rows: [], problems: ['Send up to 500 rows with a heading row'] };
  const cols = cells[0].map((l) => keys.find((k) => same(fields[k].label, l)));
  cells[0].forEach((l, i) => { if (text(l) && !cols[i]) problems.push(`Column "${text(l)}" is not known. Use: ${keys.map((k) => fields[k].label).join(', ')}`); else if (cols[i] && cols.indexOf(cols[i]) !== i) problems.push(`Column "${text(l)}" appears twice`); });
  for (const k of keys) if (fields[k].req && !cols.includes(k)) problems.push(`Column "${fields[k].label}" is missing`);
  const rows = []; cells.slice(1).forEach((r, n) => {
    if (r.every((v) => !text(v))) return; const out = {}, at = `Row ${n + 2}`;
    cols.forEach((k, i) => {
      if (!k || !text(r[i])) return; const f = fields[k], v = text(r[i]);
      if (f.type === 'select') { const o = f.options.find((x) => same(x.label ?? x, v) || same(x.value ?? x, v)); if (o === undefined) problems.push(`${at}, ${f.label}: "${v}" is not one of ${f.options.map((x) => x.label ?? x).join(', ')}`); else out[k] = o.value ?? o; }
      else if (f.type === 'user') { const u = users.find((x) => same(x.name, v)); if (!u) problems.push(`${at}, ${f.label}: no user is called "${v}"`); else out[k] = u.id; }
      else if (f.type === 'ref') { const list = v.split(/[\s,;]+/).filter(Boolean).map((x) => { const id = find(x); if (!id) problems.push(`${at}, ${f.label}: ${x} is not in this project`); return id; }).filter(Boolean); out[k] = f.many ? list : list[0]; }
      else out[k] = f.type === 'number' ? Number(v) : v;
    });
    for (const k of keys) if (fields[k].req && out[k] === undefined && cols.includes(k) && !problems.some((p) => p.startsWith(`${at}, ${fields[k].label}`))) problems.push(`${at}, ${fields[k].label}: is required`);
    rows.push(out);
  });
  if (!rows.length && !problems.length) problems.push('Fill in at least one row'); return { rows, problems };
}

/* ---------- calculated fields ---------- */
const put = (d, k, v) => { if (Number.isFinite(v)) d[k] = Math.round(v * 100) / 100; else delete d[k]; };
export const designDerive = {
  risk(d) { put(d, 'score', d.severity * d.probability); put(d, 'rpn', d.severity * d.probability * d.detection); put(d, 'r_score', d.r_severity * d.r_probability); },
  fmea(d) { let top = 0; for (const r of d.rows ?? []) { put(r, 'rpn', r.s * r.o * r.d); put(r, 'rpn2', r.s2 * r.o2 * r.d2); top = Math.max(top, r.rpn2 ?? r.rpn ?? 0); } put(d, 'top', top || NaN); },
  concept(d) { const w = (d.criteria ?? []).reduce((n, r) => n + (r.weight ?? 0), 0); for (const k of 'abc') { const rows = d.criteria ?? []; put(d, `total_${k}`, w && d[`name_${k}`] && rows.every((r) => r[k] !== undefined) ? rows.reduce((n, r) => n + r.weight * r[k], 0) / w : NaN); } },
};

/* ---------- design tools ---------- */
/** Smallest sample that shows `reliability` with `confidence` when at most `failures` units fail (exact binomial). */
export function sampleSize(confidence, reliability, failures = 0) {
  if (!(confidence > 0 && confidence < 1 && reliability > 0 && reliability < 1) || !Number.isInteger(failures) || failures < 0 || failures > 20) return null;
  const tail = (n) => { let term = n * Math.log(reliability), total = Math.exp(term); for (let k = 1; k <= failures; k++) { term += Math.log((n - k + 1) / k) + Math.log((1 - reliability) / reliability); total += Math.exp(term); } return total; };
  let lo = failures + 1, hi = lo; while (tail(hi) > 1 - confidence + 1e-12) { hi *= 2; if (hi > 1e7) return null; }
  while (lo < hi) { const mid = (lo + hi) >> 1; if (tail(mid) <= 1 - confidence + 1e-12) hi = mid; else lo = mid + 1; } return lo;
}
/** parts: [{ nominal, tol }]; a negative nominal subtracts from the chain. */
export function toleranceStack(parts) { if (!parts.length || parts.some((p) => !Number.isFinite(p.nominal) || !(p.tol >= 0))) return null; return { nominal: parts.reduce((s, p) => s + p.nominal, 0), worst: parts.reduce((s, p) => s + p.tol, 0), rss: Math.sqrt(parts.reduce((s, p) => s + p.tol ** 2, 0)) }; }
