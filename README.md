# Expense Reimbursement Management System

A role-based web application for submitting, reviewing and tracking employee business expenses. It replaces email-and-spreadsheet reimbursement requests with a structured workflow, server-enforced approval rules, a searchable report register and an auditable history.

> **Project status:** The application is publicly deployed. [Live application](https://expense-reimbursement-system-o4elzjdb2.vercel.app) | [API health](https://expense-reimbursement-system-production.up.railway.app/api/health). The frontend is hosted on Vercel, the Express API on Railway, and PostgreSQL on Supabase. See [`SUBMISSION.md`](./SUBMISSION.md) for demo-account details and the current verification status.

**Repository:** [cakecheese1005/expense-reimbursement-system](https://github.com/cakecheese1005/expense-reimbursement-system)

## Contents

- [Problem and solution](#problem-and-solution)
- [Roles and workflow](#roles-and-workflow)
- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment configuration](#environment-configuration)
- [Demo accounts and sample data](#demo-accounts-and-sample-data)
- [API reference](#api-reference)
- [Testing](#testing)
- [Implementation notes and known limitations](#implementation-notes-and-known-limitations)
- [Development workflow](#development-workflow)
- [License and contact](#license-and-contact)

## Problem and solution

In a manual reimbursement process, employees send spreadsheets and receipt details by email, managers approve through email replies, and finance tracks unpaid amounts separately. This makes it difficult to know what is awaiting approval, what has been approved but not paid, and who is responsible for the next action. It also creates a risk of self-approval and makes rejected requests easy to lose.

This application centralises that process. Employees create reports containing dated expense lines; approvers review eligible reports; and the organisation can inspect payment obligations, status history and spending summaries from one application.

The application records when a report is marked as paid. It does **not** initiate bank transfers or process payments.

## Roles and workflow

The application has two roles:

| Role | Capabilities |
|---|---|
| Employee | Create and manage their own draft reports, add expense lines, submit reports, view their report history and comment on reports they can access. |
| Approver | Use employee capabilities for their own reports, review reports submitted by other employees, approve or reject eligible reports, mark approved reports as paid, use approval queues and reporting tools. |

Role checks and report ownership rules are enforced by the Express API. Hiding a button in React is not treated as an authorization control.

### Report lifecycle

```text
DRAFT ── submit ──> SUBMITTED ── approve ──> APPROVED ── pay ──> PAID
                         │
                         └── reject (reason required) ──> DRAFT
```

A rejection is stored as an immutable timeline event; the report returns directly to `draft` so its owner can correct it and submit it again. An approver cannot approve, reject or mark their own report as paid. If a report has assigned approvers, only an assigned approver may make the approval/rejection decision. When no approver is assigned, another approver (not the owner) may decide it.

## Features

### Accounts and access control

- Email/password registration and login using bcrypt password hashes.
- JWT authentication for protected API routes.
- Public self-registration always creates an `employee` account; approver accounts are provisioned separately.
- Server-side ownership and role checks, including prevention of self-approval.

### Expense reports and lines

- Create reports with a title and date range.
- Add, edit and remove expense lines while a report is a draft.
- Each line has an expense date, positive amount, category and description.
- Categories are restricted to `travel`, `lodging`, `meals`, `transport`, `supplies`, `software`, `training` and `other`.
- PostgreSQL maintains `total_amount` from the expense lines with a trigger; the client cannot set the authoritative report total.
- Archive and restore eligible reports without deleting their history. The current lifecycle implementation permits archiving Draft and Paid reports, but not Submitted or Approved reports with outstanding obligations.

### Approval and reporting

- Assign multiple eligible approvers to a report; an approver can be assigned to multiple reports.
- View a submitted approval queue and an assigned-to-me queue.
- Search report titles and filter by status, owner and approver.
- Sort by submitted date, status or total amount, with server-side pagination and total-match counts.
- Bulk approve or reject reports with individual success/refusal results.
- Export approved, unpaid reports as CSV.
- View dashboard metrics, status/category summaries and weekly paid-reimbursement totals for the last eight weeks.

### Auditability and alerts

- A report timeline records status changes, actors, old/new statuses, rejection reasons and comments.
- `report_events` is append-only; database triggers reject updates, deletes and truncation.
- Stale approval alerts are calculated from submission and dismissal timestamps.
- Assigned approvers can dismiss an alert. It becomes eligible to appear again after the configured re-alert interval if the report remains Submitted.
- A fresh submission clears prior dismissals so the new approval cycle can generate a new alert.

## Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 18, Vite, React Router, lucide-react | User interface, navigation and role-aware screens |
| Backend | Node.js, Express 5 | HTTP API and business workflow orchestration |
| Validation | Zod | Request validation and rejection of unexpected fields |
| Authentication | JWT, bcryptjs | Authentication and password hashing |
| Database | PostgreSQL, `pg` | Relational data, transactions, constraints, triggers and reporting queries |
| Tests | Node.js built-in test runner | Domain and utility unit tests |

## Architecture

```text
Browser (React + Vite)
        │  HTTP requests + Bearer JWT
        ▼
Express API (authentication, validation, authorization)
        │
        ▼
Domain rules and service layer
        │  parameterized SQL / transactions
        ▼
PostgreSQL
```

The browser does not connect directly to PostgreSQL. Express validates requests, authenticates the caller, applies ownership/role/lifecycle checks, and calls the service layer. PostgreSQL enforces relational constraints, maintains report totals and protects the event timeline.

For example, submitting a report follows this path:

1. React sends `POST /api/reports/:id/submit` with the user's JWT.
2. Express authenticates the user and parses the report ID and request body.
3. The report service locks the report row with `SELECT ... FOR UPDATE`.
4. The lifecycle domain function checks ownership, status, archive state and whether the report contains at least one expense line.
5. A valid transition updates the report and inserts a `report_events` row in the same database transaction.
6. Express returns the updated report to React.

## Deployment

The application is deployed using the following services:

| Component | Provider | URL / details |
|---|---|---|
| Frontend | Vercel | [Open the live application](https://expense-reimbursement-system-o4elzjdb2.vercel.app) |
| Backend API | Railway | [API health endpoint](https://expense-reimbursement-system-production.up.railway.app/api/health) |
| Database | Supabase | Managed PostgreSQL database; connection credentials are stored as private deployment environment variables. |

The frontend production build uses the API base URL:

```text
https://expense-reimbursement-system-production.up.railway.app/api
```

Use the `/api/health` URL only to check API availability; do not use it as the frontend's `VITE_API_URL` value. Local development continues to use `http://localhost:4000/api` as described in the setup instructions.

See [`SUBMISSION.md`](./SUBMISSION.md) for demo credentials and the assignment's feature-verification checklist.

## Project structure

```text
.
├── README.md
├── SUBMISSION.md
├── .gitignore
├── docs/
│   ├── architecture.md
│   ├── schema.md
│   ├── plan.md
│   ├── decisions.md
│   └── ai-prompts.md
└── server/
    ├── migrations/
    │   ├── 001_init.sql
    │   └── 002_reporting_indexes.sql
    ├── src/
    │   ├── domain/       # lifecycle, list-query, bulk-result and CSV rules
    │   ├── services/     # report, list, bulk, export, dashboard and alert logic
    │   ├── routes/       # authentication and report HTTP routes
    │   ├── middleware/   # JWT authentication, role checks and error handling
    │   ├── db/           # PostgreSQL pool, migrations and demo seed
    │   └── lib/          # shared HTTP errors and utilities
    ├── test/             # domain and utility unit tests
    └── frontend/
        ├── src/
        │   ├── pages/    # auth, dashboard, reports, detail, queue and alerts
        │   ├── components/
        │   ├── context/  # authentication state
        │   └── lib/      # API client and helpers
        └── .env.example
```

## Getting started

### Prerequisites

- Node.js 20 or newer.
- npm.
- PostgreSQL (the local development setup used PostgreSQL 17).
- Git.

### 1. Clone the repository

```bash
git clone https://github.com/cakecheese1005/expense-reimbursement-system.git
cd expense-reimbursement-system
```

### 2. Create the database

Create a PostgreSQL database named `expense_reimbursement`. For example, using `psql`:

```sql
CREATE DATABASE expense_reimbursement;
```

You can also create it through pgAdmin. Use a PostgreSQL account that has permission to create tables, indexes, triggers and functions in this database.

### 3. Configure and start the API

```bash
cd server
npm ci
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; macOS/Linux: `cp .env.example .env`). Edit `.env` with your local database credentials and a strong JWT secret.

Example configuration:

```env
PORT=4000
DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/expense_reimbursement
DB_SSL=false
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=12h
CORS_ORIGIN=http://localhost:5173
STALE_AFTER_DAYS=3
REALERT_AFTER_DAYS=2
DEMO_PASSWORD=replace-with-a-strong-password-of-at-least-12-characters
```

Then run the migrations, seed demo data and start the API:

```bash
npm run migrate
npm run seed:demo
npm test
npm run dev
```

The API health endpoint is available at `http://localhost:4000/api/health` and should return:

```json
{"ok":true}
```

### 4. Configure and start the frontend

Open a second terminal from the repository root:

```bash
cd server/frontend
npm install
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; macOS/Linux: `cp .env.example .env`). Set:

```env
VITE_API_URL=http://localhost:4000/api
```

Start the Vite development server:

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

To create a production frontend build:

```bash
npm run build
```

## Environment configuration

| Variable | Purpose | Local default / guidance |
|---|---|---|
| `PORT` | Express listening port | `4000` |
| `DATABASE_URL` | PostgreSQL connection string | Required; use your local database credentials |
| `DB_SSL` | Enable TLS for PostgreSQL | `false` locally; set according to the managed database provider |
| `JWT_SECRET` | JWT signing secret | Required; use a long random value and never commit it |
| `JWT_EXPIRES_IN` | Token lifetime | `12h` |
| `CORS_ORIGIN` | Allowed frontend origin(s) | `http://localhost:5173`; comma-separated values are supported |
| `STALE_AFTER_DAYS` | Age at which a Submitted report becomes stale | `3` |
| `REALERT_AFTER_DAYS` | Time after dismissal before the alert returns | `2` |
| `DEMO_PASSWORD` | Password assigned to seeded demo accounts | Required for `npm run seed:demo`; at least 12 characters |
| `VITE_API_URL` | Frontend API base URL | `http://localhost:4000/api` |

If a database password contains reserved URL characters (for example `@`, `#`, `/` or `:`), URL-encode those characters in `DATABASE_URL`. Keep `.env` files out of Git. The Vite `VITE_` prefix exposes a variable to browser code, so never put secrets in frontend environment variables.

## Demo accounts and sample data

Run `npm run seed:demo` after configuring `DEMO_PASSWORD`. The seed creates or updates four demo users:

| Name | Email | Role |
|---|---|---|
| Aarav Sharma | `employee.one@example.com` | Employee |
| Meera Kapoor | `employee.two@example.com` | Employee |
| Rohan Mehta | `approver.one@example.com` | Approver |
| Sara Iyer | `approver.two@example.com` | Approver |

All four accounts use the same password set in `DEMO_PASSWORD`. The seed does not print the password. Use a demo-only password, and publish it to reviewers only in `SUBMISSION.md` after the deployed demo has been configured.

The sample reports are intended to demonstrate Draft, Submitted, stale Submitted, Approved-but-unpaid and Paid states, as well as an approver-owned report that must not be self-approved.

## API reference

All routes are under `/api`. Except for registration and login, requests require:

```http
Authorization: Bearer <token>
```

### Authentication

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` | Register an employee account |
| `POST` | `/api/auth/login` | Authenticate and receive a JWT |
| `GET` | `/api/auth/me` | Return the authenticated user |

### Reports and expense lines

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/reports` | List visible reports with server-side search, filters, sorting and pagination |
| `GET` | `/api/reports/categories` | Return the fixed expense-category list |
| `GET` | `/api/reports/approvers` | List approvers available for assignment (excluding the current user) |
| `POST` | `/api/reports` | Create a draft report |
| `GET` | `/api/reports/:id` | Read a report visible to the caller |
| `PATCH` | `/api/reports/:id` | Update an owned draft report |
| `POST` | `/api/reports/:id/archive` | Archive an eligible owned report |
| `POST` | `/api/reports/:id/restore` | Restore an archived owned report |
| `POST` | `/api/reports/:id/lines` | Add an expense line |
| `PATCH` | `/api/reports/:id/lines/:lineId` | Update an expense line |
| `DELETE` | `/api/reports/:id/lines/:lineId` | Delete an expense line |

### Workflow, queues and reporting

| Method | Path | Access / purpose |
|---|---|---|
| `POST` | `/api/reports/:id/submit` | Owner submits a non-empty Draft report |
| `POST` | `/api/reports/:id/approve` | Eligible approver approves a Submitted report |
| `POST` | `/api/reports/:id/reject` | Eligible approver rejects with a required reason; report returns to Draft |
| `POST` | `/api/reports/:id/pay` | Approver marks an Approved report as Paid |
| `GET` | `/api/reports/:id/timeline` | Read the report's immutable event timeline |
| `POST` | `/api/reports/:id/comments` | Add a timeline comment |
| `GET` | `/api/reports/queue` | Approver's submitted decision queue |
| `GET` | `/api/reports/queue/assigned` | Submitted reports assigned to the current approver |
| `POST` | `/api/reports/bulk/approve` | Bulk approval with per-report outcomes |
| `POST` | `/api/reports/bulk/reject` | Bulk rejection with a required reason and per-report outcomes |
| `GET` | `/api/reports/export/reimbursements.csv` | Export approved, unpaid reimbursements as CSV |
| `GET` | `/api/reports/dashboard` | Dashboard metrics and chart aggregates |
| `GET` | `/api/reports/alerts` | List stale alerts for the assigned approver |
| `POST` | `/api/reports/:id/alerts/dismiss` | Dismiss an assigned stale alert |

`GET /api/reports` accepts `search`, `status`, `ownerId`, `approverId`, `sortBy`, `sortOrder`, `page`, `limit`, `includeArchived` and `assignedToMe`. Supported `sortBy` values are `submittedAt`, `status` and `totalAmount`; `sortOrder` is `asc` or `desc`; `limit` is capped at 100. Filtering and pagination are applied in PostgreSQL.

For bulk approval, send `{ "reportIds": [1, 2, 3] }`. For bulk rejection, send `{ "reportIds": [1, 2, 3], "reason": "Missing business purpose" }`. Each report is checked independently, and the response contains a result for each selected ID.

## Testing

Run the backend's unit tests from `server/`:

```bash
npm test
```

The test files cover:

- `test/lifecycle.test.js` — allowed and refused lifecycle transitions.
- `test/report-list-query.test.js` — parameterized SQL filters, visibility and pagination query construction.
- `test/bulk-results.test.js` — collection of individual bulk outcomes.
- `test/csv.test.js` — CSV quoting, empty exports and spreadsheet-formula injection protection.

These are unit tests. They do not replace PostgreSQL-backed HTTP integration tests or browser end-to-end tests. Before treating a deployment as complete, verify migrations, authentication, ownership checks, the mixed bulk self-approval case, CSV contents, dashboard totals and stale-alert recurrence against the target database.

## Implementation notes and known limitations

- Report totals are denormalised in `expense_reports.total_amount`, but maintained by a PostgreSQL trigger after expense-line changes.
- `report_events` is append-only through database triggers that reject `UPDATE`, `DELETE` and `TRUNCATE` operations.
- Lifecycle transitions use `SELECT ... FOR UPDATE` to prevent concurrent approvers from acting on a stale report state.
- Each report in a bulk action is processed in its own transaction so a refusal for one report does not roll back other reports.
- The current `/api/reports/queue` and `/api/reports/queue/assigned` queries exclude reports owned by the signed-in approver. This prevents those reports appearing as actionable queue items, but the literal full-queue visibility requirement may call for showing them as visible but non-actionable. The backend lifecycle check still refuses self-approval with an `OWN_REPORT` result. This queue-visibility behaviour should be reviewed before final acceptance.
- The frontend stores the JWT in `localStorage` under `busy_token`. This is a pragmatic assignment implementation; a production system should evaluate secure, HttpOnly cookies, CSRF protection and a stronger session strategy.
- The current repository includes unit tests but not a comprehensive PostgreSQL-backed API integration or browser end-to-end suite.
- The application is deployed on Vercel (frontend), Railway (API) and Supabase (PostgreSQL). Public deployment does not by itself mean every assignment workflow has been fully verified; see [`SUBMISSION.md`](./SUBMISSION.md) for the current verification status.

## Development workflow

For a focused change:

1. Check the corresponding requirement and existing domain/service code before editing.
2. Keep business rules in the domain/service layer rather than duplicating them in React.
3. Add or update tests for the relevant success and refusal paths.
4. Run `npm test` in `server/` and `npm run build` in `server/frontend/`.
5. Commit one meaningful change at a time with a message describing the behaviour changed.

The design rationale and development record are documented in [`docs/architecture.md`](./docs/architecture.md), [`docs/schema.md`](./docs/schema.md), [`docs/decisions.md`](./docs/decisions.md), [`docs/plan.md`](./docs/plan.md) and [`docs/ai-prompts.md`](./docs/ai-prompts.md).

## License and contact

No `LICENSE` file is currently included. Do not assume that the repository grants permission to reuse or redistribute the code until a license is added.

For project questions, use the [GitHub repository](https://github.com/cakecheese1005/expense-reimbursement-system).
