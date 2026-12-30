// Quality Control: what a lot may be used for, what stops a decision, and what follows from it. The guards also run in the browser demo.
import { conceded, instrumentProblem, openNc, past, raiseNc } from '../../shared/checks.js';
import { gaugeStudy, judge, levelOf, sampleFor } from './logic.js';

export const derive = {
  inspection(d) { judge(d.tests); }, process_check(d) { judge(d.tests); },
  test_method(d) { const s = d.kind === 'Gauge R&R' && d.readings?.length ? gaugeStudy(d.readings) : null; if (!s) { delete d.ndc; return; } for (const k of ['grr', 'ndc']) if (s[k] === undefined) delete d[k]; else d[k] = s[k]; },
};
/** The single place that decides what status a lot may have. */
export function settleLot(c, id, note) {
  const lot = c.get(id);
  const recalled = c.pointing(id, 'recall', 'lots').some((r) => r.status === 'active');
  const status = (() => {
    if (recalled || openNc(c, id).some((n) => n.data.lot === id) || c.pointing(id, 'excursion').some((x) => ['draft', 'review'].includes(x.status))) return 'hold';
    const ins = c.pointing(id, 'inspection', 'lot').filter((i) => i.status !== 'void');
    if (!ins.length || ins.some((i) => i.status === 'draft')) return 'quarantine';
    const last = ins.at(-1); if (last.status === 'rejected' && !conceded(c, last.id)) return 'rejected';
    const src = lot.data.source && c.get(lot.data.source);
    if (src?.type === 'work_order' && src.status !== 'closed') return src.status === 'rejected' ? 'rejected' : 'quarantine';
    return 'released';
  })();
  return c.setStatus(id, status, note);
}
const blank = (plan) => plan?.data.characteristics.map(({ characteristic, spec, min, max }) => ({ characteristic, spec, min, max }));
const currentPlans = (c, item, stage) => c.pointing(item, 'inspection_plan', 'item').filter((p) => p.status === 'approved' && p.data.stage === stage);
export function openInspection(c, lotId, stage, source) {
  const lot = c.get(lotId), planStage = stage === 'Re-inspection' ? (c.get(lot.data.source ?? lotId).type === 'work_order' ? 'Final' : 'Incoming') : stage;
  const plan = currentPlans(c, lot.data.item, planStage).at(-1), qty = lot.data.qty ?? 0, level = plan?.data.sampling.startsWith('AQL') ? levelOf(c, lot, planStage) : undefined, s = plan && sampleFor(plan, qty, level !== 'Normal');
  return c.create('inspection', {
    stage, lot: lotId, source, plan: plan?.id, sample: s?.sample, severity: level === 'Stop' ? 'Tightened' : level, sampling: s && `${plan.data.sampling.replace(/normal/, level === 'Normal' ? 'normal' : 'tightened')}: inspect ${s.sample} of ${qty}, accept on ${s.accept} defective`, tests: blank(plan),
    ...(level === 'Stop' && { notes: 'Five lots were rejected under tightened inspection. ISO 2859-1 asks to stop accepting lots until the supplier or process has improved.' }),
  }, { note: `For ${c.get(source).number}` });
}
/** Opens the checks that the plans ask for while a batch is made. */
export function openChecks(c, wo) {
  const bom = c.get(wo.data.bom);
  for (const plan of currentPlans(c, bom.data.item, 'In-process')) {
    const s = sampleFor(plan, wo.data.qty), step = bom.data.route.find((x) => x.step === plan.data.step);
    c.create('process_check', { name: step ? `After step ${step.step}, ${step.operation}` : 'During production', work_order: wo.id, kind: 'In-process', step: step?.step, plan: plan.id, sample: s.sample, sampling: `${plan.data.sampling}: inspect ${s.sample} of ${wo.data.qty}, accept on ${s.accept} defective`, tests: blank(plan) }, { note: `Opened by ${wo.number}` });
  }
}

