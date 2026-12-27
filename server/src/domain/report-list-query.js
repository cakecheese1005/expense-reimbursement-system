import { badRequest, forbidden } from '../lib/httpError.js';

const SORT_COLUMNS = Object.freeze({
  submittedAt: 'r.submitted_at',
  status: 'r.status',
  totalAmount: 'r.total_amount',
});

const STATUSES = new Set(['draft', 'submitted', 'approved', 'paid']);

/**
 * Build parameterized SQL for the report list. Keeping this pure makes the
 * authorization/filter/sort contract independently testable without a DB.
 */
export function buildReportListQuery(user, filters = {}) {
  const values = [user.id];
  const where = [
    user.role === 'approver'
      ? '(r.owner_id = $1 OR r.submitted_at IS NOT NULL)'
      : 'r.owner_id = $1',
  ];

  if (!filters.includeArchived) where.push('r.archived_at IS NULL');

  const add = (value) => {
    values.push(value);
    return `$${values.length}`;
  };

  if (filters.search) {
    const p = add(`%${filters.search}%`);
    where.push(`r.title ILIKE ${p}`);
  }

  if (filters.status) {
    if (!STATUSES.has(filters.status)) throw badRequest('Invalid report status filter.');
    where.push(`r.status = ${add(filters.status)}::report_status`);
  }

  if (filters.ownerId !== undefined) {
    if (user.role !== 'approver' && Number(filters.ownerId) !== user.id) {
      throw forbidden('Employees can only filter reports belonging to themselves.');
    }
    where.push(`r.owner_id = ${add(filters.ownerId)}`);
  }

  if (filters.approverId !== undefined) {
    where.push(`EXISTS (
      SELECT 1 FROM report_approvers raf
       WHERE raf.report_id = r.id AND raf.approver_id = ${add(filters.approverId)}
    )`);
  }

  if (filters.queueOnly) {
    if (user.role !== 'approver') throw forbidden('Only approvers can view the approval queue.');
    if (filters.status && filters.status !== 'submitted') {
      throw badRequest('The approval queue only contains submitted reports.');
    }
    where.push("r.status = 'submitted'");
    // The full queue includes the approver's own submitted reports (goal 5:
    // "the full queue"). They are shown but never decidable: the lifecycle
    // check refuses them with OWN_REPORT, which bulk actions report per
    // report (goal 7).
  }

  if (filters.assignedToMe) {
    if (filters.status && filters.status !== 'submitted') {
      throw badRequest('The assigned-to-me queue only contains submitted reports.');
    }
    if (user.role !== 'approver') throw forbidden('Only approvers have an assigned queue.');
    where.push('EXISTS (SELECT 1 FROM report_approvers ram WHERE ram.report_id = r.id AND ram.approver_id = $1)');
    where.push("r.status = 'submitted'");
    where.push('r.owner_id <> $1');
  }

  const whereSql = where.join('\n AND ');
  const countSql = `SELECT count(*)::bigint AS total FROM expense_reports r WHERE ${whereSql}`;

  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'submittedAt'];
  if (!sortColumn) throw badRequest('sortBy must be submittedAt, status or totalAmount.');
  const sortDirection = (filters.sortOrder ?? 'desc').toLowerCase();
  if (!['asc', 'desc'].includes(sortDirection)) throw badRequest('sortOrder must be asc or desc.');

  const page = filters.page ?? 1;
  const limit = filters.limit ?? 20;
  if (!Number.isSafeInteger(page) || page < 1) throw badRequest('page must be a positive whole number.');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw badRequest('limit must be a whole number between 1 and 100.');
  }
  const offset = (page - 1) * limit;
  const limitParam = add(limit);
  const offsetParam = add(offset);
  const orderExpression = filters.sortBy === 'submittedAt' || !filters.sortBy
    ? `${sortColumn} ${sortDirection.toUpperCase()} NULLS LAST, r.id DESC`
    : `${sortColumn} ${sortDirection.toUpperCase()}, r.id DESC`;

  const itemsSql = `
    SELECT r.id, r.owner_id, owner.name AS owner_name, owner.email AS owner_email,
           r.title, r.start_date, r.end_date, r.status, r.total_amount,
           r.submitted_at, r.approved_at, r.paid_at, r.archived_at,
           r.created_at, r.updated_at,
           (SELECT count(*)::int FROM expense_lines el WHERE el.report_id = r.id) AS line_count,
           EXISTS (
             SELECT 1 FROM report_approvers ra
              WHERE ra.report_id = r.id AND ra.approver_id = $1
           ) AS assigned_to_me
      FROM expense_reports r
      JOIN users owner ON owner.id = r.owner_id
     WHERE ${whereSql}
     ORDER BY ${orderExpression}
     LIMIT ${limitParam} OFFSET ${offsetParam}`;

  return {
    countSql,
    countValues: values.slice(0, values.length - 2),
    itemsSql,
    values,
    page,
    limit,
  };
}