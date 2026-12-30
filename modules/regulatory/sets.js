// Regulatory: what India (CDSCO), the European Union (CE) and the United States (FDA) ask of a device. Our own short wording with the rule it comes from.
// Read from the official texts. Rules change: a regulatory expert has to confirm every row for the device before it is relied on. In vitro diagnostics are not covered.
import { yes } from '../../shared/checks.js';

export const SETS = ['India', 'European Union', 'United States'];
export const SHORT = { India: 'CDSCO', 'European Union': 'CE', 'United States': 'FDA' };
export const CHECKED = {
  India: 'Medical Devices Rules, 2017, with the amendments up to G.S.R. 1066(E) of December 2026 as far as we found them. The rule text itself was read in its 2017 version.',
  'European Union': 'Regulation (EU) 2017/745. The revision proposed in December 2025 was not adopted by December 2026, so it is not used here.',
  'United States': '21 CFR parts 803, 806, 807 and 820, and section 524B of the FD&C Act, as read in December 2026.',
};
export const TRAITS = ['Contains software', 'Connects to a network or another device', 'Uses power', 'Measures', 'Touches the body or its fluids', 'Contains a medicinal substance', 'Contains human, animal or microbial material', 'Emits radiation', 'Delivers energy or substances', 'Used by lay persons', 'Has moving parts or hot surfaces'];
export const CLASS = { India: ['A', 'B', 'C', 'D'], 'European Union': ['I', 'IIa', 'IIb', 'III'], 'United States': ['I', 'II', 'III'] };
export const CLASS_KEY = { India: 'class_in', 'European Union': 'class_eu', 'United States': 'class_us' };
export const EU_RULES = ['1 Non-invasive', '2 Channels or stores for the body', '3 Changes blood, fluids or cells', '4 Touches injured skin', '5 Invasive, body orifice', '6 Surgically invasive, transient', '7 Surgically invasive, short-term', '8 Implantable or long-term', '9 Active therapy', '10 Active diagnosis or monitoring', '11 Software', '12 Active, gives or removes substances', '13 Other active devices', '14 With a medicinal substance', '15 Contraception or protection from infection', '16 Disinfects, cleans or stores', '17 Records X-ray images', '18 Human or animal tissue', '19 Nanomaterial', '20 Inhaled through a body orifice', '21 Substances absorbed or dispersed', '22 Active therapy with built-in diagnosis'];
export const TOPICS = ['Performance', 'Electrical safety and EMC', 'Biocompatibility', 'Sterility', 'Shelf life', 'Transport and packaging', 'Software', 'Cybersecurity', 'Animal study'];

