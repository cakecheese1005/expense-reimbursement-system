import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { query as dbQuery } from '../db/pool.js';
import * as reports from '../services/reports.js';
import { listReports } from '../services/report-list.js';
import { bulkTransition } from '../services/report-bulk.js';
import { exportReimbursements } from '../services/report-export.js';
import { getDashboard } from '../services/report-dashboard.js';
import { getStaleAlerts, dismissStaleAlert } from '../services/report-alerts.js';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

export const CATEGORIES = ['travel', 'lodging', 'meals', 'transport', 'supplies', 'software', 'training', 'other'];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((value) => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}, 'Not a real calendar date');
// Money as a decimal string with at most 2 places. Numbers are accepted and
// converted, but never via float arithmetic on our side.
const money = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((s) => /^\d{1,10}(\.\d{1,2})?$/.test(s), 'Amount must be a positive number with up to 2 decimals')
  .refine((s) => Number(s) > 0, 'Amount must be greater than zero');
const id = z.coerce.number().int().positive();

const reportCreate = z
  .object({
    title: z.string().trim().min(1).max(200),
    startDate: isoDate,
    endDate: isoDate,
    approverIds: z.array(id).max(100).optional(),
  })
  .strict() // rejects e.g. a client-sent totalAmount or status outright
  .refine((r) => r.endDate >= r.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] });

const reportPatch = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    approverIds: z.array(id).max(100).optional(),
  })
  .strict();

const lineCreate = z
  .object({
    expenseDate: isoDate,
    amount: money,
    category: z.enum(CATEGORIES),
    description: z.string().trim().max(500).optional(),
  })
  .strict();
const linePatch = lineCreate.partial().strict();

const transitionBody = z.object({ reason: z.string().max(1000).optional() }).strict();
const commentBody = z.object({ body: z.string().trim().min(1).max(2000) }).strict();

const optionalPositiveId = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional();
const listQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['draft', 'submitted', 'approved', 'paid']).optional(),
  ownerId: optionalPositiveId,
  approverId: optionalPositiveId,
  sortBy: z.enum(['submittedAt', 'status', 'totalAmount']).default('submittedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  includeArchived: z.enum(['true', 'false']).transform((value) => value === 'true').default(false),
  assignedToMe: z.enum(['true', 'false']).transform((value) => value === 'true').default(false),
}).strict();
const bulkIds = z.array(id).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, 'Report IDs must be unique');
const bulkApproveBody = z.object({ reportIds: bulkIds }).strict();
const bulkRejectBody = z.object({ reportIds: bulkIds, reason: z.string().trim().min(1).max(1000) }).strict();

// Small helper so each route is one line of intent.
const handle = (fn) => async (req, res, next) => {
  try {
    const out = await fn(req, res);
    if (out !== undefined) res.json(out);
  } catch (err) {
    next(err);
  }
};

reportsRouter.get('/categories', (_req, res) => res.json(CATEGORIES));

// The report list is always filtered in PostgreSQL. Query parameters are
// validated and bounded before they reach the query builder.
reportsRouter.get('/', handle((req) => listReports(req.user, listQuerySchema.parse(req.query))));

// All submitted reports that are actionable by someone other than the owner.
reportsRouter.get('/queue', requireRole('approver'), handle((req) => {
  const filters = listQuerySchema.parse(req.query);
  return listReports(req.user, { ...filters, status: 'submitted', queueOnly: true, includeArchived: false });
}));

// The personal queue is the subset explicitly assigned to the signed-in approver.
reportsRouter.get('/queue/assigned', requireRole('approver'), handle((req) => {
  const filters = listQuerySchema.parse(req.query);
  return listReports(req.user, { ...filters, status: 'submitted', assignedToMe: true, includeArchived: false });
}));

reportsRouter.get('/approvers', handle(async (req) => {
  const { rows } = await dbQuery(
    `SELECT id, name, email FROM users WHERE role = 'approver' AND id <> $1 ORDER BY name, id`,
    [req.user.id],
  );
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}));

reportsRouter.get('/dashboard', handle((req) => getDashboard(req.user)));
reportsRouter.get('/alerts', requireRole('approver'), handle((req) => getStaleAlerts(req.user)));
reportsRouter.post('/:id/alerts/dismiss', requireRole('approver'), handle((req) =>
  dismissStaleAlert(req.user, id.parse(req.params.id))));

reportsRouter.post('/bulk/approve', requireRole('approver'), handle((req) => {
  const body = bulkApproveBody.parse(req.body);
  return bulkTransition(req.user, body.reportIds, 'approve');
}));
reportsRouter.post('/bulk/reject', requireRole('approver'), handle((req) => {
  const body = bulkRejectBody.parse(req.body);
  return bulkTransition(req.user, body.reportIds, 'reject', body.reason);
}));

reportsRouter.get('/export/reimbursements.csv', requireRole('approver'), async (req, res, next) => {
  try {
    const csv = await exportReimbursements(req.user);
    res.status(200);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=\"reimbursements-due.csv\"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

reportsRouter.post('/', handle(async (req, res) => {
  res.status(201);
  return reports.createReport(req.user, reportCreate.parse(req.body));
}));

reportsRouter.get('/:id', handle((req) => reports.getReport(id.parse(req.params.id), req.user)));

reportsRouter.patch('/:id', handle((req) =>
  reports.updateReport(req.user, id.parse(req.params.id), reportPatch.parse(req.body))));

reportsRouter.post('/:id/archive', handle((req) => reports.setArchived(req.user, id.parse(req.params.id), true)));
reportsRouter.post('/:id/restore', handle((req) => reports.setArchived(req.user, id.parse(req.params.id), false)));

reportsRouter.post('/:id/lines', handle(async (req, res) => {
  res.status(201);
  return reports.addLine(req.user, id.parse(req.params.id), lineCreate.parse(req.body));
}));
reportsRouter.patch('/:id/lines/:lineId', handle((req) =>
  reports.updateLine(req.user, id.parse(req.params.id), id.parse(req.params.lineId), linePatch.parse(req.body))));
reportsRouter.delete('/:id/lines/:lineId', handle((req) =>
  reports.deleteLine(req.user, id.parse(req.params.id), id.parse(req.params.lineId))));

// One endpoint per action keeps the URL readable in logs: POST /reports/7/approve
for (const action of ['submit', 'approve', 'reject', 'pay']) {
  reportsRouter.post(`/:id/${action}`, handle((req) =>
    reports.transition(req.user, id.parse(req.params.id), action, transitionBody.parse(req.body ?? {}).reason)));
}

reportsRouter.get('/:id/timeline', handle((req) => reports.getTimeline(req.user, id.parse(req.params.id))));
reportsRouter.post('/:id/comments', handle(async (req, res) => {
  res.status(201);
  return reports.addComment(req.user, id.parse(req.params.id), commentBody.parse(req.body).body);
}));
