# Development Plan and Execution Notes

## 1. Constraint and delivery approach

The assignment was received on 7 December 2026 and the official submission deadline was 11 December 2026. BUSY suggested approximately 12 hours of work across a week as a sizing guide, not as a strict timer. I used that guidance to prioritise the mandatory workflow and defer optional features.

The work was organised incrementally around the existing repository. The first priority was to establish the data model, authentication, ownership checks and lifecycle invariants because the report list, bulk operations, dashboard, alerts and frontend all depend on them.

## 2. Work sessions and sequence

The table records the sequence evidenced during development. It is a work-history summary, not a stopwatch log.

| Session / period | Work performed | Why this order mattered |
|---|---|---|
| Initial backend foundation (7 December) | Retained the existing Express/PostgreSQL project; worked on migrations, authentication, user roles, report CRUD, expense lines, lifecycle rules, comments and immutable history. | Established the core entities and permissions before adding reporting or UI features. |
| Requirements and design review (8 December) | Read the assignment, clarified the reimbursement cycle and ten goals, discussed user stories/edge cases, and mapped the design into BUSY's five required Markdown templates. | Reduced the risk of building an attractive interface around misunderstood business rules. |
| Reporting backend and frontend scaffold (8–9 December) | Added report-list query construction, bulk result shaping, CSV serialization/export, dashboard and alert services; began the React/Vite frontend under `server/frontend/`. | Built the server-side data operations needed by the approver UI and dashboard. |
| Backend completion pass (10 December) | Inspected the actual routes against the service modules; registered reporting/queue/bulk/dashboard/alert handlers; added Zod validation, corrected the CSV query parameter mismatch, reset alert dismissals on resubmission, added demo seeding and updated documentation. | Ensured the services were reachable through the HTTP API and that request inputs were bounded before frontend integration. |
| Local setup and frontend integration (10–11 December) | Configured PostgreSQL 17 locally through pgAdmin, created `expense_reimbursement`, configured backend/frontend environment files, installed frontend packages, ran demo seeding, started both local applications and corrected two icon references in `Layout.jsx`. | Verified that the seeded employee dashboard could render through the local React-to-Express-to-PostgreSQL path. |
| Final documentation and acceptance review (11 December) | Reviewed the original assignment ZIP, checked all five documentation files, clarified remaining acceptance risks and prepared the engineering log. | Made the submission explain the actual design, decisions, AI use and unverified items instead of claiming that code presence alone proves completion. |
| Post-submission review and fixes (27 December) | Compared the deployed code with the brief goal by goal. Included the approver's own reports in the full queue so the bulk `OWN_REPORT` refusal is visible in the UI; added unassigned reports to stale alerts with dismissal limited to assigned approvers; made every dashboard figure count archived reports; added optional database-certificate verification and a Vercel SPA rewrite; added a unit test; updated the docs. Found the Vercel per-deployment link redirected to a Vercel login page. | Closed the gaps where the code did not yet demonstrate the brief's exact rules, before using the project in further applications. |

## 3. Why the implementation order was chosen

1. **Schema and identity first:** users, report ownership and database constraints underpin every report operation.
2. **Lifecycle and audit history next:** approval, rejection, payment and append-only events define the business invariants.
3. **Reporting services after the core model:** listing, queue, CSV, dashboard and stale-alert queries depend on reliable statuses, timestamps, assignments and totals.
4. **Frontend after API contracts:** pages can then consume real endpoints rather than duplicate business logic in the browser.
5. **Local verification after integration:** migrations, seed data and separate backend/frontend processes are needed to test a complete user journey.
6. **Deployment and submission last:** public URLs, production environment variables and demo credentials should be recorded only after the hosted application is verified.

## 4. Estimate versus actual effort

The assignment's approximate 12-hour budget was used as a planning constraint. A reliable stopwatch-style record of actual hours was not maintained in this project log. I will not state that the work took exactly 12 hours. Before submission, I should reconstruct a reasonable approximate total from my own calendar, working sessions and commit history, and label it as approximate.

