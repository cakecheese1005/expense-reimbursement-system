# System Architecture

## 1. Purpose and scope

The Expense Reimbursement Management System replaces email-and-spreadsheet reimbursement handling with a central workflow. Employees create expense reports with individual line items. Approvers review reports submitted by other users, make approval decisions, and record when an approved report has been paid. The system also provides searchable report queues, outstanding-reimbursement exports, dashboard summaries, an audit timeline and stale-approval alerts.

The application records a report as Paid; it does not execute a bank transfer. The required application roles are `employee` and `approver`.

## 2. Technology and runtime components

| Component | Main files | Responsibility | Where it runs |
|---|---|---|---|
| React client | `server/frontend/src/App.jsx`, `src/main.jsx` | Route setup, protected pages and application entry point | Browser; Vite on `localhost:5173` during local development |
| Authentication context | `server/frontend/src/context/AuthContext.jsx` | Login/register state, current user and JWT session | Browser |
| API client | `server/frontend/src/lib/api.js` | Sends HTTP requests to Express, attaches bearer token, handles responses and CSV downloads | Browser |
| Shared UI | `server/frontend/src/components/Layout.jsx`, `StatusBadge.jsx`, `Feedback.jsx` | Navigation, role-specific links, alert count, status labels and loading/error/empty feedback | Browser |
| Frontend pages | `server/frontend/src/pages/` | Login, dashboard, report list/create/detail, approval queue and stale alerts | Browser |
| Express application | `server/src/app.js`, `server/src/index.js` | HTTP server, JSON parsing, CORS, route mounting and centralized error handling | Node.js process on port `4000` locally |
| Authentication middleware/routes | `server/src/routes/auth.js`, `server/src/middleware/auth.js` | Registration, login, JWT verification and role enforcement | Express |
| Report HTTP layer | `server/src/routes/reports.js` | Zod request validation and report/queue/bulk/dashboard/alert API contracts | Express |
| Domain layer | `server/src/domain/` | Pure lifecycle rules, SQL query construction, bulk result shaping and CSV serialization | Imported by backend services |
| Service layer | `server/src/services/` | Ownership-aware report operations, database queries, transactions and aggregations | Express |
| Database access and migrations | `server/src/db/`, `server/migrations/` | PostgreSQL pool, transaction helper, migration runner, schema and indexes | Node.js / PostgreSQL |
| PostgreSQL | Tables, enums, constraints, indexes and triggers in `server/migrations/` | Persistent records and database-enforced invariants | PostgreSQL 17 locally; managed PostgreSQL is the intended deployment option |

The browser communicates with Express over HTTP using `Authorization: Bearer <token>`. The browser does not connect directly to PostgreSQL and never supplies an authoritative report total.

## 3. Backend module responsibilities

### Routes and middleware

- `server/src/routes/auth.js` exposes registration, login and current-user lookup.
- `server/src/routes/reports.js` exposes report CRUD, expense-line operations, lifecycle transitions, list/search, approver queues, bulk operations, CSV export, dashboard, alerts and comments/timeline.
- `server/src/middleware/auth.js` verifies the JWT, loads the user from PostgreSQL and reads the current role from the database on each protected request.
- `server/src/middleware/error.js` converts known application/validation errors into HTTP responses.
- `server/src/lib/httpError.js` supplies typed HTTP errors used by domain/service code.

### Domain modules

- `server/src/domain/lifecycle.js`: `checkTransition`, `checkEditable`, and `checkArchive` hold the report state and permission rules.
- `server/src/domain/report-list-query.js`: builds parameterized list/count SQL and whitelists sort columns and directions.
- `server/src/domain/bulk-results.js`: collects one result for each report in a bulk request.
- `server/src/domain/csv.js`: serializes rows, quotes CSV fields and protects spreadsheet consumers from formula injection.

### Services

- `server/src/services/reports.js`: report creation/read/update, expense lines, approver assignment, lifecycle transitions, comments and timeline.
- `server/src/services/report-list.js`: executes report-list count and page queries.
- `server/src/services/report-bulk.js`: processes individual bulk approval/rejection outcomes.
- `server/src/services/report-export.js`: retrieves approved, unpaid reports for CSV export.
- `server/src/services/report-dashboard.js`: calculates headline metrics, status/category groupings and weekly payment amounts.
- `server/src/services/report-alerts.js`: computes stale alerts at request time and records per-approver dismissals.

## 4. Request flows

### A. Login and authenticated requests