/** What the rules ask about a device, in one small object. */
export function traits(d, market) {
  const t = d.traits ?? [], has = (s) => t.includes(s), old = { 'Class I / A': 0, 'Class IIa / B': 1, 'Class IIb / C': 2, 'Class III / D': 3 }[d.risk_class], set = d[CLASS_KEY[market]], cls = set ?? (market === 'United States' ? undefined : CLASS[market]?.[old]);
  return { cls, assumed: !set && !!cls, sterile: yes(d.sterile), implant: yes(d.implantable), soft: has(TRAITS[0]), net: has(TRAITS[1]), active: has(TRAITS[2]), measures: has(TRAITS[3]), body: has(TRAITS[4]) || yes(d.implantable), drug: has(TRAITS[5]), bio: has(TRAITS[6]), rays: has(TRAITS[7]), energy: has(TRAITS[8]), lay: has(TRAITS[9]), moving: has(TRAITS[10]), imported: d.origin === 'Imported into India', outsideEu: d.eu_maker !== 'Yes', outsideUs: d.us_maker !== 'Yes', nopredicate: d.predicate_in === 'No' };
}
/** The way to market: name, application form, what is granted, who decides. */
export function route(t, market) {
  if (market === 'India') {
    if (!t.cls) return null;
    if (t.nopredicate) return { name: 'Permission first: no similar device in India', apply: 'MD-26', grant: 'MD-27, then the licence', who: 'CDSCO, Central Licensing Authority', basis: 'Rule 63', note: 'After the permission the normal licence follows.' };
    if (t.cls === 'A' && !t.sterile && !t.measures) return { name: 'Online registration, Class A', apply: 'Online portal', grant: 'Registration number', who: 'CDSCO portal', basis: 'Chapter IIIB', note: 'Only for Class A devices that are not sterile and do not measure. No licence and no retention fee.', free: true };
    if (t.imported) return { name: `Import licence, Class ${t.cls}`, apply: 'MD-14', grant: 'MD-15', who: 'CDSCO, Central Licensing Authority', basis: 'Rules 34 to 38', note: 'The authorised agent in India applies.' };
    return 'AB'.includes(t.cls) ? { name: `Manufacturing licence, Class ${t.cls}`, apply: 'MD-3', grant: 'MD-5', who: 'State Licensing Authority', basis: 'Rules 20 to 26', note: 'For a loan licence: MD-4 and MD-6.' } : { name: `Manufacturing licence, Class ${t.cls}`, apply: 'MD-7', grant: 'MD-9', who: 'CDSCO, Central Licensing Authority', basis: 'Rules 21 to 26', note: 'For a loan licence: MD-8 and MD-10.' };
  }
  if (market === 'European Union') {
    if (!t.cls) return null; const part = [t.sterile && 'sterility', t.measures && 'the measuring function'].filter(Boolean).join(' and ');
    if (t.cls === 'I') return part ? { name: 'Class I with notified body', apply: 'Annex IX or XI, part A', grant: 'EU certificate and declaration', who: 'Notified body', basis: 'Article 52(7)', note: `The notified body looks only at ${part}.`, nb: true } : { name: 'Class I, own declaration', apply: 'None', grant: 'EU declaration of conformity', who: 'The manufacturer', basis: 'Article 52(7)', note: 'Reusable surgical instruments need a notified body for the reprocessing part.' };
    return { name: `Class ${t.cls} with notified body`, apply: { IIa: 'Annex IX chapters I and III, or Annexes II and III with XI', IIb: 'Annex IX chapters I and III with an assessment of technical documentation, or Annex X with XI', III: 'Annex IX, or Annex X with XI' }[t.cls], grant: 'EU certificate and declaration', who: 'Notified body', basis: { IIa: 'Article 52(6)', IIb: 'Article 52(4)', III: 'Article 52(3)' }[t.cls], note: 'A certificate runs for five years at most.', nb: true };
  }
  if (market === 'United States') {
    if (!t.cls) return null; if (t.cls === 'III') return { name: 'Premarket approval likely', apply: 'PMA', grant: 'Approval order', who: 'FDA, CDRH', basis: '21 CFR Part 814', note: 'No checklist for a PMA is built in. The list below is for a 510(k).' };
    return { name: '510(k) premarket notification', apply: 'eSTAR in the CDRH portal', grant: 'Letter with K number', who: 'FDA, CDRH', basis: '21 CFR 807.81', note: t.cls === 'I' ? 'Most Class I devices are exempt: check the product code first.' : 'Send it at least 90 days before sales start.' };
  }
  return null;
}

