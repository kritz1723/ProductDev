import { text, area, num, date, select, multi, ref, refs, table, user, flows, st, tr, YN, PF } from '../dsl.js';
export default {
  stages: { People: ['job', 'recruitment', 'employee', 'health'], Competence: ['course', 'training'] },
  key: 'hr', name: 'Human Resources', purpose: 'Competence, training, awareness and personnel requirements.',
  types: {
    job: {
      name: 'Job description', prefix: 'JD', clauses: ['5.5.1', '6.2'], desc: 'Role requirements and the training each role needs.',
      sections: { Role: [text('title', 'Job title', { req: 1 }), select('department', 'Department', '@departments', { req: 1, l: 1 }), area('responsibilities', 'Responsibilities and authority', { req: 1 }), area('education', 'Education and experience required', { req: 1 }), area('skills', 'Skills required'), refs('courses', 'Required training', 'course', { states: ['approved'] })] },
      flow: flows.approval(),
    },
    employee: {
      name: 'Employee', prefix: 'EMP', clauses: ['6.2'], desc: 'Personnel file. Activation assigns the training the job requires.', titleT: '{name}',
      sections: { Employee: [text('name', 'Full name', { req: 1 }), select('department', 'Department', '@departments', { req: 1, l: 1 }), ref('job', 'Job', 'job', { req: 1, l: 1, states: ['approved'] }), date('joined', 'Joined', { req: 1 }), area('education', 'Education and experience', { req: 1 }), user('user', 'System login')] },
      flow: flows.register(),
    },
    recruitment: {
      name: 'Recruitment', prefix: 'REC', clauses: ['6.1', '6.2'], desc: 'Vacancy, candidate evaluation and selection against the job description.', restricted: true,
      sections: { Vacancy: [text('title', 'Vacancy', { req: 1 }), ref('job', 'Job description', 'job', { req: 1, l: 1, states: ['approved'] }), ref('request', 'Resource request', 'resource_request'), table('candidates', 'Candidates', [text('name', 'Candidate', { req: 1 }), num('score', 'Score'), select('meets', 'Meets job requirements', YN), select('decision', 'Decision', ['Selected', 'Hold', 'Rejected'])])] },
      flow: flows.approval({ revise: false, needs: ['candidates'] }),
    },
    course: {
      name: 'Training course', prefix: 'TRC', clauses: ['6.2'], desc: 'Course content, method, effectiveness criteria and validity.',
      sections: { Course: [text('title', 'Course', { req: 1 }), select('kind', 'Kind', ['Induction', 'QMS / GMP', 'Process skill', 'Inspection skill', 'Safety', 'Regulatory', 'Cleanroom', 'External'], { req: 1, l: 1 }), area('content', 'Content', { req: 1 }), refs('documents', 'Related documents', 'document'), text('effectiveness', 'How effectiveness is checked', { req: 1 }), num('validity', 'Valid for (months, blank = no expiry)', { l: 1, min: 1 })] },
      flow: flows.approval(),
    },
    training: {
      name: 'Training record', prefix: 'TRN', clauses: ['6.2'], desc: 'Assigned, delivered and checked for effectiveness.', titleT: '{employee}: {course}{document}', due: 'due', expiry: 'expires',
      sections: {
        Assignment: [ref('employee', 'Employee', 'employee', { req: 1, l: 1 }), ref('course', 'Course', 'course'), ref('document', 'Document (read and understand)', 'document'), date('due', 'Due', { req: 1, l: 1 })],
        Delivery: [date('date', 'Date trained'), text('trainer', 'Trainer'), select('method', 'Method', ['Read and understand', 'Classroom', 'On the job', 'External'])],
        Effectiveness: [num('score', 'Score %', { min: 0, max: 100 }), select('effective', 'Effective', YN), area('evidence', 'Evidence')],
        System: [date('expires', 'Valid until', { sys: 1, l: 1 })],
      },
      flow: {
        initial: 'assigned',
        states: { assigned: st('Assigned', 'open', ['Assignment', 'Delivery']), delivered: st('Trained, check effectiveness', 'open', ['Effectiveness']), completed: st('Competent', 'done'), failed: st('Not effective', 'bad'), void: st('Void', 'off') },
        transitions: [tr('deliver', 'Record as trained', 'assigned', 'delivered', { needs: ['date', 'trainer', 'method'], sign: 'Trained', trainee: true }), tr('confirm', 'Confirm effectiveness', 'delivered', 'completed', { by: ['manager', '*:manager'], needs: ['effective', 'evidence'], sign: 'Effectiveness verified', independent: true }), tr('fail', 'Not effective, retrain', 'delivered', 'failed', { by: ['manager', '*:manager'], comment: true }), tr('void', 'Void', 'assigned', 'void', { comment: true, by: ['manager'] })],
      },
      also: ['*'],
    },
    health: {
      name: 'Personnel health & hygiene', prefix: 'HLT', clauses: ['6.4.1', '6.4.2'], desc: 'Fitness for contact with product or controlled environments. Visible to HR only.', restricted: true, expiry: 'next',
      sections: { Check: [text('title', 'Check', { req: 1 }), ref('employee', 'Employee', 'employee', { req: 1, l: 1 }), date('date', 'Date', { req: 1, l: 1 }), select('fit', 'Fit for controlled area', ['Fit', 'Fit with restriction', 'Not fit'], { req: 1, l: 1 }), area('restriction', 'Restriction (no medical detail)'), select('gowning', 'Gowning qualification', ['Pass', 'Fail', 'Not required'], { req: 1 }), date('next', 'Next check', { l: 1 })] },
      flow: flows.log(),
    },
  },
};
