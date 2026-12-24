// Design and Development: what stops a step, and what follows from it.
import { empty } from '../../server/util.js';
import { RISK_HIGH, RPN_HIGH, designDerive, designStatus, riskLevel } from './logic.js';

export const derive = designDerive;
const yes = (v) => v === 'Yes';
const gate = (c, r, fail) => designStatus(c, r.id).gate(r.status).forEach(fail);
const refsApproved = (keys) => (c, r, fail) => { for (const k of keys) for (const id of r.data[k] ?? []) { const x = c.get(id); if (x.status !== 'approved') fail(`${x.number} must be approved and current`); } };
const allYes = (keys) => (c, r, fail) => { for (const k of keys) if (r.data[k] === 'No') fail(`A check is answered "No": resolve it first (${k.replace(/^[a-z]_/, '')})`); };

export const guards = {
  'design_project.to_inputs': gate, 'design_project.to_outputs': gate, 'design_project.to_verification': gate, 'design_project.to_validation': gate, 'design_project.to_transfer': gate, 'design_project.close': gate,
  'design_output.submit': refsApproved(['inputs']), 'verification.submit_protocol': refsApproved(['inputs', 'outputs']), 'validation.submit_protocol': refsApproved(['needs']), 'verification.submit': refsApproved(['inputs', 'outputs']), 'validation.submit': refsApproved(['needs']),
  'design_input.submit': refsApproved(['needs']),
  'design_task.start': (c, r, fail) => { for (const id of r.data.after ?? []) { const x = c.get(id); if (!['done', 'cancelled'].includes(x.status)) fail(`${x.number} "${x.title}" has to be done first`); } },
  'concept.submit': (c, r, fail) => { const k = r.data.chosen.toLowerCase(); if (!r.data[`name_${k}`]) fail(`Concept ${r.data.chosen} has no name`); if (r.data[`total_${k}`] === undefined) fail('Score every criterion for the chosen concept'); },
  'fmea.submit': (c, r, fail) => { r.data.rows.forEach((x, i) => { if (x.rpn >= RPN_HIGH && !(x.action && x.rpn2 !== undefined)) fail(`Row ${i + 1} "${x.mode}" has RPN ${x.rpn}: add an action and the values after it`); }); },
  'software_file.submit': (c, r, fail) => { for (const x of r.data.soup ?? []) if (!yes(x.reviewed)) fail(`Review the known faults of ${x.name} ${x.version}`); if (!(r.data.tests ?? []).length) fail('Link the verification of this release'); for (const id of r.data.tests ?? []) { const x = c.get(id); if (x.status !== 'completed' || x.data.outcome !== 'Pass') fail(`${x.number} is not completed with a pass`); } },
  'usability_file.submit': (c, r, fail) => { const x = c.get(r.data.summative); if (x.status !== 'completed' || x.data.outcome !== 'Pass') fail(`${x.number} is not completed with a pass`); },
  'risk_report.submit': (c, r, fail) => { const d = designStatus(c, r.data.project); if (!d.risks.length) fail('The project has no risks to report on'); for (const id of d.risks) if (c.get(id).status !== 'approved') fail(`${c.get(id).number} is not approved yet`); if (r.data.conclusion !== 'Acceptable') fail('The overall residual risk is not acceptable: reduce it, or stop the project'); },
  'design_issue.close': (c, r, fail) => { for (const id of r.data.evidence ?? []) if (c.get(id).data.outcome === 'Fail') fail(`${c.get(id).number} failed, so it does not prove the fix`); },
  'design_review.submit': (c, r, fail) => {
    const p = c.get(r.data.project), ind = c.get(r.data.independent);
    if ((p.data.team ?? []).some((t) => t.employee === r.data.independent) || (ind.data.user && ind.data.user === p.data.owner)) fail('The independent reviewer is on the project team');
  },
  'risk.submit': (c, r, fail) => { if (r.data.r_score > r.data.score) fail('Residual risk is higher than the initial risk'); if (r.data.r_score >= RISK_HIGH && !r.data.benefit_risk) fail('Residual risk is high: a benefit-risk justification is needed'); if (yes(r.data.new_risks) && !r.data.benefit_risk) fail('Say which risk record covers the new risk (benefit-risk field)'); },
  'risk.approve': (c, r, fail) => { for (const v of r.data.verified_by ?? []) if (c.get(v).data.outcome === 'Fail') fail(`${c.get(v).number} failed, so the control is not proven`); },
  'design_transfer.submit': (c, r, fail) => { allYes(['c_outputs', 'c_capability', 'c_process', 'c_suppliers', 'c_training', 'c_inspection', 'c_service'])(c, r, fail); if (c.get(r.data.project).status !== 'transfer') fail('The project has not reached the transfer phase'); },
  'design_change.submit': (c, r, fail) => { if ((yes(r.data.verify) || yes(r.data.validate)) && empty(r.data.evidence)) fail('Verification or validation evidence is needed'); for (const e of r.data.evidence ?? []) if (c.get(e).status !== 'completed' || c.get(e).data.outcome !== 'Pass') fail(`${c.get(e).number} is not completed with a pass`); },
  'bom.submit': (c, r, fail) => {
    if (r.data.components.some((x) => x.item === r.data.item)) fail('An item cannot contain itself');
    if (r.data.purpose === 'Commercial') {
      if (!r.data.transfer && !r.data.legacy) fail('Link the approved design transfer, or justify a legacy product');
      const it = c.get(r.data.item);
      if (it.data.kind === 'Finished device' && !(it.data.device && c.current(it.data.device))) fail('The medical device file must be approved');
    }
  },
};