| Work area | Planning allocation | Actual time |
|---|---:|---|
| Core backend: schema, authentication, reports, lines, lifecycle and audit | 3 hours | Not timed reliably; reconstruct before submission |
| Reporting services and API integration | 3 hours | Not timed reliably; reconstruct before submission |
| React/Vite frontend and local integration | 3 hours | Not timed reliably; reconstruct before submission |
| Local verification, documentation and release preparation | 3 hours | Not timed reliably; reconstruct before submission |
| **Total planning budget** | **About 12 hours** | **Do not claim an exact total without reconstructing it** |

Git commit timestamps show the order of work but do not reliably measure hands-on development time.

## 5. Verification performed and still required

### Confirmed in the development conversation

- PostgreSQL 17 was available locally through pgAdmin.
- The `expense_reimbursement` database connection was configured.
- The demo seed command completed and printed `Demo data is ready.`
- The seed script created two employee accounts, two approver accounts and reports in Draft, Submitted, Approved and Paid states, including a stale submitted report and an approver-owned submitted report.
- Frontend dependency installation completed locally; npm reported one moderate and one high vulnerability at that time.
- The React application rendered the employee dashboard in the browser with seeded report and analytics data.
- A frontend runtime correction was made in `server/frontend/src/components/Layout.jsx`: unresolved `ChartNoAxesCombined` and `WalletCards` references were replaced by imported `LayoutDashboard` and `Wallet` icons.
- `npm test` in `server/`: 27 tests pass, including the new full-queue test (27 December).
- `vite build` in `server/frontend`: production build succeeds (27 December).

### Still to verify before describing the project as fully complete

- Exercise employee and approver requests against the local PostgreSQL database, including negative authorization cases.
- Test mixed bulk selection containing an approver-owned report and verify individual `OWN_REPORT` refusal alongside successful outcomes.
- Verify report search, each filter, all sort options, pagination and total count against known database records.
- Verify CSV contains every approved, unpaid, non-archived report and no Submitted/Paid report.
- Compare all dashboard values and eight weekly payment buckets with database records.
- Test alert dismissal, re-alert timing and reset on a fresh resubmission.
- Verify the database rejects UPDATE, DELETE and TRUNCATE on `report_events`.
- Live site: the API health endpoint responds. Switch the public link to the Vercel production domain (the per-deployment link shows a Vercel login), set `CORS_ORIGIN` to it, test both roles in a clean browser, then record the URL and demo credentials in `SUBMISSION.md`.

The employee dashboard rendering is evidence of local integration, not proof that all ten goals have passed end-to-end tests.

## 6. Work deliberately cut or deferred

The implementation prioritised the ten mandatory goals. The following were deliberately not built because they are optional, require extra infrastructure, or are outside the stated reimbursement workflow:

- Receipt-image upload and OCR-assisted extraction.
- Mileage calculation.
- Multi-currency and exchange-rate conversion.
- Corporate-card reconciliation.
- Multi-level approval chains.
- Per-category spending limits and policy warnings.
- Recurring expense templates.
- Budget-versus-actual department reporting.
- Actual bank-transfer/payment-gateway integration.
- Microservices, a separate analytics database and a scheduled background worker for stale alerts.
- Enterprise SSO, password reset and refresh-token rotation.

The approval queue originally excluded reports owned by the acting approver, which made BUSY's mixed-bulk self-ownership case impossible to trigger from the UI. This was corrected on 27 December: the full queue now shows own reports, tagged and selectable, and the server refuses them with `OWN_REPORT` (decision 18).

## 7. What I would do next

With another 12 hours, I would prioritise:

1. Complete PostgreSQL-backed API integration tests for authentication, ownership, lifecycle transitions, bulk results, dashboard aggregation, CSV export and stale alerts.
2. Test the corrected mixed-bulk case end to end on the live site, and decide whether marking a report Paid should require an assigned approver or a separate finance role.
3. Add automated end-to-end coverage for employee submission, approver decision, rejection/resubmission and payment.
4. Finish and verify production deployment, including CORS, environment variables, demo seed data, live health check and reviewer credentials.
5. Review the two reported npm audit vulnerabilities and update dependencies safely without forcing breaking versions.
6. Improve accessibility, keyboard navigation, and more informative empty/loading/error states in the React pages.
