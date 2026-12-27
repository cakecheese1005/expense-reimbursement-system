# AI Prompts & Usage Log

## How AI was used

I used ChatGPT as a development assistant during the build, and Claude for a later review of the finished repository, for requirements analysis, design reviews, backend implementation support, frontend scaffolding, and local troubleshooting. I remained responsible for choosing the stack, defining the business rules, deciding the implementation order, reviewing generated changes, and checking the application locally.

**Logging note:** The prompts below are cleaned, project-specific reconstructions of the requests made during development conversations. They preserve the actual tasks and constraints discussed, but are not presented as verbatim chat transcripts.

## Project context and constraints supplied across the work

The project is an Expense Reimbursement Management System for a mid-sized company. Employees create reports containing expense lines; an eligible approver reviews them; the organization tracks approved-but-unpaid reimbursements. The mandatory scope is the ten goals in the BUSY assignment.

The implementation retained the existing stack and repository:

- Frontend: React 18, Vite, React Router.
- Backend: Node.js, Express 5, Zod.
- Database: PostgreSQL using the `pg` driver and SQL migrations.
- Authentication: JWT and bcrypt.
- Tests: Node.js built-in test runner.

Constraints repeatedly applied to assistance:

1. Preserve the existing Express/PostgreSQL project; do not rebuild it in another framework.
2. Treat the assignment README as the source of truth for mandatory behaviour.
3. Enforce ownership, role checks, approver eligibility and lifecycle transitions on the server.
4. Calculate report totals on the server/database; do not trust client-supplied totals.
5. Perform report search, filtering, sorting and pagination in PostgreSQL.
6. Preserve audit history and return a rejected report to Draft while recording the rejection event and reason.
7. Do not claim a feature is complete merely because a service file or UI screen exists; check route registration and actual behaviour.
8. Avoid unnecessary dependencies and optional features while the required workflows remain incomplete.
9. Keep secrets in local/host environment variables; do not commit `.env` files.
10. Explain assumptions and identify anything that has not been verified against the database or through the UI.

---

## 1. Requirements analysis and business workflow

### Prompt (cleaned reconstruction)

> Read the BUSY Expense Reimbursement assignment and explain the business problem before proposing implementation details. Identify the actors, their responsibilities, and the end-to-end reimbursement cycle. Extract all ten mandatory goals and translate each into user stories, acceptance criteria, and negative/edge cases. Keep the two specified roles (`employee` and `approver`) distinct, explain why approval and payment are separate states, and distinguish the application's payment tracking from an actual bank transfer. Do not add requirements that are not in the assignment; label any assumptions that need a product decision.

### What I got

- A business explanation of employee-paid business expenses, report submission, approval/rejection and payment tracking.
- A ten-goal breakdown covering accounts, reports, lines, lifecycle, approver assignment, server-side listing, bulk actions, dashboard, audit history and stale alerts.
- Examples separating `APPROVED` from `PAID` and illustrating rejection/resubmission.

### What I reviewed or refined

- Clarified that the deliverable is a business workflow management system, not an expense calculator or payment gateway.
- Kept the two required roles rather than introducing a mandatory third finance role.
- Kept actual money transfer outside the application's scope; the system records the Paid state.
- Revisited the initial suggestion to keep a persistent `REJECTED` status. The assignment says rejection returns the report to Draft, so the rejection is retained as an immutable history event while the current report state returns to Draft.

## 2. Architecture, schema, user stories and documentation scope

### Prompt (cleaned reconstruction)

> Based on the ten assignment goals, help design the system architecture, PostgreSQL schema, API responsibilities and implementation plan. Cover employee and approver user stories, happy paths, invalid actions, ownership and authorization boundaries, concurrent approval attempts, reporting queries, audit immutability, alert dismissal/re-alerting, and what should deliberately remain out of scope. Use the existing Express and PostgreSQL stack. Map the design into the five documentation templates supplied by BUSY rather than inventing extra submission documents.

### What I got