const accept = (amount, blocked) => (c, r, fail) => {
  const d = r.data, plan = d.plan && c.get(d.plan); if (past(c.today, d.date)) fail('Inspection date is in the future');
  for (const t of d.tests) { if (!t.result) fail(`${t.characteristic}: no result`); else if (t.result !== 'Pass') fail(`${t.characteristic} failed: reject the ${blocked}`); if (t.instrument) { const p = instrumentProblem(c, t.instrument, d.date); if (p) fail(p); } }
  if (plan) {
    for (const x of plan.data.characteristics) {
      const t = d.tests.find((y) => y.characteristic === x.characteristic); if (!t) fail(`${x.characteristic} was not tested`);
      else if (t.min !== x.min || t.max !== x.max) fail(`${x.characteristic}: the limits differ from the plan`);
    }
    const s = sampleFor(plan, amount(c, d), d.severity === 'Tightened'); if (d.sample < s.sample) fail(`Sample must be at least ${s.sample}`); if (d.defects > s.accept) fail(`${d.defects} defective units, the plan accepts ${s.accept}`);
  } else if (d.defects > 0) fail('Defective units found and no plan allows any');
};
const proven = (c, id) => c.pointing(id, 'retest', 'result').some((x) => x.status === 'approved' && x.data.outcome === 'Measurement error proven');
/** A failed result cannot be set aside and measured again until it is good. */
const voiding = (c, r, fail) => { if ((r.data.tests ?? []).some((t) => t.result === 'Fail') && !proven(c, r.id)) fail('A result failed: a failed result investigation has to prove a measurement error first'); };
export const guards = {
  'inspection_plan.submit': (c, r, fail) => {
    const d = r.data; if (d.sampling.startsWith('AQL') && !d.aql) fail('Choose an AQL'); if (d.sampling === 'Fixed sample' && !d.fixed) fail('Enter the fixed sample size');
    for (const x of d.characteristics) if (x.min !== undefined && x.max !== undefined && x.min > x.max) fail(`${x.characteristic}: the lower limit is above the upper limit`);
  },
  'inspection.accept': accept((c, d) => c.get(d.lot).data.qty ?? 1, 'lot'), 'process_check.accept': accept((c, d) => c.get(d.work_order).data.qty, 'check'), 'inspection.void': voiding, 'process_check.void': voiding,
  'retest.submit': (c, r, fail) => { const d = r.data; if (d.outcome === 'Measurement error proven' && !['c_instrument', 'c_sample', 'c_method', 'c_person', 'c_record'].some((k) => d[k] === 'No')) fail('Every check is answered "Yes", so no measurement error is shown'); },
  'certificate.issue': (c, r, fail) => { const l = c.get(r.data.lot); if (l.status !== 'released') fail(`Lot ${l.data.lot_no} is not released`); if (r.data.results.some((x) => /^fail$/i.test(x.found))) fail('A result on the certificate is a failure'); },
  'retained_sample.keep': (c, r, fail) => { const l = c.get(r.data.lot); if (r.data.qty > (l.data.qty ?? 0)) fail(`Lot ${l.data.lot_no} has only ${l.data.qty ?? 0} on hand`); if (r.data.keep_until <= r.data.taken) fail('The end of the keeping time has to be later than the sampling date'); if (l.data.expiry && r.data.keep_until < l.data.expiry) fail(`Keep the sample at least until the lot expires on ${l.data.expiry}`); },
  'test_method.submit': (c, r, fail) => {
    const d = r.data, s = d.kind === 'Gauge R&R' && d.readings?.length ? gaugeStudy(d.readings) : null; if (s?.problem) fail(s.problem); if (d.kind === 'Gauge R&R' && d.grr === undefined) fail('Enter the readings or the calculated GRR');
    if (d.kind === 'Gauge R&R' && d.outcome === 'Pass' && d.grr > 30) fail(`GRR is ${d.grr} %. Above 30 % the method cannot pass`); if (d.kind === 'Gauge R&R' && d.outcome === 'Pass' && d.grr > 10 && d.grr <= 30 && !d.why) fail(`GRR is ${d.grr} %. Between 10 and 30 % say why it is acceptable`);
  },
};

export const effects = {
  'inspection.accept': (c, r) => settleLot(c, r.data.lot, `Inspection ${r.number} accepted`),
  'inspection.reject': (c, r, comment) => {
    raiseNc(c, { title: `Failed ${r.data.stage.toLowerCase()} inspection: ${c.get(r.data.lot).title}`, origin: r.data.stage === 'Incoming' ? 'Incoming' : 'Final', lot: r.data.lot, source: r.id, description: comment });
    settleLot(c, r.data.lot, `Inspection ${r.number} rejected`);
  },
  'inspection.void': (c, r) => { if (proven(c, r.id)) openInspection(c, r.data.lot, r.data.stage, r.data.source ?? r.data.lot); settleLot(c, r.data.lot, `Inspection ${r.number} voided`); },
  'process_check.reject': (c, r, comment) => { raiseNc(c, { title: `Failed check: ${r.title}`, origin: 'In-process', source: r.id, description: comment, containment: 'Units on the line set aside. The batch cannot be completed until this is settled.' }); },
  'process_check.void': (c, r) => { if (proven(c, r.id)) c.create('process_check', { name: r.data.name, work_order: r.data.work_order, kind: r.data.kind, step: r.data.step, plan: r.data.plan, sample: r.data.sample, sampling: r.data.sampling, tests: r.data.tests.map(({ characteristic, spec, min, max }) => ({ characteristic, spec, min, max })) }, { note: `Repeats ${r.number}` }); },
  'retained_sample.keep': (c, r) => { c.move(r.data.lot, -r.data.qty, 'retained sample', r.id); },
};
export const tools = {
  'certificate.results': (c, r) => {
    const lot = c.get(r.data.lot), it = c.get(lot.data.item), wo = c.get(lot.data.source), last = c.pointing(lot.id, 'inspection', 'lot').filter((i) => i.status === 'accepted').at(-1);
    return { made: wo.data.made, expiry: lot.data.expiry, statement: r.data.statement || '', ...(last && { results: last.data.tests.map((t) => ({ characteristic: t.characteristic, spec: t.spec, found: t.measured && t.min === undefined && t.max === undefined ? t.result : range(t.measured) })) }), ...(!r.data.statement && { statement: `We certify that lot ${lot.data.lot_no} of ${it.title} was made, inspected and released under our quality system and meets its specification.` }) };
  },
};
/** Several readings as their range. */
const range = (m) => { const l = String(m ?? '').trim().split(/[\s;]+/).map(Number); return l.length > 1 && l.every(Number.isFinite) ? `${Math.min(...l)} to ${Math.max(...l)} (${l.length} readings)` : String(m ?? 'Pass'); };
