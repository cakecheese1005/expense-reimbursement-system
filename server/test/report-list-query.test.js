import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReportListQuery } from '../src/domain/report-list-query.js';
import { HttpError } from '../src/lib/httpError.js';

const employee = { id: 11, role: 'employee' };
const approver = { id: 22, role: 'approver' };

test('employee list is scoped to own reports and excludes archived by default', () => {
  const built = buildReportListQuery(employee, { page: 1, limit: 20 });
  assert.match(built.itemsSql, /r\.owner_id = \$1/);
  assert.match(built.itemsSql, /r\.archived_at IS NULL/);
  assert.deepEqual(built.countValues, [11]);
  assert.deepEqual(built.values, [11, 20, 0]);
});

test('approver can query the full submitted queue and a separate assigned queue', () => {
  const all = buildReportListQuery(approver, { status: 'submitted' });
  assert.match(all.itemsSql, /r\.submitted_at IS NOT NULL/);
  assert.match(all.itemsSql, /r\.status = \$2::report_status/);

  const assigned = buildReportListQuery(approver, { assignedToMe: true });
  assert.match(assigned.itemsSql, /ra\.approver_id = \$1/);
  assert.match(assigned.itemsSql, /r\.status = 'submitted'/);
  assert.match(assigned.itemsSql, /r\.owner_id <> \$1/);
});

test('full queue includes the approver\'s own submitted reports; assigned queue does not', () => {
  const queue = buildReportListQuery(approver, { queueOnly: true });
  assert.match(queue.itemsSql, /r\.status = 'submitted'/);
  assert.doesNotMatch(queue.itemsSql, /r\.owner_id <> \$1/);

  const assigned = buildReportListQuery(approver, { assignedToMe: true });
  assert.match(assigned.itemsSql, /r\.owner_id <> \$1/);
});

test('search and filters are parameterized, not interpolated into SQL', () => {
  const built = buildReportListQuery(approver, {
    search: "%' OR 1=1 --",
    status: 'approved',
    ownerId: 77,
    approverId: 22,
    page: 2,
    limit: 10,
    sortBy: 'totalAmount',
    sortOrder: 'asc',
  });
  assert.deepEqual(built.countValues, [22, "%\u0025' OR 1=1 --%", 'approved', 77, 22]);
  assert.match(built.itemsSql, /r\.title ILIKE \$2/);
  assert.match(built.itemsSql, /r\.status = \$3::report_status/);
  assert.match(built.itemsSql, /ORDER BY r\.total_amount ASC, r\.id DESC/);
  assert.match(built.itemsSql, /LIMIT \$6 OFFSET \$7/);
  assert.doesNotMatch(built.itemsSql, /1=1/);
});

test('pagination reports deterministic SQL parameters', () => {
  const built = buildReportListQuery(employee, { page: 3, limit: 25, sortBy: 'status', sortOrder: 'desc' });
  assert.deepEqual(built.values, [11, 25, 50]);
  assert.match(built.itemsSql, /ORDER BY r\.status DESC, r\.id DESC/);
});

test('employees cannot filter another owner or request the approver queue', () => {
  assert.throws(() => buildReportListQuery(employee, { ownerId: 12 }), (err) =>
    err instanceof HttpError && err.status === 403);
  assert.throws(() => buildReportListQuery(employee, { assignedToMe: true }), (err) =>
    err instanceof HttpError && err.status === 403);
});

test('assigned queue cannot be combined with a non-submitted status', () => {
  assert.throws(() => buildReportListQuery(approver, { assignedToMe: true, status: 'approved' }), (err) =>
    err instanceof HttpError && err.status === 400);
});

test('sorting is restricted to supported columns and directions', () => {
  assert.throws(() => buildReportListQuery(employee, { sortBy: 'owner.email' }), HttpError);
  assert.throws(() => buildReportListQuery(employee, { sortOrder: 'sideways' }), HttpError);
});