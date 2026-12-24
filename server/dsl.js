// Small vocabulary used by the department modules to describe their functions.
const mk = (type) => (key, label, o = {}) => ({ key, label, type, ...o });
export const text = mk('text'), area = mk('area'), num = mk('number'), date = mk('date'), check = mk('check'), user = mk('user');
/** Page content: headings, text, spreadsheet tables with formulas, page breaks. */
export const blocks = mk('blocks');
export const select = (key, label, options, o = {}) => ({ key, label, type: 'select', options, ...o });
export const multi = (key, label, options, o = {}) => ({ key, label, type: 'multi', options, ...o });
/** target: type id, array of type ids, or '*'. states: allowed target states. many: several records. */
export const ref = (key, label, target, o = {}) => ({ key, label, type: 'ref', target, ...o });
export const refs = (key, label, target, o = {}) => ({ key, label, type: 'ref', many: true, target, ...o });
export const table = (key, label, cols, o = {}) => ({ key, label, type: 'table', cols, ...o });
export const YN = ['Yes', 'No'];
export const PF = ['Pass', 'Fail'];

/** kind: open | done | bad | off. edit: '*' or list of section names editable in this state. */
export const st = (label, kind, edit = []) => ({ label, kind, edit });
/** by: list of 'member' | 'manager' (own department) or 'dept:level'. */
export const tr = (action, label, from, to, o = {}) => ({
  action, label, from: [].concat(from), to, by: ['member'], needs: [], ...o,
});
const VOID = tr('void', 'Void', 'draft', 'void', { comment: true });
const voidState = st('Void', 'off');

export const flows = {
  /** Draft → review → approved, independent signature, optional revisions. */
  approval({ by = ['manager'], needs = [], revise = true, done = 'Approved', meaning = 'Approval' } = {}) {
    return {
      initial: 'draft',
      states: {
        draft: st('Draft', 'open', '*'), review: st('In review', 'open'), approved: st(done, 'done'),
        superseded: st('Superseded', 'off'), obsolete: st('Obsolete', 'off'), void: voidState,
      },
      transitions: [
        tr('submit', 'Submit for review', 'draft', 'review', { needs }),
        tr('return', 'Return to draft', 'review', 'draft', { by, comment: true }),
        tr('approve', 'Approve', 'review', 'approved', { by, sign: meaning, independent: true }),
        ...(revise ? [tr('revise', 'New revision', 'approved', 'approved', { revise: true, comment: true })] : []),
        tr('obsolete', 'Make obsolete', 'approved', 'obsolete', { by, sign: 'Withdrawal', comment: true }),
        VOID,
      ],
    };
  },
  /** Master data: draft → active ⇄ inactive. */
  register({ by = ['manager'], needs = [], editActive = '*', active = 'Active' } = {}) {
    return {
      initial: 'draft',
      states: { draft: st('Draft', 'open', '*'), active: st(active, 'done', editActive), inactive: st('Inactive', 'off'), void: voidState },
      transitions: [
        tr('activate', 'Activate', ['draft', 'inactive'], 'active', { by, needs, sign: 'Approval' }),
        tr('deactivate', 'Deactivate', 'active', 'inactive', { by, comment: true }), VOID,
      ],
    };
  },
  /** Record of an activity: draft → completed (signed). */
  log({ by = ['member'], needs = [], done = 'Completed', label = 'Complete and sign', meaning = 'Performed by' } = {}) {
    return {
      initial: 'draft',
      states: { draft: st('Draft', 'open', '*'), completed: st(done, 'done'), void: voidState },
      transitions: [tr('complete', label, 'draft', 'completed', { by, needs, sign: meaning }), VOID],
    };
  },
  /** Protocol approved first, then tested, then verified. Acceptance criteria cannot move after results are known. */
  tested({ needs = [], by = ['manager'] } = {}) {
    return {
      initial: 'draft',
      states: { draft: st('Protocol', 'open', ['Plan']), protocol: st('Protocol in review', 'open'), testing: st('Testing', 'open', ['Result']), review: st('Results in review', 'open'), completed: st('Verified', 'done'), void: voidState },
      transitions: [
        tr('submit_protocol', 'Submit protocol', 'draft', 'protocol'),
        tr('return_protocol', 'Return protocol', 'protocol', 'draft', { by, comment: true }),
        tr('approve_protocol', 'Approve protocol', 'protocol', 'testing', { by, sign: 'Protocol approval', independent: true }),
        tr('amend', 'Amend protocol', 'testing', 'draft', { comment: true }),
        tr('submit', 'Submit results', 'testing', 'review', { needs, sign: 'Performed by' }),
        tr('return', 'Return results', 'review', 'testing', { by, comment: true }),
        tr('verify', 'Verify', 'review', 'completed', { by, sign: 'Verified by', independent: true }), VOID,
      ],
    };
  },
  /** Activity performed, then verified by someone else. */
  verified({ needs = [], by = ['manager'], verifyNeeds = [] } = {}) {
    return {
      initial: 'draft',
      states: { draft: st('In progress', 'open', '*'), review: st('Awaiting verification', 'open'), completed: st('Verified', 'done'), void: voidState },
      transitions: [
        tr('submit', 'Submit result', 'draft', 'review', { needs, sign: 'Performed by' }),
        tr('return', 'Return', 'review', 'draft', { by, comment: true }),
        tr('verify', 'Verify', 'review', 'completed', { by, needs: verifyNeeds, sign: 'Verified by', independent: true }), VOID,
      ],
    };
  },
};