- A proposed modular backend architecture with React/Vite, Express, domain logic, services and PostgreSQL.
- A relational model involving `users`, `expense_reports`, `expense_lines`, `report_approvers`, `report_events` and `alert_dismissals` (plus the migration tracking table).
- Discussion of one-to-many and many-to-many relationships, database constraints, application-level authorization, indexes and scaling risks.
- A suggested implementation sequence and explicit exclusions such as OCR, mileage, multi-currency and payment-gateway integration.

### What I reviewed or refined

- Rejected the initial idea of submitting an additional, lengthy standalone design document. The assignment supplied five templates; the design content was mapped into `architecture.md`, `schema.md`, `plan.md`, `decisions.md` and `ai-prompts.md`.
- Treated the assignment's 12 hours as an effort guide, not a hard deadline or a claim about actual time spent.
- Required documentation to describe implemented behaviour accurately and to distinguish proposals from completed work.

## 3. Existing repository inspection and stack preservation

### Prompt (cleaned reconstruction)

> Inspect the uploaded Day 1 project ZIP and the existing GitHub repository. Inventory the implemented backend routes, services, domain logic, migrations, tests and documentation. Map each of the ten assignment goals to what is already implemented, partially implemented, or missing. Do not assume that a feature works merely because a filename exists. Preserve the current Express/PostgreSQL stack and existing Git history; recommend incremental changes instead of a rewrite.

### What I got

- A codebase inventory identifying the existing Express server, PostgreSQL schema, JWT/bcrypt authentication, report CRUD, expense-line handling, lifecycle logic, approver assignment, comments and report-event history.
- Identification of gaps in report listing, bulk operations, CSV export, dashboard aggregation, stale-alert endpoints, frontend integration and deployment evidence.
- A recommendation to continue with Express rather than switch to FastAPI after the original project had already been built in Node.js.

### What I reviewed or refined

- Retained Express 5 and PostgreSQL instead of changing frameworks late in the assignment.
- Insisted on distinguishing an implemented service from an exposed API route and from an end-to-end verified feature.
- Preserved the original repository and incremental Git history rather than replacing it with a ZIP snapshot.

## 4. Backend reporting, bulk actions and alert logic

### Prompt (cleaned reconstruction)

> Extend the existing Express/PostgreSQL backend to cover the missing BUSY reporting goals without rewriting existing authentication, report CRUD or lifecycle code. Design a parameterized report-list query with title search, status/owner/approver filters, a whitelist of sortable fields, pagination and a total matching count. Add full and assigned approver queues, per-report bulk approve/reject outcomes, CSV export limited to approved unpaid reports, dashboard aggregations, and stale-alert listing/dismissal/re-alerting. Keep authorization and lifecycle checks server-side, use the existing transaction and row-locking patterns, validate request inputs, and add focused tests. Show exactly which files and routes are changed.

### What I got

The reporting implementation was prepared around these modules:

- `server/src/domain/report-list-query.js`
- `server/src/domain/bulk-results.js`
- `server/src/domain/csv.js`
- `server/src/services/report-list.js`
- `server/src/services/report-bulk.js`
- `server/src/services/report-export.js`
- `server/src/services/report-dashboard.js`
- `server/src/services/report-alerts.js`
- `server/migrations/002_reporting_indexes.sql`

The planned/exposed API surface included:

- `GET /api/reports`
- `GET /api/reports/queue`
- `GET /api/reports/queue/assigned`
- `GET /api/reports/approvers`
- `POST /api/reports/bulk/approve`
- `POST /api/reports/bulk/reject`
- `GET /api/reports/export/reimbursements.csv`
- `GET /api/reports/dashboard`
- `GET /api/reports/alerts`
- `POST /api/reports/:id/alerts/dismiss`

### What I reviewed or refined

