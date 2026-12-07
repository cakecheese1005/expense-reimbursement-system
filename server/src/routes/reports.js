import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import * as reports from '../services/reports.js';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

export const CATEGORIES = ['travel', 'lodging', 'meals', 'transport', 'supplies', 'software', 'training', 'other'];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine(
  (s) => !Number.isNaN(Date.parse(s)),
  'Not a real date',
);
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
    approverIds: z.array(id).max(20).optional(),
  })
  .strict() // rejects e.g. a client-sent totalAmount or status outright
  .refine((r) => r.endDate >= r.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] });

const reportPatch = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    approverIds: z.array(id).max(20).optional(),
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

const transitionBody = z.object({ reason: z.string().max(1000).optional() });
const commentBody = z.object({ body: z.string().trim().min(1).max(2000) });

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
