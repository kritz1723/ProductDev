import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  key: 'it', name: 'IT & Cybersecurity', icon: 'I', purpose: 'Systems the QMS depends on, data integrity and device cybersecurity.',
  types: {
    it_system: {
      name: 'IT system register', prefix: 'ITS', clauses: ['6.3', '4.1.6', '4.2.5'], desc: 'Every system, its risk and its validation status.',
      sections: { System: [text('title', 'System', { req: 1 }), text('version', 'Version', { req: 1, l: 1 }), user('owner', 'System owner', { req: 1, l: 1 }), select('qms_use', 'Used in the QMS', YN, { req: 1, l: 1 }), ref('validation', 'Validation', 'software_validation', { l: 1 }), select('health_data', 'Holds health information', YN, { req: 1 }), area('backup', 'Backup and recovery', { req: 1 })] },
      flow: flows.register(),
    },
    access_review: {
      name: 'User access review', prefix: 'ACR', clauses: ['4.2.5'], desc: 'Periodic check that access matches roles.', titleT: '{system}: {period}', expiry: 'next',
      sections: { Review: [ref('system', 'System', 'it_system', { req: 1, l: 1 }), text('period', 'Period', { req: 1, l: 1 }), num('accounts', 'Accounts reviewed', { req: 1, min: 0 }), num('removed', 'Accounts removed or changed', { req: 1, min: 0 }), area('exceptions', 'Exceptions', { req: 1 }), date('next', 'Next review', { req: 1, l: 1 })] },
      flow: flows.approval({ revise: false }),
    },
    backup_test: {
      name: 'Backup restore test', prefix: 'BKT', clauses: ['4.2.5', '6.3'], desc: 'Proof that records can be recovered.', titleT: '{system}', expiry: 'next',
      sections: { Test: [ref('system', 'System', 'it_system', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), area('method', 'What was restored and how it was checked', { req: 1 }), num('hours', 'Recovery time (h)', { req: 1, min: 0 }), select('outcome', 'Outcome', PF, { req: 1, l: 1 }), date('next', 'Next test', { req: 1, l: 1 })] },
      flow: flows.log(),
    },
    security_incident: {
      name: 'Security incident', prefix: 'SEC', clauses: ['4.2.5', '8.2.1'], desc: 'Incidents in company systems or fielded devices.', open: true, due: 'due',
      sections: { Incident: [text('title', 'Incident', { req: 1 }), select('scope', 'Affects', ['Company system', 'Fielded device', 'Both'], { req: 1, l: 1 }), select('severity', 'Severity', ['Critical', 'High', 'Medium', 'Low'], { req: 1, l: 1 }), date('detected', 'Detected', { req: 1 }), area('description', 'Description', { req: 1 }), date('due', 'Resolve by', { req: 1, l: 1 })], Resolution: [area('resolution', 'Resolution'), select('data_breach', 'Personal or health data exposed', YN), select('patient_safety', 'Could affect patient safety', YN), ref('capa', 'CAPA', 'capa')] },
      flow: { initial: 'draft', states: { draft: st('Open', 'open', '*'), completed: st('Resolved', 'done'), void: st('Void', 'off') }, transitions: [tr('complete', 'Resolve', 'draft', 'completed', { by: ['manager'], strict: true, needs: ['resolution', 'data_breach', 'patient_safety'], sign: 'Closure' }), tr('void', 'Void', 'draft', 'void', { comment: true })] },
    },
    device_security: {
      name: 'Device cybersecurity file', prefix: 'DCS', clauses: ['7.3.3', '7.1'], desc: 'Threat model, SBOM and vulnerability monitoring (IEC 81001-5-1).', titleT: '{device} {version}', expiry: 'next',
      sections: { Security: [ref('device', 'Device', 'device', { req: 1, l: 1 }), text('version', 'Software version', { req: 1, l: 1 }), area('threats', 'Threat model summary', { req: 1 }), table('sbom', 'Software bill of materials', [text('component', 'Component', { req: 1 }), text('version', 'Version', { req: 1 }), text('vulnerabilities', 'Known vulnerabilities'), select('status', 'Status', ['No issue', 'Accepted with rationale', 'Fix planned'], { req: 1 })], { req: 1 }), area('updates', 'Update and disclosure process', { req: 1 }), date('next', 'Next vulnerability review', { req: 1, l: 1 })] },
      flow: flows.approval(),
    },
  },
};