- **Important correction:** An early Day 2 package contained the new service modules, but the matching Express endpoints were not all registered in `server/src/routes/reports.js`. An earlier response described the endpoints as added before this was verified. A subsequent repository review identified the missing route wiring, and a later working copy registered the handlers.
- A CSV query was found to pass an unused parameter despite having no matching placeholder. The later correction removed the unused parameter and kept the export scoped to approved, unpaid reports.
- Request validation was added for report-list filters/pagination and bulk IDs.
- Alert dismissal was reset on a fresh submission so an old dismissal would not suppress alerts for a new submission cycle.
- Demo seeding was added through `server/src/db/seedDemo.js` and the `seed:demo` package script.
- The full approval queue's treatment of approver-owned reports was identified as an unresolved specification alignment issue. BUSY requires a mixed bulk selection to report a specific self-ownership refusal while processing other reports. The queue should not silently hide a report if doing so prevents that requirement from being exercised. This behaviour must be verified and corrected consistently across the query, UI and bulk API.

## 5. Frontend scaffolding and UI integration

### Prompt (cleaned reconstruction)

> Build a straightforward React 18 + Vite frontend inside the existing repository at `server/frontend/`. Connect it to the existing Express API through a shared API client using `VITE_API_URL`. Add authentication state and protected routing, with navigation that changes according to whether the logged-in user is an employee or approver. Provide pages for login/registration, dashboards, report listing, report creation, report details, approval queues and stale alerts. Implement the employee-to-approver workflow using the actual API contract; do not invent backend responses or add a second backend. Prioritise complete required workflows over animations or optional visual features.

### What I got

The frontend scaffold included:

- `src/App.jsx` and `src/main.jsx` for application entry and routing.
- `src/context/AuthContext.jsx` for authentication/session state.
- `src/lib/api.js` for API requests and bearer-token handling.
- `src/components/Layout.jsx` for the sidebar, navigation, profile and alert badge.
- `src/components/StatusBadge.jsx` and `src/components/Feedback.jsx` for reusable UI elements.
- `src/pages/AuthPage.jsx`.
- `src/pages/DashboardPage.jsx`.
- `src/pages/ReportsPage.jsx`.
- `src/pages/CreateReportPage.jsx`.
- `src/pages/ReportDetailPage.jsx`.
- `src/pages/QueuePage.jsx`.
- `src/pages/AlertsPage.jsx`.
- `src/styles.css` for application styling.

### What I reviewed or refined

- Kept the frontend nested under `server/frontend/` because that was the supplied project structure at the time; no last-minute repository restructure was needed.
- Reviewed the API base URL against the local backend port: `http://localhost:4000/api`.
- **Frontend runtime correction:** `Layout.jsx` referenced `ChartNoAxesCombined` and `WalletCards` without corresponding imports. These were replaced with already imported `LayoutDashboard` and `Wallet` icons. The user requested and received a complete corrected `Layout.jsx` rather than only two isolated snippets.
- A registration attempt displayed `Failed to fetch` while frontend/backend connectivity was not working. After local environment/database setup and starting both applications, the employee dashboard rendered successfully with seeded data.
- The actual browser console stack trace for the original blank screen was not captured, so the icon correction is recorded as a concrete code correction, not as a proven sole root cause.

## 6. Local database setup, demo data and troubleshooting

### Prompt (cleaned reconstruction)

> Guide me through local setup on Windows/VS Code using the project's actual scripts and environment variables. Help configure PostgreSQL 17, create the `expense_reimbursement` database, set `server/.env` and `server/frontend/.env`, run migrations and demo seeding, start Express and Vite in separate terminals, and troubleshoot connection or browser errors. Do not ask me to expose database passwords or JWT secrets.

### What I got

The local environment was configured using:

- PostgreSQL 17 through pgAdmin 4.
- Backend port `4000`.
- Frontend Vite port `5173`.
- `DATABASE_URL`, `DB_SSL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `STALE_AFTER_DAYS`, `REALERT_AFTER_DAYS` and `DEMO_PASSWORD`.
- Frontend `VITE_API_URL=http://localhost:4000/api`.

The demo seeder successfully printed `Demo data is ready.` and listed two employee and two approver accounts. The browser subsequently displayed the employee dashboard for Aarav Sharma, including an awaiting-approval count, reimbursement total, payment activity chart and expense-category breakdown.

### What I reviewed or refined