/* A row: [key, group, what, rule, department, where the evidence comes from, only if]. See `find` in logic.js for the sources. "ask" is answered by a person in the dossier. */
const DEVICE_DESC = 'Description, models, intended use and who uses it';
const DOSSIER = {
  India: [
    ['i-org', 'Company', 'Constitution of the company and proof of the premises', 'Fourth Schedule, Part II', 'regulatory', 'ask'],
    ['i-poa', 'Company', 'Power of attorney for the authorised agent', 'Fourth Schedule, Part I', 'regulatory', 'party:Authorised agent (India)', (t) => t.imported],
    ['i-free', 'Company', 'Free sale certificate and overseas registration, notarised', 'Fourth Schedule, Part II', 'regulatory', 'ask', (t) => t.imported],
    ['i-qms', 'Company', 'QMS certificate and the last audit report', 'Fourth Schedule, Part II', 'qa', 'audit', (t) => t.imported],
    ['i-test', 'Company', 'Test licence, if samples were made or imported for testing', 'Rules 31 and 41, forms MD-13 and MD-17', 'regulatory', 'ask', (t) => t.cls !== 'A'],
    ['i-under', 'Company', 'Signed undertaking: the plant follows the Fifth Schedule (QMS)', 'Fourth Schedule, Part II', 'qa', 'ask'],
    ['i-pmf', 'Plant master file', 'Company, people and organisation chart', 'Appendix I, 1 and 2', 'hr', 'manual'],
    ['i-pmf-site', 'Plant master file', 'Premises, equipment and sanitation', 'Appendix I, 3 to 5', 'maintenance', 'facility'],
    ['i-pmf-make', 'Plant master file', 'Production and quality assurance', 'Appendix I, 6 and 7', 'production', 'bom'],
    ['i-pmf-store', 'Plant master file', 'Storage, documentation and contract activities', 'Appendix I, 8, 9 and 12', 'stores', 'proc:4.2.4'],
    ['i-pmf-field', 'Plant master file', 'Complaints, field action and internal audit', 'Appendix I, 10 and 11', 'qa', 'proc:8.2.2'],
    ['i-desc', 'Device master file', DEVICE_DESC, 'Appendix II, 1 and 2.1', 'regulatory', 'device'],
    ['i-spec', 'Device master file', 'Specification, and comparison with a similar or earlier device', 'Appendix II, 2.2 and 2.3', 'rnd', 'made:design_output', (t) => t.cls !== 'A'],
    ['i-label', 'Device master file', 'Label, instructions for use and brochure', 'Appendix II, 3; rule 44', 'regulatory', 'field:labelling'],
    ['i-design', 'Device master file', 'Design and manufacturing processes', 'Appendix II, 4', 'rnd', 'made:design_transfer', (t) => t.cls !== 'A'],
    ['i-ep', 'Device master file', 'Essential principles checklist', 'Appendix II, 5', 'regulatory', 'principles:India'],
    ['i-risk', 'Device master file', 'Risk analysis and control summary', 'Appendix II, 6', 'rnd', 'made:risk_report', (t) => t.cls !== 'A'],
    ['i-vv', 'Device master file', 'Verification and validation of the design', 'Appendix II, 7.1', 'rnd', 'test:Performance', (t) => t.cls !== 'A'],
    ['i-emc', 'Device master file', 'Electrical safety and EMC tests', 'Appendix II, 7.1', 'rnd', 'test:Electrical safety and EMC', (t) => t.active],
    ['i-bio', 'Device master file', 'Biocompatibility', 'Appendix II, 7.2', 'rnd', 'test:Biocompatibility', (t) => t.body],
    ['i-drug', 'Device master file', 'Data on the medicinal substance', 'Appendix II, 7.3', 'rnd', 'ask', (t) => t.drug],
    ['i-orig', 'Device master file', 'Biological safety of the material of biological origin', 'Appendix II, 7.4', 'rnd', 'ask', (t) => t.bio],
    ['i-ster', 'Device master file', 'Sterilization validation', 'Appendix II, 7.5', 'production', 'sterile', (t) => t.sterile],
    ['i-soft', 'Device master file', 'Software verification and validation', 'Appendix II, 7.6', 'rnd', 'made:software_file', (t) => t.soft],
    ['i-shelf', 'Device master file', 'Stability and shelf life', 'Appendix II, 7.8', 'rnd', 'test:Shelf life', (t) => t.cls !== 'A'],
    ['i-clin', 'Device master file', 'Clinical evidence', 'Appendix II, 7.9', 'clinical', 'clinical', (t) => t.cls !== 'A'],
    ['i-pms', 'Device master file', 'Post-marketing data, and serious events with the action taken', 'Appendix II, 1 and 7.10', 'regulatory', 'pms'],
  ],
  'European Union': [
    ['e-desc', 'Device', `${DEVICE_DESC}, with Basic UDI-DI`, 'Annex II, 1.1', 'regulatory', 'device'],
    ['e-class', 'Device', 'Risk class with the rule that gives it', 'Annex II, 1.1(f); Annex VIII', 'regulatory', 'field:rule_eu'],
    ['e-prev', 'Device', 'Earlier generations and similar devices', 'Annex II, 1.2', 'rnd', 'ask'],
    ['e-label', 'Information supplied', 'Label and instructions for use in the languages of each country', 'Annex II, 2; Annex I, 23', 'regulatory', 'field:labelling'],
    ['e-card', 'Information supplied', 'Implant card', 'Article 18', 'regulatory', 'ask', (t) => t.implant],
    ['e-design', 'Design and manufacture', 'Design stages and the final specification', 'Annex II, 3(a)', 'rnd', 'made:design_transfer'],
    ['e-make', 'Design and manufacture', 'Processes, their validation, and tests during production', 'Annex II, 3(b)', 'production', 'process'],
    ['e-sites', 'Design and manufacture', 'All sites and suppliers that design or make it', 'Annex II, 3(c)', 'purchase', 'suppliers'],
    ['e-gspr', 'Safety and performance', 'Checklist of general safety and performance requirements', 'Annex II, 4', 'regulatory', 'principles:European Union'],
    ['e-risk', 'Safety and performance', 'Benefit-risk analysis and risk management', 'Annex II, 5', 'rnd', 'made:risk_report'],
    ['e-perf', 'Proof', 'Performance and safety tests', 'Annex II, 6.1(b)', 'rnd', 'test:Performance'],
    ['e-bio', 'Proof', 'Biocompatibility', 'Annex II, 6.1(b)', 'rnd', 'test:Biocompatibility', (t) => t.body],
    ['e-emc', 'Proof', 'Electrical safety and EMC', 'Annex II, 6.1(b)', 'rnd', 'test:Electrical safety and EMC', (t) => t.active],
    ['e-soft', 'Proof', 'Software verification and validation', 'Annex II, 6.1(b)', 'rnd', 'made:software_file', (t) => t.soft],
    ['e-cyber', 'Proof', 'IT security', 'Annex I, 17.2 and 17.4', 'rnd', 'test:Cybersecurity', (t) => t.net],
    ['e-use', 'Proof', 'Usability', 'Annex I, 5', 'rnd', 'made:usability_file'],
    ['e-shelf', 'Proof', 'Stability and shelf life', 'Annex II, 6.1(b)', 'rnd', 'test:Shelf life'],
    ['e-cer', 'Proof', 'Clinical evaluation plan and report', 'Annex II, 6.1(c); Annex XIV', 'clinical', 'clinical'],
    ['e-pmcf', 'Proof', 'Post-market clinical follow-up, or why it is not needed', 'Annex II, 6.1(d)', 'clinical', 'made:pmcf'],
    ['e-drug', 'Special cases', 'Medicinal substance: quality, safety and usefulness', 'Annex II, 6.2(a)', 'rnd', 'ask', (t) => t.drug],
    ['e-orig', 'Special cases', 'Human or animal tissue', 'Annex II, 6.2(b)', 'rnd', 'ask', (t) => t.bio],
    ['e-cmr', 'Special cases', 'Substances that cause cancer, gene or fertility damage, or act on hormones', 'Annex II, 6.2(d)', 'rnd', 'ask', (t) => t.body],
    ['e-ster', 'Special cases', 'Sterile condition: packaging, sterilization and its upkeep', 'Annex II, 6.2(e)', 'production', 'sterile', (t) => t.sterile],
    ['e-meas', 'Special cases', 'Accuracy of the measuring function', 'Annex II, 6.2(f)', 'rnd', 'test:Performance', (t) => t.measures],
    ['e-comb', 'Special cases', 'Proof that it works together with connected devices', 'Annex II, 6.2(g)', 'rnd', 'ask', (t) => t.net],
    ['e-pms', 'After launch', 'Post-market surveillance plan and report', 'Annex III', 'regulatory', 'pms'],
    ['e-sscp', 'After launch', 'Summary of safety and clinical performance', 'Article 32', 'clinical', 'ask', (t) => t.cls === 'III' || t.implant],
    ['e-doc', 'Declaration', 'EU declaration of conformity', 'Article 19; Annex IV', 'regulatory', 'declaration'],
  ],
  'United States': [
    ['u-name', 'Administrative', 'Trade name, common name, class, panel and product code', '21 CFR 807.87(a) and (c)', 'regulatory', 'field:product_code'],
    ['u-reg', 'Administrative', 'Establishment registration number', '21 CFR 807.87(b)', 'regulatory', 'party:Establishment registration (US)'],
    ['u-ind', 'Administrative', 'Indications for use (form FDA 3881 in eSTAR)', '21 CFR 807.92(a)(5)', 'regulatory', 'field:intended_use'],
    ['u-sum', 'Administrative', '510(k) summary or statement', '21 CFR 807.87(h), 807.92 and 807.93', 'regulatory', 'ask'],
    ['u-true', 'Administrative', 'Truthful and accurate statement', '21 CFR 807.87(l)', 'regulatory', 'ask'],
    ['u-fin', 'Administrative', 'Financial disclosure and clinical trial compliance, if there is clinical data', '21 CFR 807.87(i) and (j)', 'clinical', 'ask'],
    ['u-std', 'Administrative', 'Standards used, and performance standards that apply', '21 CFR 807.87(d)', 'regulatory', 'standards'],
    ['u-desc', 'Device', DEVICE_DESC, '21 CFR 807.92(a)(4)', 'regulatory', 'device'],
    ['u-label', 'Device', 'Proposed label, instructions and advertising', '21 CFR 807.87(e)', 'regulatory', 'field:labelling'],
    ['u-pred', 'Substantial equivalence', 'Comparison with a legally marketed predicate device', '21 CFR 807.87(f) and 807.92(a)(3)', 'regulatory', 'predicate'],
    ['u-perf', 'Performance data', 'Bench performance tests', '21 CFR 807.92(b)', 'rnd', 'test:Performance'],
    ['u-bio', 'Performance data', 'Biocompatibility', 'eSTAR section', 'rnd', 'test:Biocompatibility', (t) => t.body],
    ['u-emc', 'Performance data', 'Electrical safety and EMC', 'eSTAR section', 'rnd', 'test:Electrical safety and EMC', (t) => t.active],
    ['u-soft', 'Performance data', 'Software documentation', 'eSTAR section', 'rnd', 'made:software_file', (t) => t.soft],
    ['u-cyber', 'Performance data', 'Cybersecurity: plan for weaknesses, updates, and list of software parts (SBOM)', 'FD&C Act, section 524B', 'rnd', 'test:Cybersecurity', (t) => t.net],
    ['u-ster', 'Performance data', 'Sterility', 'eSTAR section', 'production', 'sterile', (t) => t.sterile],
    ['u-shelf', 'Performance data', 'Shelf life', 'eSTAR section', 'rnd', 'test:Shelf life'],
    ['u-use', 'Performance data', 'Human factors', 'eSTAR section', 'rnd', 'made:usability_file'],
    ['u-clin', 'Performance data', 'Clinical data, if bench data is not enough', '21 CFR 807.92(b)(2)', 'clinical', 'clinical'],
  ],
};
/** Duties of the company, before and after the approval. They are not part of the dossier. */
const DUTIES = {
  India: [
    ['i-lic', 'Authorisation', 'A valid licence or registration number', 'Rules 20 to 36; Chapter IIIB', 'regulatory', 'licence'],
    ['i-fee', 'Authorisation', 'Retention fee paid before every fifth year ends', 'Rules 29 and 37', 'accounts', 'fee', (t) => !(t.cls === 'A' && !t.sterile && !t.measures)],
    ['i-qms5', 'Quality system', 'QMS that follows the Fifth Schedule', 'Fifth Schedule', 'qa', 'manual'],
    ['i-batch', 'Quality system', 'Every batch tested before release', 'Rule 26', 'qc', 'inspected'],
    ['i-keep', 'Quality system', 'One reference sample of each batch of an invasive device kept until 180 days after expiry', 'Rule 26', 'qc', 'samples', (t) => t.body],
    ['i-udi', 'Label', 'Unique device identification', 'Rule 46', 'regulatory', 'field:udi_di'],
    ['i-sae', 'Reporting', 'Procedure to report serious unexpected events in 15 days', 'Rules 26 and 38', 'regulatory', 'proc:8.2.3'],
    ['i-late', 'Reporting', 'No report to the authority is overdue', 'Rules 26 and 38', 'regulatory', 'reports'],
    ['i-chg', 'Changes', 'Major changes approved first, minor changes told in 30 days', 'Rule 26; Sixth Schedule', 'regulatory', 'changes'],
    ['i-psur', 'After launch', 'Safety report every six months for two years, then yearly for two years', 'Rule 65', 'regulatory', 'pms', (t) => t.nopredicate],
  ],
  'European Union': [
    ['e-cert', 'Authorisation', 'EU certificate from the notified body', 'Articles 52 and 56', 'regulatory', 'licence', (t) => t.cls !== 'I' || t.sterile || t.measures],
    ['e-srn', 'Authorisation', 'Company registered in EUDAMED (SRN)', 'Article 31', 'regulatory', 'party:EUDAMED actor (SRN)'],
    ['e-ar', 'Authorisation', 'Authorised representative with a written mandate', 'Article 11', 'regulatory', 'party:Authorised representative (EU)', (t) => t.outsideEu],
    ['e-prrc', 'Quality system', 'Person responsible for regulatory compliance', 'Article 15', 'hr', 'party:Person responsible, PRRC (EU)'],
    ['e-qms', 'Quality system', 'Quality management system', 'Article 10(9)', 'qa', 'manual'],
    ['e-cover', 'Quality system', 'Financial cover for liability', 'Article 10(16)', 'accounts', 'party:Liability insurance'],
    ['e-udi', 'Label', 'UDI on the label and in EUDAMED', 'Articles 27 and 29', 'regulatory', 'field:udi_di'],
    ['e-vig', 'Reporting', 'Procedure for serious incidents and field safety action', 'Articles 87 to 89', 'regulatory', 'proc:8.2.3'],
    ['e-late', 'Reporting', 'No report to the authority is overdue', 'Article 87', 'regulatory', 'reports'],
    ['e-trend', 'Reporting', 'Trend of non-serious incidents watched', 'Article 88', 'qa', 'made-any:data_analysis'],
    ['e-psur', 'After launch', 'Periodic safety report on time', 'Articles 85 and 86', 'regulatory', 'pms'],
    ['e-chg', 'Changes', 'Notified body asked before a significant change', 'Annex IX, 2.4 and 4.10', 'regulatory', 'changes'],
  ],
  'United States': [
    ['u-clear', 'Authorisation', '510(k) clearance', '21 CFR 807.81', 'regulatory', 'licence'],
    ['u-year', 'Authorisation', 'Yearly registration and listing, October to December', '21 CFR 807.22', 'regulatory', 'party:Establishment registration (US)'],
    ['u-agent', 'Authorisation', 'US agent', '21 CFR 807.40', 'regulatory', 'party:US agent', (t) => t.outsideUs],
    ['u-qmsr', 'Quality system', 'Quality system that follows ISO 13485 with the FDA additions', '21 CFR Part 820', 'qa', 'manual'],
    ['u-audit', 'Quality system', 'Internal audits done and open to inspection', '21 CFR Part 820', 'qa', 'audit'],
    ['u-udi', 'Label', 'UDI on the label and in GUDID', '21 CFR Parts 801 and 830', 'regulatory', 'field:udi_di'],
    ['u-mdr', 'Reporting', 'Written procedure for medical device reports', '21 CFR 803.17', 'regulatory', 'proc:8.2.3'],
    ['u-late', 'Reporting', 'No report to the authority is overdue', '21 CFR 803.50, 803.53 and 806.10', 'regulatory', 'reports'],
    ['u-chg', 'Changes', 'Every change checked for a new 510(k)', '21 CFR 807.81(a)(3)', 'regulatory', 'changes'],
  ],
};
const rows = (l, t) => l.filter((x) => !x[6] || x[6](t)).map(([key, group, what, rule, dept, find]) => ({ key, group, what, rule, dept, find }));
export const dossierFor = (d, market) => rows(DOSSIER[market] ?? [], traits(d, market));
export const dutiesFor = (d, market) => rows(DUTIES[market] ?? [], traits(d, market));

