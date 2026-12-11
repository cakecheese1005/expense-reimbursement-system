# Submission — Assignment 11: Expense Reimbursement

## Links

- **GitHub repository:** https://github.com/cakecheese1005/expense-reimbursement-system
- **Live application:** **PENDING DEPLOYMENT** — replace this line with the public frontend URL after deployment and a successful login test.
- **API health endpoint:** **PENDING DEPLOYMENT** — add the public `/api/health` URL after the API is deployed.

## Notes for the reviewer

The application has been run locally with PostgreSQL 17, the Express API and the Vite frontend. The demo seed completed locally, and the employee dashboard rendered with data from the API.

The public deployment and live demo credentials are not yet recorded in this file. Do not treat the submission as final until the frontend URL, API URL, deployed demo password and final verification statuses have been filled in.

If the selected free-tier API host sleeps while idle, add the provider-specific first-request delay here after confirming it in the deployed environment. Do not state that the service sleeps unless the chosen provider actually does so.

## Demo credentials

The seed script creates two employees and two approvers. All four use the same password configured through the API environment variable `DEMO_PASSWORD`.

| Role | Email | Password |
|---|---|---|
| Employee | `employee.one@example.com` | **FILL IN DEPLOYED DEMO_PASSWORD** |
| Employee | `employee.two@example.com` | **FILL IN DEPLOYED DEMO_PASSWORD** |
| Approver | `approver.one@example.com` | **FILL IN DEPLOYED DEMO_PASSWORD** |
| Approver | `approver.two@example.com` | **FILL IN DEPLOYED DEMO_PASSWORD** |

Use a demo-only password for the deployed seed. Do not publish the PostgreSQL password, JWT secret or any other production secret here. Replace the placeholders above before final submission so the reviewer can log in without contacting you.

## Stack

| Layer | What was used | Why |
|---|---|---|
| Frontend | React 18, Vite, React Router, lucide-react | Component-based UI, client-side navigation and role-aware screens |
| Backend | Node.js, Express 5, Zod | Existing backend stack, explicit HTTP routes and request validation |
| Database | PostgreSQL with the `pg` driver and SQL migrations | Relational constraints, transactions, aggregate queries and database triggers |
| Authentication | JWT and bcryptjs | Authenticated API requests and password hashing |
| Hosting | **PENDING** | Fill in the actual frontend, API and PostgreSQL providers after deployment |

## Goal checklist

The statuses below distinguish code present in the repository from behaviours that have been fully verified. Update each row after completing the corresponding local or deployed test. A feature should only be marked Done when its relevant edge cases have also been checked.

| # | Goal | Status | Notes |
|---|---|---|---|
| 1 | Accounts and roles | Partial — verification pending | Employee registration/login, JWT authentication, role middleware and server-side ownership/self-approval checks are implemented. Local employee dashboard login was demonstrated. Complete the employee/approver permission and own-report refusal tests. |
| 2 | Expense reports | Partial — verification pending | Create, read, update, archive and restore routes/UI are present. Verify owner-only access, Draft-only editing, archive/restore behaviour and preservation of history. |
| 3 | Expense lines | Partial — verification pending | Expense-line CRUD, fixed categories, positive-amount validation and the PostgreSQL total trigger are implemented. Verify insert/update/delete recalculation and rejection of client-supplied totals against the local database. |
| 4 | Report lifecycle | Partial — verification pending | Lifecycle rules cover submit, approve, reject and pay; rejection requires a reason and returns the report to Draft. Row locking is used. Exercise every valid and invalid transition through HTTP, including self-approval and assignment checks. |
| 5 | Assigned approvers | Partial — known queue visibility issue | The many-to-many `report_approvers` relationship and assigned queue are implemented. Current queue queries exclude approver-owned reports; review whether the full queue should display them as non-actionable to match the brief exactly. |
| 6 | Finding reports | Partial — verification pending | Parameterized PostgreSQL query construction, title search, filters, whitelisted sorting and pagination with total count are implemented. Verify every filter/sort combination and employee/approver visibility against seeded records. |
| 7 | Bulk actions and CSV | Partial — verification pending | Bulk approve/reject returns per-report outcomes and CSV export selects approved, unpaid reports. Test a mixed selection containing an approver-owned report and inspect the downloaded CSV contents. |
| 8 | Dashboard | Partial — local UI demonstrated | The employee dashboard rendered locally with API-provided data; the service includes the four headline metrics, status/category breakdowns and eight-week payment aggregates. Compare each metric with known database records and verify the approver view. |
| 9 | History you cannot rewrite | Partial — verification pending | Timeline/comments use `report_events`; database triggers reject update, delete and truncate. Verify the trigger behaviour with direct SQL and confirm the UI shows old/new statuses, actor and rejection reason. |
| 10 | Stale-approval alerts | Partial — verification pending | Read-time stale-alert calculation, per-approver dismissal and re-alert thresholds are implemented. Verify assignment enforcement, dismissal, return after `REALERT_AFTER_DAYS` and a fresh cycle after resubmission. |

## How much time did you actually spend?

**To be completed by me before submission.** I did not maintain a precise timer. I will estimate the actual effort from my development sessions and Git history rather than automatically claiming the assignment's suggested 12 hours.

Actual estimated time: **[ENTER HONEST ESTIMATE]**.

## What would you do next, with another 12 hours?

1. Add PostgreSQL-backed API integration tests for authentication, report ownership, lifecycle transitions, assigned queues, bulk operations, CSV exports, dashboard aggregates and stale-alert recurrence. Add an end-to-end browser test for the employee-to-approver-to-paid workflow.
2. Resolve the full approval queue visibility mismatch so approver-owned submitted reports can be visible but never actionable by their owner. Verify mixed bulk results return the specific `OWN_REPORT` refusal while other valid reports succeed.
3. Complete production hardening and deployment verification: review the reported npm audit findings without forcing breaking upgrades, evaluate the localStorage JWT trade-off, deploy the frontend/API/database, seed demo data and verify the public URLs and role credentials.

## What are you least happy with in this codebase, and why?

The main weakness is the gap between unit-level confidence and end-to-end confidence. The domain tests cover lifecycle rules, query construction, bulk-result formatting and CSV serialization, but they do not prove every route, SQL query, trigger and permission behaves correctly together against PostgreSQL. The approval queue's treatment of approver-owned reports also needs to be aligned more closely with the assignment's full-queue and mixed-bulk requirements. I would prioritise integration tests and that queue correction before adding optional features.