1. The browser sends email/password to `POST /api/auth/login`.
2. Express validates the body and looks up the user by case-insensitive email.
3. `bcryptjs` compares the submitted password with `users.password_hash`.
4. The server issues a JWT containing the user's ID as `sub`.
5. For a protected request, `requireAuth` verifies the bearer token and loads the user's current ID, email, name and role from `users`.
6. Role-specific handlers use `requireRole('approver')` where required. Public registration always creates an `employee`; a caller cannot self-select the approver role.

### B. Employee creates and submits a report

1. The React report form sends `POST /api/reports` with a title, date range and optional `approverIds`.
2. Zod validates the body. Strict schemas reject client-supplied fields such as `status` or `totalAmount`.
3. `createReport` starts a transaction, validates that selected approvers exist and have the `approver` role, and prevents the owner from assigning themselves.
4. The report row is inserted with the authenticated user as `owner_id`; approver assignments are inserted into `report_approvers`.
5. Each expense line is sent to `POST /api/reports/:id/lines`. The service checks that the actor owns the Draft report and that the expense date falls within the report's date range.
6. PostgreSQL's `expense_lines_total` trigger recalculates `expense_reports.total_amount` after each line insert/update/delete.
7. On submission, `POST /api/reports/:id/submit` invokes the lifecycle state machine inside a transaction. Empty reports are refused. On success, the report status and `submitted_at` are updated and a `report_events` row records the transition.

### C. Approver makes an individual or bulk decision

1. The browser sends an approval/rejection request with a bearer JWT.
2. The middleware confirms the user is an approver. The report service locks the report row using `SELECT ... FOR UPDATE`.
3. The service loads the owner, current status, line count, archive state and assigned approver IDs.
4. `checkTransition` validates the requested action, status, actor role, ownership, assignment eligibility and rejection reason.
5. A successful action updates the report and inserts the corresponding immutable `report_events` record in the same transaction.
6. Rejection changes the current status from `submitted` back to `draft`, while retaining the rejection reason and transition event.
7. For bulk operations, `report-bulk.js` repeats this flow in an independent transaction for every report ID. One refusal does not roll back unrelated successful decisions. The response contains counts and an individual result for every ID, including `OWN_REPORT` where applicable.

### D. Server-side report listing

1. React calls `GET /api/reports` with optional `search`, `status`, `ownerId`, `approverId`, `sortBy`, `sortOrder`, `page`, `limit` and `includeArchived` parameters.
2. Zod validates and bounds those parameters.
3. `buildReportListQuery` applies role visibility, creates parameter placeholders for user values, and maps supported sort fields (`submittedAt`, `status`, `totalAmount`) through a fixed whitelist.
4. `listReports` executes a count query and a limited page query in PostgreSQL.
5. The response returns `items`, `pagination` (`page`, `limit`, `total`, `totalPages`) and normalized filters. The browser does not download every report to perform filtering or pagination.

### E. Stale alerts and dismissal

1. React requests `GET /api/reports/alerts` as an approver.
2. The service selects submitted reports, not owned by the approver, that are either assigned to that approver or have no assigned approver at all, and whose `submitted_at` is older than `STALE_AFTER_DAYS`. Each row carries `assigned_to_me`.
3. A per-approver `alert_dismissals` row suppresses the alert until `REALERT_AFTER_DAYS` has elapsed.
4. `POST /api/reports/:id/alerts/dismiss` validates role, assignment, ownership, current submitted status and staleness before upserting the dismissal timestamp. Unassigned alerts are shown but cannot be dismissed, so the UI shows the Dismiss button only when `assigned_to_me` is true.
5. A fresh submission clears previous dismissal rows for that report, starting a new alert cycle. No scheduled worker is used; eligibility is calculated when the alert endpoint is read.

## 5. API surface

All paths below are mounted under `/api`. Protected routes require a bearer JWT.

### Authentication

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register an employee account |
| POST | `/api/auth/login` | Authenticate and issue JWT |
| GET | `/api/auth/me` | Return the authenticated user |

