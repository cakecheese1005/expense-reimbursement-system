# Express + PostgreSQL API

## Run

```bash
npm ci
# Copy .env.example to .env and configure DATABASE_URL, JWT_SECRET and DEMO_PASSWORD.
npm run migrate
npm run seed:demo
npm test
npm run dev
```

Health check: `GET /api/health`.

## Structure

- `src/routes/` — Express endpoints and Zod request validation.
- `src/services/` — database access, transactions and reporting workflows.
- `src/domain/` — pure lifecycle, report query, bulk result and CSV logic.
- `src/middleware/` — JWT authentication, role enforcement and error handling.
- `src/db/` — PostgreSQL pool, migration runner and demo data seeder.
- `migrations/` — forward-only schema and index migrations.
- `test/` — Node built-in unit tests.
- `frontend/` — React/Vite client (run separately).

## Report listing

`GET /api/reports` supports `search`, `status`, `ownerId`, `approverId`, `sortBy`, `sortOrder`, `page`, `limit` and `includeArchived`. Filtering, count and pagination are executed in PostgreSQL. `sortBy` is whitelisted; page and limit are bounded (limit maximum 100).

Approver queues:

- `GET /api/reports/queue` — all submitted reports awaiting another person's decision.
- `GET /api/reports/queue/assigned` — only submitted reports assigned to the signed-in approver.

## Bulk operations and exports

- `POST /api/reports/bulk/approve` — `{ "reportIds": [1, 2] }`
- `POST /api/reports/bulk/reject` — `{ "reportIds": [1, 2], "reason": "Missing business purpose" }`
- `GET /api/reports/export/reimbursements.csv` — approved, unpaid reports only.

Each bulk report is processed in an independent transaction. The response includes a success/refusal result for each report ID, including `OWN_REPORT` when the approver owns the selected report.

## Dashboard and alerts

- `GET /api/reports/dashboard` — counts, reimbursement due, status/category breakdowns and eight weekly payment buckets.
- `GET /api/reports/alerts` — approver-specific stale reports.
- `POST /api/reports/:id/alerts/dismiss` — dismiss an alert for a report assigned to the current approver.

Configure `STALE_AFTER_DAYS` and `REALERT_AFTER_DAYS` in `.env`. A new submission clears old dismissal rows to begin a fresh alert cycle.

## Demo seed

Set `DEMO_PASSWORD` (at least 12 characters) and run `npm run seed:demo`. The script creates two employees, two approvers and reports in Draft, Submitted, Approved and Paid states. It is safe to rerun for its named demo reports; do not use it as a production user-provisioning tool.