- The first connection attempt failed with `password authentication failed for user "postgres"` because the placeholder/example password in `DATABASE_URL` did not match the local PostgreSQL password.
- `psql` was initially not recognised by Windows because PostgreSQL's `bin` folder was not on PATH. The absolute PostgreSQL 17 `psql.exe` path was suggested.
- A separate application database role was suggested while the password was forgotten, but this was not needed after the original password was remembered. The project continued using the existing `postgres` account.
- Frontend dependency installation added 70 packages and reported one moderate and one high npm audit vulnerability. A forced `npm audit fix --force` was deliberately avoided to reduce the risk of breaking dependency changes.
- The user later confirmed successful demo seeding and a functioning dashboard. The visible dashboard establishes local rendering and some API/database connectivity, but it does not establish that every endpoint and edge case passed end-to-end tests.

---

## 7. Post-submission review against the brief

### Prompt (cleaned reconstruction)

> Here is my repository and the original assignment ZIP. Explain the backend, database and frontend file by file, tell me which errors are present, and compare the code with the brief goal by goal. Then fix the errors.

### What I got

- A walkthrough of every backend, database and frontend file, and the request path for each workflow.
- Three code gaps against the brief: the full queue hid the approver's own reports, so goal 7's `OWN_REPORT` refusal could never be triggered from the UI; stale alerts ignored reports with no assigned approver (goal 10); and the dashboard excluded archived reports from some figures but not from the weekly-payments chart.
- Two deployment findings: the Vercel per-deployment link redirected to a Vercel login page, and there was no SPA rewrite, so refreshing a client route could 404. It also flagged `rejectUnauthorized: false` in the database pool.
- Updated versions of `report-list-query.js`, `report-alerts.js`, `report-dashboard.js`, `pool.js`, `config.js`, `QueuePage.jsx`, `AlertsPage.jsx`, `.env.example`, a new `vercel.json`, a new unit test and doc updates. `npm test` (27 passing) and a production frontend build were run against the changes.

### What I reviewed or refined

- Decision 18 had suggested showing own reports with a disabled checkbox. That would still have prevented the `OWN_REPORT` case, so own reports stay selectable and the server's refusal is the enforcement.
- Dismissal stays limited to assigned approvers, matching the brief's wording, even though alerts now include unassigned reports. The UI hides Dismiss for those.
- Certificate verification was made optional (`DB_SSL_CA`) rather than mandatory, so the existing deployment keeps working.
- **What went wrong:** my first commit of these changes contained only the five backend files. The deployed backend then returned unassigned alerts while the old `AlertsPage` still offered Dismiss on them, which the server refused. Comparing the pushed commit with the intended file list caught it, and the frontend, test and doc files were committed afterwards.
- I chose not to change who can mark a report Paid; it stays a documented decision (decision 11).

## Prompt-engineering practices used

The prompts became more effective as the project moved from requirements to implementation:

1. **Ground prompts in the assignment:** use the ten BUSY goals and exact acceptance rules rather than asking for a generic expense tracker.
2. **Supply repository context:** provide the existing ZIP, GitHub repository, stack and folder structure before asking for code changes.
3. **Specify invariants:** state ownership, self-approval prevention, lifecycle rules, database-calculated totals, append-only history and server-side querying explicitly.
4. **Request traceable changes:** ask for exact file names, route paths, SQL changes, tests and commands rather than broad claims that a feature is complete.
5. **Require negative cases:** include invalid transitions, unauthorized access, mixed bulk selections, stale-alert recurrence and concurrent approval attempts.
6. **Validate the output:** inspect whether service functions are actually mounted in Express, run tests, apply changes to the existing Git repository and test the local application.
7. **Separate implementation from verification:** mark code as implemented, unit-tested, database-tested or end-to-end verified instead of treating these as equivalent.

The main lesson was that a detailed prompt helps produce a useful implementation, but reviewing the actual repository and testing the result are still necessary. In particular, the missing Express route registration and the unresolved frontend icon references demonstrated why generated code must be checked against the running project.