### Reports and expense lines

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/reports` | Role-visible report listing with server-side filters and pagination |
| GET | `/api/reports/categories` | Return allowed expense categories |
| GET | `/api/reports/approvers` | Return approvers available for assignment |
| POST | `/api/reports` | Create a Draft report |
| GET | `/api/reports/:id` | Read an accessible report, lines and approvers |
| PATCH | `/api/reports/:id` | Edit a Draft report |
| POST | `/api/reports/:id/archive` | Archive an eligible report |
| POST | `/api/reports/:id/restore` | Restore an archived report |
| POST | `/api/reports/:id/lines` | Add an expense line |
| PATCH | `/api/reports/:id/lines/:lineId` | Edit an expense line |
| DELETE | `/api/reports/:id/lines/:lineId` | Delete an expense line |

### Workflow, queue and audit

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/reports/:id/submit` | Submit an owned Draft |
| POST | `/api/reports/:id/approve` | Approve an eligible submitted report |
| POST | `/api/reports/:id/reject` | Reject with a required reason and return to Draft |
| POST | `/api/reports/:id/pay` | Mark an approved report as Paid |
| GET | `/api/reports/:id/timeline` | Read status-change history and comments |
| POST | `/api/reports/:id/comments` | Append a comment |
| GET | `/api/reports/queue` | Full submitted queue for approvers, including the approver's own reports (refused if acted on) |
| GET | `/api/reports/queue/assigned` | Submitted reports assigned to the current approver |
| POST | `/api/reports/bulk/approve` | Bulk approve with per-report outcomes |
| POST | `/api/reports/bulk/reject` | Bulk reject with required reason and per-report outcomes |

### Reporting and alerts

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/reports/export/reimbursements.csv` | Export approved, unpaid reimbursements |
| GET | `/api/reports/dashboard` | Headline metrics and breakdowns/chart data |
| GET | `/api/reports/alerts` | List stale reports assigned to the current approver or with no assigned approver |
| POST | `/api/reports/:id/alerts/dismiss` | Dismiss an assigned stale alert |
| GET | `/api/health` | Health-check endpoint |

## 6. Security and integrity boundaries

- The API derives the owner from the authenticated user; clients cannot assign a report to another owner.
- Employee report visibility is owner-scoped. Approvers may view their own reports and reports submitted at least once by other users; never-submitted drafts belonging to other users are not exposed.
- Approver role checks and self-approval prevention run on the server.
- When approvers are assigned, only assigned approvers can approve/reject. If a report has no assigned approvers, another approver (not the owner) may decide it.
- The lifecycle state machine returns explanatory refusal messages and codes such as `OWN_REPORT`, `NOT_ASSIGNED`, `WRONG_STATUS`, `REASON_REQUIRED` and `EMPTY_REPORT`.
- Money is stored as `NUMERIC(12,2)` and remains a decimal string through the `pg` driver.
- PostgreSQL triggers maintain report totals and prevent mutation of `report_events`.

### Queue visibility and self-owned reports

The full queue (`queueOnly`) includes every submitted report the approver can see, including their own. `QueuePage` tags an own report "Your report — another approver decides", and it can be selected for a bulk action. The server refuses it with `OWN_REPORT` while processing the rest, and the queue summary lists own-report refusals separately from other refusals. The assigned-to-me queue still excludes own reports, because an approver can never be an eligible decider for their own report. See decision 18 for the earlier version and why it was reversed.

### Database connection security

`server/src/db/pool.js` uses SSL when `DB_SSL=true`. If `DB_SSL_CA` holds the provider's CA certificate, the server certificate is verified; otherwise the connection is encrypted but unverified and the API logs a warning at startup.

## 7. Runtime and deployment topology

### Local development verified in this project session

- PostgreSQL 17 was configured locally through pgAdmin.
- Backend API is configured for port `4000`.
- Vite frontend is configured for port `5173`.
- The demo seed command completed successfully and created two employee and two approver accounts with sample reports.
- The employee dashboard rendered in the browser and displayed seeded report and analytics data.

### Hosted topology

| Component | Host | Notes |
|---|---|---|
| PostgreSQL | Supabase (managed) | Migrations and demo seed applied from the API deployment |
| Express API | Railway | `PORT`, `DATABASE_URL`, `DB_SSL`, optional `DB_SSL_CA`, `JWT_SECRET`, `CORS_ORIGIN`, alert thresholds and `DEMO_PASSWORD` set as environment variables |
| React frontend | Vercel | Root directory `server/frontend`; `VITE_API_URL` points at the Railway API; `vercel.json` rewrites every path to `index.html` so client-side routes survive a page refresh |

`CORS_ORIGIN` must equal the frontend's production domain. Vercel's per-deployment URLs (with a random suffix) can sit behind Vercel's login wall, so the public link is the project's production domain. The API health endpoint responds; the employee and approver workflows still need to be checked on the live site before they are described as verified.

## 8. Deliberately out of scope

- Actual bank transfers or payment-gateway integration: the app records that a report is Paid; transfer occurs outside it.
- Receipt OCR, mileage calculation, multi-currency conversion, corporate-card reconciliation, recurring expense templates and multi-level approval chains: optional stretch features deferred behind the mandatory goals.
- Microservices, a separate analytics database and a scheduled background worker: not justified for this assignment's scope; stale alerts are calculated at read time.
- Enterprise SSO, password reset and refresh-token rotation: beyond the initial email/password requirement and the time available.
