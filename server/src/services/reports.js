import { query, withTransaction } from '../db/pool.js';
import { badRequest, forbidden, notFound, HttpError } from '../lib/httpError.js';
import { checkTransition, checkEditable, checkArchive, REFUSAL } from '../domain/lifecycle.js';

// ---------------------------------------------------------------------------
// Visibility
// ---------------------------------------------------------------------------

/**
 * Who can see a report: its owner always; approvers can see other people's
 * reports once they have been submitted at least once (so a report rejected
 * back to Draft stays visible to the approver who rejected it), but never
 * someone else's never-submitted draft.
 */
export function canView(report, user) {
  if (Number(report.owner_id) === user.id) return true;
  return user.role === 'approver' && report.submitted_at !== null;
}

/** SQL fragment version of canView, for list queries. $n is the user id. */
export function visibilitySql(user, idParam) {
  if (user.role === 'approver') return `(r.owner_id = ${idParam} OR r.submitted_at IS NOT NULL)`;
  return `r.owner_id = ${idParam}`;
}

// Map a lifecycle refusal to an HTTP error.
const REFUSAL_STATUS = {
  [REFUSAL.NOT_OWNER]: 403,
  [REFUSAL.NOT_APPROVER]: 403,
  [REFUSAL.OWN_REPORT]: 403,
  [REFUSAL.NOT_ASSIGNED]: 403,
  [REFUSAL.REASON_REQUIRED]: 400,
  [REFUSAL.UNKNOWN_ACTION]: 400,
};
export function refusalError(r) {
  return new HttpError(REFUSAL_STATUS[r.code] ?? 409, r.message, { code: r.code });
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/**
 * Load the facts the state machine needs, locking the report row so two
 * approvers can't both act on the same report at once.
 */
async function lockReport(client, reportId) {
  const { rows } = await client.query(
    `SELECT r.*,
            (SELECT count(*)::int FROM expense_lines l WHERE l.report_id = r.id) AS line_count,
            coalesce((SELECT array_agg(ra.approver_id) FROM report_approvers ra WHERE ra.report_id = r.id), '{}') AS approver_ids
       FROM expense_reports r
      WHERE r.id = $1
      FOR UPDATE OF r`,
    [reportId],
  );
  return rows[0] ?? null;
}

function snapshot(row) {
  return {
    ownerId: Number(row.owner_id),
    status: row.status,
    lineCount: row.line_count,
    archived: row.archived_at !== null,
    approverIds: row.approver_ids.map(Number),
  };
}

async function lockVisibleReport(client, reportId, user) {
  const row = await lockReport(client, reportId);
  // 404 rather than 403 for reports you can't see: don't confirm they exist.
  if (!row || !canView(row, user)) throw notFound('Report not found');
  return row;
}

export async function getReport(reportId, user) {
  const { rows } = await query(
    `SELECT r.*, u.name AS owner_name, u.email AS owner_email
       FROM expense_reports r JOIN users u ON u.id = r.owner_id
      WHERE r.id = $1`,
    [reportId],
  );
  const report = rows[0];
  if (!report || !canView(report, user)) throw notFound('Report not found');

  const [lines, approvers] = await Promise.all([
    query(
      `SELECT id, expense_date, amount, category, description
         FROM expense_lines WHERE report_id = $1 ORDER BY expense_date, id`,
      [reportId],
    ),
    query(
      `SELECT u.id, u.name, u.email FROM report_approvers ra
         JOIN users u ON u.id = ra.approver_id
        WHERE ra.report_id = $1 ORDER BY u.name`,
      [reportId],
    ),
  ]);
  return { ...report, lines: lines.rows, approvers: approvers.rows };
}

// ---------------------------------------------------------------------------
// Report CRUD
// ---------------------------------------------------------------------------

async function assertValidApprovers(client, approverIds, ownerId) {
  if (approverIds.includes(ownerId)) {
    throw badRequest('You cannot assign yourself as an approver of your own report.');
  }
  if (approverIds.length === 0) return;
  const { rows } = await client.query(
    `SELECT id FROM users WHERE id = ANY($1::bigint[]) AND role = 'approver'`,
    [approverIds],
  );
  if (rows.length !== new Set(approverIds).size) {
    throw badRequest('Every assigned approver must be an existing user with the approver role.');
  }
}

async function replaceApprovers(client, reportId, approverIds) {
  await client.query('DELETE FROM report_approvers WHERE report_id = $1', [reportId]);
  if (approverIds.length) {
    await client.query(
      `INSERT INTO report_approvers (report_id, approver_id)
       SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`,
      [reportId, approverIds],
    );
  }
}

export async function createReport(user, { title, startDate, endDate, approverIds = [] }) {
  const id = await withTransaction(async (client) => {
    await assertValidApprovers(client, approverIds, user.id);
    const { rows } = await client.query(
      `INSERT INTO expense_reports (owner_id, title, start_date, end_date)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [user.id, title, startDate, endDate],
    );
    await replaceApprovers(client, rows[0].id, approverIds);
    return rows[0].id;
  });
  return getReport(id, user);
}

export async function updateReport(user, reportId, patch) {
  await withTransaction(async (client) => {
    const row = await lockVisibleReport(client, reportId, user);
    const editable = checkEditable(snapshot(row), user);
    if (!editable.ok) throw refusalError(editable);

    const startDate = patch.startDate ?? toIsoDate(row.start_date);
    const endDate = patch.endDate ?? toIsoDate(row.end_date);
    if (endDate < startDate) throw badRequest('End date must be on or after the start date.');

    // Shrinking the range must not strand existing lines outside it.
    const { rows: outside } = await client.query(
      `SELECT count(*)::int AS n FROM expense_lines
        WHERE report_id = $1 AND (expense_date < $2 OR expense_date > $3)`,
      [reportId, startDate, endDate],
    );
    if (outside[0].n > 0) {
      throw badRequest(`${outside[0].n} expense line(s) fall outside the new date range. Fix them first.`);
    }

    await client.query(
      `UPDATE expense_reports SET title = $2, start_date = $3, end_date = $4, updated_at = now()
        WHERE id = $1`,
      [reportId, patch.title ?? row.title, startDate, endDate],
    );
    if (patch.approverIds) {
      await assertValidApprovers(client, patch.approverIds, user.id);
      await replaceApprovers(client, reportId, patch.approverIds);
    }
  });
  return getReport(reportId, user);
}

export async function setArchived(user, reportId, archive) {
  await withTransaction(async (client) => {
    const row = await lockVisibleReport(client, reportId, user);
    const ok = checkArchive(snapshot(row), user, archive);
    if (!ok.ok) throw refusalError(ok);
    await client.query(
      `UPDATE expense_reports SET archived_at = ${archive ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1`,
      [reportId],
    );
  });
  return getReport(reportId, user);
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

function assertLineInRange(row, expenseDate) {
  const start = toIsoDate(row.start_date);
  const end = toIsoDate(row.end_date);
  if (expenseDate < start || expenseDate > end) {
    throw badRequest(`Expense date must be within the report's range (${start} to ${end}).`);
  }
}

async function lockEditable(client, reportId, user) {
  const row = await lockVisibleReport(client, reportId, user);
  const editable = checkEditable(snapshot(row), user);
  if (!editable.ok) throw refusalError(editable);
  return row;
}

export async function addLine(user, reportId, line) {
  await withTransaction(async (client) => {
    const row = await lockEditable(client, reportId, user);
    assertLineInRange(row, line.expenseDate);
    await client.query(
      `INSERT INTO expense_lines (report_id, expense_date, amount, category, description)
       VALUES ($1, $2, $3, $4, $5)`,
      [reportId, line.expenseDate, line.amount, line.category, line.description ?? ''],
    );
  });
  return getReport(reportId, user);
}

export async function updateLine(user, reportId, lineId, patch) {
  await withTransaction(async (client) => {
    const row = await lockEditable(client, reportId, user);
    const { rows } = await client.query(
      'SELECT * FROM expense_lines WHERE id = $1 AND report_id = $2',
      [lineId, reportId],
    );
    const line = rows[0];
    if (!line) throw notFound('Line not found');
    const expenseDate = patch.expenseDate ?? toIsoDate(line.expense_date);
    assertLineInRange(row, expenseDate);
    await client.query(
      `UPDATE expense_lines SET expense_date = $2, amount = $3, category = $4, description = $5
        WHERE id = $1`,
      [lineId, expenseDate, patch.amount ?? line.amount, patch.category ?? line.category,
        patch.description ?? line.description],
    );
  });
  return getReport(reportId, user);
}

export async function deleteLine(user, reportId, lineId) {
  await withTransaction(async (client) => {
    await lockEditable(client, reportId, user);
    const { rowCount } = await client.query(
      'DELETE FROM expense_lines WHERE id = $1 AND report_id = $2',
      [lineId, reportId],
    );
    if (!rowCount) throw notFound('Line not found');
  });
  return getReport(reportId, user);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

const TIMESTAMP_ON_ENTER = {
  submitted: 'submitted_at = now(), approved_at = NULL',
  approved: 'approved_at = now()',
  paid: 'paid_at = now()',
  draft: '', // reject: keep submitted_at so the deciding approver can still see it
};

/**
 * Attempt one transition inside an existing transaction. Returns the
 * lifecycle result instead of throwing, so bulk actions can collect a
 * per-report outcome. Throws only for "not found / not visible".
 */
export async function applyTransition(client, user, reportId, action, reason) {
  const row = await lockVisibleReport(client, reportId, user);
  const result = checkTransition({ action, report: snapshot(row), actor: user, reason });
  if (!result.ok) return result;

  const extra = TIMESTAMP_ON_ENTER[result.to];
  await client.query(
    `UPDATE expense_reports SET status = $2${extra ? ', ' + extra : ''}, updated_at = now() WHERE id = $1`,
    [reportId, result.to],
  );
  await client.query(
    `INSERT INTO report_events (report_id, actor_id, event_type, action, from_status, to_status, body)
     VALUES ($1, $2, 'status_change', $3, $4, $5, $6)`,
    [reportId, user.id, action, result.from, result.to, action === 'reject' ? reason.trim() : null],
  );

  // A new submission is a new alert cycle. A dismissal from an earlier
  // submission must not suppress the alert for this resubmitted report.
  if (action === 'submit') {
    await client.query('DELETE FROM alert_dismissals WHERE report_id = $1', [reportId]);
  }
  return result;
}

export async function transition(user, reportId, action, reason) {
  const result = await withTransaction((client) => applyTransition(client, user, reportId, action, reason));
  if (!result.ok) throw refusalError(result);
  return getReport(reportId, user);
}

// ---------------------------------------------------------------------------
// Timeline & comments
// ---------------------------------------------------------------------------

export async function addComment(user, reportId, body) {
  const { rows } = await query('SELECT owner_id, submitted_at FROM expense_reports WHERE id = $1', [reportId]);
  if (!rows[0] || !canView(rows[0], user)) throw notFound('Report not found');
  // Only the owner or an approver may comment (canView already implies this).
  if (Number(rows[0].owner_id) !== user.id && user.role !== 'approver') throw forbidden();
  await query(
    `INSERT INTO report_events (report_id, actor_id, event_type, body) VALUES ($1, $2, 'comment', $3)`,
    [reportId, user.id, body.trim()],
  );
  return getTimeline(user, reportId);
}

export async function getTimeline(user, reportId) {
  const { rows: r } = await query('SELECT owner_id, submitted_at FROM expense_reports WHERE id = $1', [reportId]);
  if (!r[0] || !canView(r[0], user)) throw notFound('Report not found');
  const { rows } = await query(
    `SELECT e.id, e.event_type, e.action, e.from_status, e.to_status, e.body, e.created_at,
            u.id AS actor_id, u.name AS actor_name, u.role AS actor_role
       FROM report_events e JOIN users u ON u.id = e.actor_id
      WHERE e.report_id = $1
      ORDER BY e.created_at, e.id`,
    [reportId],
  );
  return rows;
}

// ---------------------------------------------------------------------------

/** DATE columns arrive as 'YYYY-MM-DD' strings (see db/pool.js). */
function toIsoDate(d) {
  return String(d).slice(0, 10);
}
