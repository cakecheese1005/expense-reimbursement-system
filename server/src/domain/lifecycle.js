// The report state machine. Pure functions, no DB: given a report snapshot,
// the acting user and the requested action, decide whether it is legal.
//
//   draft ──submit──▶ submitted ──approve──▶ approved ──pay──▶ paid
//     ▲                   │
//     └──────reject───────┘   (reason required)
//
// "Rejected" is an event, not a resting state: the brief says a rejected
// report returns to Draft for the owner to fix and resubmit.

export const ACTIONS = /** @type {const} */ (['submit', 'approve', 'reject', 'pay']);

const TRANSITIONS = {
  submit: { from: 'draft', to: 'submitted' },
  approve: { from: 'submitted', to: 'approved' },
  reject: { from: 'submitted', to: 'draft' },
  pay: { from: 'approved', to: 'paid' },
};

// Refusal codes. OWN_REPORT is singled out because bulk actions must report
// it separately from other refusals (goal 7).
export const REFUSAL = {
  UNKNOWN_ACTION: 'UNKNOWN_ACTION',
  WRONG_STATUS: 'WRONG_STATUS',
  NOT_OWNER: 'NOT_OWNER',
  NOT_APPROVER: 'NOT_APPROVER',
  OWN_REPORT: 'OWN_REPORT',
  NOT_ASSIGNED: 'NOT_ASSIGNED',
  REASON_REQUIRED: 'REASON_REQUIRED',
  EMPTY_REPORT: 'EMPTY_REPORT',
  ARCHIVED: 'ARCHIVED',
};

const STATUS_LABEL = { draft: 'Draft', submitted: 'Submitted', approved: 'Approved', paid: 'Paid' };

/**
 * @param {object} p
 * @param {'submit'|'approve'|'reject'|'pay'} p.action
 * @param {{ownerId:number,status:string,lineCount:number,archived:boolean,approverIds:number[]}} p.report
 * @param {{id:number,role:string}} p.actor
 * @param {string} [p.reason]
 * @returns {{ok:true,from:string,to:string} | {ok:false,code:string,message:string}}
 */
export function checkTransition({ action, report, actor, reason }) {
  const t = TRANSITIONS[action];
  if (!t) return refuse(REFUSAL.UNKNOWN_ACTION, `Unknown action "${action}"`);

  if (report.archived) {
    return refuse(REFUSAL.ARCHIVED, 'This report is archived. Restore it before changing its status.');
  }

  const isOwner = report.ownerId === actor.id;

  if (action === 'submit') {
    if (!isOwner) return refuse(REFUSAL.NOT_OWNER, 'Only the owner of a report can submit it.');
  } else {
    // approve / reject / pay: approver role, and never on your own report.
    if (actor.role !== 'approver') {
      return refuse(REFUSAL.NOT_APPROVER, `Only an approver can ${action} a report.`);
    }
    if (isOwner) {
      return refuse(
        REFUSAL.OWN_REPORT,
        `You cannot ${action} your own report. It must be handled by a different approver.`,
      );
    }
  }

  if (report.status !== t.from) {
    return refuse(
      REFUSAL.WRONG_STATUS,
      `Cannot ${action} a report that is ${STATUS_LABEL[report.status] ?? report.status}; ` +
        `only ${STATUS_LABEL[t.from]} reports can be ${pastTense(action)}.`,
    );
  }

  if (action === 'submit' && report.lineCount === 0) {
    return refuse(REFUSAL.EMPTY_REPORT, 'Add at least one expense line before submitting.');
  }

  // Assigned approvers are the eligible deciders. If none were assigned,
  // any approver (other than the owner) may decide, so nothing gets stuck.
  if ((action === 'approve' || action === 'reject') && report.approverIds.length > 0) {
    if (!report.approverIds.includes(actor.id)) {
      return refuse(REFUSAL.NOT_ASSIGNED, 'You are not one of the approvers assigned to this report.');
    }
  }

  if (action === 'reject' && !reason?.trim()) {
    return refuse(REFUSAL.REASON_REQUIRED, 'A reason is required to reject a report.');
  }

  return { ok: true, from: t.from, to: t.to };
}

function refuse(code, message) {
  return { ok: false, code, message };
}

function pastTense(action) {
  return { submit: 'submitted', approve: 'approved', reject: 'rejected', pay: 'marked paid' }[action];
}

/** Draft-only edits (title, dates, lines, approver assignment) by the owner. */
export function checkEditable(report, actor) {
  if (report.ownerId !== actor.id) return refuse(REFUSAL.NOT_OWNER, 'Only the owner can edit this report.');
  if (report.archived) return refuse(REFUSAL.ARCHIVED, 'Restore this report before editing it.');
  if (report.status !== 'draft') {
    return refuse(
      REFUSAL.WRONG_STATUS,
      `This report is ${STATUS_LABEL[report.status]} and can no longer be edited.`,
    );
  }
  return { ok: true };
}

/**
 * Archiving hides a report from the default list. Allowed for Draft and Paid
 * only: a Submitted or Approved report is still in someone's queue or still
 * owed money, and hiding it would recreate the "lost in the inbox" problem.
 */
export function checkArchive(report, actor, archive) {
  if (report.ownerId !== actor.id) return refuse(REFUSAL.NOT_OWNER, 'Only the owner can archive or restore a report.');
  if (archive && report.archived) return refuse(REFUSAL.ARCHIVED, 'Report is already archived.');
  if (!archive && !report.archived) return refuse(REFUSAL.WRONG_STATUS, 'Report is not archived.');
  if (archive && !['draft', 'paid'].includes(report.status)) {
    return refuse(
      REFUSAL.WRONG_STATUS,
      `A ${STATUS_LABEL[report.status]} report cannot be archived; only Draft or Paid reports can.`,
    );
  }
  return { ok: true };
}