/* ---------- essential principles ---------- */
/** [number, what it covers, applies if, evidence]. Written per section: the points inside are in the source. */
const always = () => true;
const EP = {
  India: [['4.1', 'Safe, and the benefit is greater than the risk', always, 'made:risk_report'], ['4.2', 'Risks removed or reduced by design first, then by protection, then by warning', always, 'made:risk_report'], ['4.3', 'Performs as intended', always, 'test:Performance'], ['4.4', 'Stays safe over its whole life in normal use', always, 'test:Shelf life'], ['4.5', 'Not harmed by transport and storage', always, 'test:Transport and packaging'], ['4.6', 'Known side effects are acceptable against the benefit', always, 'made:risk_report'], ['4.7', 'Clinical evidence fits the use and class', always, 'clinical'],
    ['5.1', 'Chemical, physical and biological properties', (t) => t.body, 'test:Biocompatibility'], ['5.2', 'Infection and microbial contamination', (t) => t.body || t.sterile, 'sterile'], ['5.3', 'Built-in medicinal substance', (t) => t.drug, 'ask'], ['5.4', 'Material of biological origin', (t) => t.bio, 'ask'], ['5.5', 'Environment, and use with other devices', always, 'made:usability_file'], ['5.6', 'Diagnostic or measuring function', (t) => t.measures, 'test:Performance'], ['5.7', 'Radiation', (t) => t.rays, 'ask'], ['5.8', 'Software', (t) => t.soft, 'made:software_file'], ['5.9', 'Active devices and what is connected to them', (t) => t.active, 'test:Electrical safety and EMC'], ['5.10', 'Mechanical and thermal risks', (t) => t.moving || t.active, 'made:risk_report'], ['5.11', 'Energy or substances given to the patient', (t) => t.energy, 'test:Performance'], ['5.12', 'Use by lay persons', (t) => t.lay, 'made:usability_file'], ['5.13', 'Label and instructions for use', always, 'field:labelling'], ['5.14', 'Clinical evaluation and investigation', always, 'clinical']],
  'European Union': [['1', 'Safe, performs as intended, and the benefit outweighs the risk', always, 'made:risk_report'], ['2', 'Risks reduced as far as possible without harming the benefit', always, 'made:risk_report'], ['3', 'Risk management system kept up over the whole life', always, 'made:risk_report'], ['4', 'Order of risk control: design, protection, information', always, 'made:risk_report'], ['5', 'Use error reduced', always, 'made:usability_file'], ['6', 'Stays safe over its lifetime', always, 'test:Shelf life'], ['7', 'Not harmed by transport and storage', always, 'test:Transport and packaging'], ['8', 'Side effects acceptable against the benefit', always, 'clinical'], ['9', 'Devices without a medical purpose', () => false, 'ask'],
    ['10', 'Chemical, physical and biological properties', (t) => t.body, 'test:Biocompatibility'], ['11', 'Infection and microbial contamination', (t) => t.body || t.sterile, 'sterile'], ['12', 'Medicinal substance, or substances that are absorbed', (t) => t.drug, 'ask'], ['13', 'Material of biological origin', (t) => t.bio, 'ask'], ['14', 'Construction, and interaction with the environment', always, 'test:Electrical safety and EMC'], ['15', 'Diagnostic or measuring function', (t) => t.measures, 'test:Performance'], ['16', 'Radiation', (t) => t.rays, 'ask'], ['17', 'Programmable systems and software', (t) => t.soft, 'made:software_file'], ['18', 'Active devices and what is connected to them', (t) => t.active, 'test:Electrical safety and EMC'], ['19', 'Active implantable devices', (t) => t.active && t.implant, 'ask'], ['20', 'Mechanical and thermal risks', (t) => t.moving || t.active, 'made:risk_report'], ['21', 'Energy or substances given to the patient', (t) => t.energy, 'test:Performance'], ['22', 'Use by lay persons', (t) => t.lay, 'made:usability_file'], ['23.1', 'Information supplied: general', always, 'field:labelling'], ['23.2', 'Label', always, 'field:labelling'], ['23.3', 'Sterile packaging information', (t) => t.sterile, 'field:labelling'], ['23.4', 'Instructions for use', always, 'field:labelling']],
};
export const EP_SOURCE = { India: 'CDSCO essential principles for safety and performance', 'European Union': 'Regulation (EU) 2017/745, Annex I' };
export const principlesFor = (d, market) => { const t = traits(d, market); return (EP[market] ?? []).map(([no, what, on, find]) => ({ no, what, applies: on(t), find })); };