/** A failed test opens a design issue, which then stops the phase gate. */
const failedTest = (c, r) => { if (r.data.outcome === 'Fail') c.create('design_issue', { title: `Failed: ${r.title}`.slice(0, 480), project: r.data.project, severity: 'Major', owner: c.get(r.data.project).data.owner, source: r.id, description: r.data.result }, { note: `Raised by the system from ${r.number}` }); };
export const effects = { 'verification.verify': failedTest, 'validation.verify': failedTest };

const RISK_SCALES = {
  severity: [[1, 'Negligible: inconvenience'], [2, 'Minor: passing injury, no treatment'], [3, 'Serious: injury that needs treatment'], [4, 'Critical: lasting harm or life-threatening'], [5, 'Catastrophic: death']],
  probability: [[1, 'Improbable'], [2, 'Remote'], [3, 'Occasional'], [4, 'Probable'], [5, 'Frequent']],
};
export const tools = {
  'risk_plan.scales': (c, r) => ({ severity: r.data.severity ?? RISK_SCALES.severity.map(([level, meaning]) => ({ level, meaning })), probability: r.data.probability ?? RISK_SCALES.probability.map(([level, meaning]) => ({ level, meaning })), acceptance: r.data.acceptance ?? `Risk = severity × probability.\nBelow 5: low. 5 to ${RISK_HIGH - 1}: medium. ${RISK_HIGH} or more: high, accepted only with a written benefit-risk justification.\nEvery risk is reduced as far as possible, whatever its score.` }),
  'risk_report.compile': (c, r) => {
    const rs = designStatus(c, r.data.project).risks.map(c.get), n = (f) => ['High', 'Medium', 'Low'].map((l) => `${rs.filter((x) => f(x) === l).length} ${l.toLowerCase()}`).join(', '), high = rs.filter((x) => riskLevel(x.data.r_severity, x.data.r_probability) === 'High');
    return { summary: `${rs.length} risks analysed.\nBefore control: ${n((x) => riskLevel(x.data.severity, x.data.probability))}.\nAfter control: ${n((x) => riskLevel(x.data.r_severity, x.data.r_probability))}.${high.length ? `\nHigh residual risks with a benefit-risk justification: ${high.map((x) => `${x.number} ${x.title}`).join('; ')}.` : ''}` };
  },
};