/* ---------- changes ---------- */
/** key, question, then what follows in each market: first = approval before use, after = tell afterwards, file = keep the reasons on file. */
export const CHANGE_Q = [
  ['q_use', 'Intended use, indications or users', 'first', 'first', 'first'], ['q_design', 'Design, and it touches specification, performance or safety', 'first', 'first', 'first'], ['q_design_minor', 'Design, without any effect on quality', 'after', 'file', 'file'],
  ['q_material', 'Material', 'first', 'first', 'first'], ['q_software', 'Software, and it touches performance or safety', 'first', 'first', 'first'], ['q_steril', 'Sterilization method', 'first', 'first', 'first'], ['q_life', 'Shelf life', 'first', 'first', 'file'],
  ['q_process', 'Process, equipment or testing, and it touches quality', 'first', 'first', 'first'], ['q_process_minor', 'Process, equipment or testing, without any effect on quality', 'after', 'file', 'file'], ['q_pack', 'Packaging that touches the device', 'first', 'first', 'file'], ['q_pack_minor', 'Other packaging', 'after', 'file', 'file'],
  ['q_label', 'Label or instructions, more than font, colour or layout', 'first', 'file', 'file'], ['q_name', 'Name or address of the maker, a site or the agent', 'first', 'after', 'after'],
];
export const RESULT = {
  India: { first: ['Major change', 'Get approval before use. The authority has 45 days, 60 for an import licence.', 'Rule 26; Sixth Schedule'], after: ['Minor change', 'Tell the authority within 30 days after the change.', 'Rule 26; Sixth Schedule'] },
  'European Union': { first: ['May be significant', 'Ask the notified body before use. Class I on own declaration: update the technical documentation and the declaration.', 'Annex IX, 2.4 and 4.10'], after: ['Registration data', 'Update EUDAMED, the declaration and the notified body.', 'Articles 29 and 31'], file: ['Not significant', 'Update the technical documentation and keep the reasons.', 'Article 10(9)'] },
  'United States': { first: ['New 510(k) likely', 'Send a new 510(k) before use, or write down why it cannot significantly affect safety or effectiveness.', '21 CFR 807.81(a)(3)'], after: ['Registration data', 'Update the establishment registration within 30 days.', '21 CFR 807.22'], file: ['Note to file', 'Write down why no new 510(k) is needed.', '21 CFR 807.81(a)(3)'] },
};
export const COMPARE = ['Intended use', 'Users and place of use', 'How it works', 'Materials that touch the body', 'Source of energy', 'Performance', 'Software and connections', 'Sterile or not, shelf life', 'Standards met'];
