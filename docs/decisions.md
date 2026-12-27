# Technical Decisions and Trade-offs

This document records decisions that materially shaped the implementation. The choices below are based on the existing repository and the implementation work completed for this assignment. A few items are intentional product policies rather than requirements explicitly dictated by BUSY; those are identified as such.

## 1. Preserve the existing Express/PostgreSQL stack

- **Chose:** Continue with Node.js, Express 5, PostgreSQL, the `pg` driver and plain SQL migrations already present in the Day 1 repository.
- **Rejected:** Rebuilding the backend in FastAPI or switching to a different database/ORM during the assignment.
- **Why:** The initial repository already contained authentication, report CRUD, lifecycle logic, database constraints and audit history. A framework migration would duplicate working code and increase integration risk without improving assignment coverage.

## 2. Keep the role model to Employee and Approver

- **Chose:** Use the two roles `employee` and `approver`. Finance-oriented visibility is handled by the dashboard and reimbursement CSV.
- **Rejected:** Adding a mandatory third `finance` role.
- **Why:** The assignment requires employee and approver roles and asks the organization to see what is owed; it does not require a separate finance permission model. The role model remains simpler and matches the supplied requirements.

## 3. Public registration always creates an Employee

- **Chose:** `POST /api/auth/register` hardcodes role `employee`. Approver accounts are provisioned outside public registration, including through the demo seed.
- **Rejected:** Accepting a caller-supplied role in the registration payload.
- **Why:** A public user must not be able to grant themselves approval authority. The role is loaded from PostgreSQL on each authenticated request, rather than trusting a role value sent by the browser.

## 4. Keep JWT claims minimal and reload the user from PostgreSQL

- **Chose:** The JWT carries the user ID in `sub`; `requireAuth` verifies the token and loads current ID, email, name and role from `users` for each protected request.
- **Rejected:** Treating a role embedded in a long-lived token as the authoritative permission source.
- **Why:** If an account's role changes, the change takes effect on the next request instead of waiting for token expiry. It also keeps the browser from deciding its own privileges.

## 5. Rejection is an event that returns the report to Draft

- **Chose:** Store the current statuses `draft`, `submitted`, `approved` and `paid`. A reject action creates a `report_events` record from Submitted to Draft with a required reason.
- **Rejected:** Keeping `rejected` as a persistent current status and requiring a separate transition back to Draft.
- **Why:** The assignment explicitly says a rejected report returns to Draft so its owner can correct and resubmit it. The immutable event preserves the rejection and reason without adding a state in which the report can become stuck.

## 6. Store money as PostgreSQL NUMERIC

- **Chose:** `NUMERIC(12,2)` for expense-line amounts and report totals; the `pg` driver keeps numeric values as decimal strings.
- **Rejected:** Floating-point storage or arithmetic as the source of truth for money.
- **Why:** Expense amounts require decimal precision. Keeping money as strings at the database boundary avoids binary floating-point rounding becoming the authoritative stored value.

## 7. Maintain report totals with a PostgreSQL trigger

- **Chose:** Denormalise `expense_reports.total_amount` and recompute it from `expense_lines` using `recompute_report_total()` and the `expense_lines_total` trigger after INSERT, UPDATE or DELETE.
- **Rejected:** Trusting a total supplied by the React client or maintaining totals independently in every route/service.
- **Why:** The database remains the authority even if a future API path changes expense lines. The total can also be sorted and aggregated without recalculating all line sums on every report-list query.

## 8. Enforce append-only report history in PostgreSQL

- **Chose:** Put status changes and comments in `report_events`, and use `forbid_event_mutation()` with `report_events_no_update` and `report_events_no_truncate` triggers to reject UPDATE, DELETE and TRUNCATE.
- **Rejected:** Depending only on the frontend hiding edit/delete controls or simply not providing mutation routes.
- **Why:** Audit immutability should not depend on every future application code path remembering the same rule. The database is the last enforcement boundary for the event table.

## 9. Use a pure lifecycle state machine

- **Chose:** Centralise transition and edit/archive rules in `server/src/domain/lifecycle.js` through `checkTransition()`, `checkEditable()` and `checkArchive()`.
- **Rejected:** Copying status and role conditions into each route handler.
- **Why:** Single and bulk operations share the same decision rules. Pure functions can be unit-tested without a database and return explicit refusal codes/messages such as `OWN_REPORT`, `NOT_ASSIGNED`, `WRONG_STATUS`, `REASON_REQUIRED`, `EMPTY_REPORT` and `ARCHIVED`.

## 10. Lock the report row when changing lifecycle state

- **Chose:** Load the report with `SELECT ... FOR UPDATE` inside a PostgreSQL transaction before checking and applying a transition.
- **Rejected:** Read status in one query and update it later without a row lock.
- **Why:** Two approvers could otherwise act on the same Submitted state concurrently. The row lock serialises the decision, and the report update plus `report_events` insert commit or roll back together.

## 11. Make assigned approvers eligible decision-makers

- **Chose:** If a report has one or more approvers in `report_approvers`, only those assigned approvers can approve/reject. If no approver is assigned, another approver who is not the owner can decide. Marking an approved report Paid is available to an approver other than the owner and is not limited to the assignment list.
- **Rejected:** Treating assignment as display-only, requiring an approver before a Draft can be created, or applying the assignment restriction to payment without a requirement to do so.
- **Why:** The assignment calls assigned approvers eligible approvers. Allowing an unassigned report to be decided by another approver prevents a report from becoming permanently stuck. Payment is a separate operational action in the brief.

## 12. Perform search, filtering, sorting and pagination in PostgreSQL

- **Chose:** Use `buildReportListQuery()` to generate parameterized SQL for title search, status/owner/approver filters, a whitelist of sort columns/directions, and `LIMIT`/`OFFSET`; execute a separate count query.
- **Rejected:** Loading all reports into React and filtering/sorting/paginating in the browser.
- **Why:** The assignment explicitly requires these operations to happen on the server. Parameter placeholders protect values, while a sort whitelist prevents user input from becoming an arbitrary SQL identifier.

## 13. Give each report in a bulk action its own transaction

- **Chose:** `bulkTransition()` processes each selected report independently and returns an individual success or refusal for every ID.
- **Rejected:** One all-or-nothing transaction around the complete selection.
- **Why:** The assignment asks for successes and refusals to be reported alongside each other. A self-owned report or invalid state must not roll back unrelated valid approvals. `OWN_REPORT` is returned as a distinct refusal.

## 14. Generate stale alerts at read time

- **Chose:** Calculate alert eligibility in `getStaleAlerts()` from `submitted_at`, `alert_dismissals.dismissed_at`, `STALE_AFTER_DAYS` and `REALERT_AFTER_DAYS` when `GET /api/reports/alerts` is called.
- **Rejected:** Adding a scheduled worker, Redis queue or persisted alert-generation job.
- **Why:** The requirement is a time comparison against report submission and dismissal timestamps. For the assignment's scale, a query is simpler and removes an additional runtime dependency. A new submission clears prior dismissals to start a fresh alert cycle.

## 15. Keep report totals and reporting timestamps available for query paths

- **Chose:** Store `total_amount`, `submitted_at`, `approved_at` and `paid_at` on `expense_reports`, even though totals and event times could be derived from child records/history.
- **Rejected:** Reconstructing these values with joins/aggregations for every list, queue, dashboard and alert request.
- **Why:** They support ordering, filtering, outstanding-payment totals, stale checks and eight-week payment aggregation. The trade-off is duplicated data that must remain consistent; the total trigger and lifecycle transaction updates provide that consistency.

## 16. Keep PostgreSQL DATE values as strings — later reversed decision

- **Chose:** Register `pg.types.setTypeParser(1082, (value) => value)` in `server/src/db/pool.js` so PostgreSQL `DATE` columns remain `YYYY-MM-DD` strings.
- **Rejected initially:** Letting `pg` convert a date-only value into a JavaScript `Date` at local midnight and converting it back in service code.
- **Why:** Date-only values are calendar values, not instants. Converting them through a timezone-aware JavaScript `Date` can shift the calendar day depending on the server timezone. Keeping the date as a string avoids that ambiguity.
- **Later reversed:** The initial driver behaviour was changed after reviewing the date-only/timezone risk. The parser override is the final implementation.

## 17. Restrict report archiving to Draft and Paid states

- **Chose:** `checkArchive()` permits the owner to archive only Draft or Paid reports; Submitted and Approved reports cannot be archived. Restoring is allowed only for an archived report.
- **Rejected:** Allowing an active approval request or an approved-but-unpaid reimbursement to disappear from ordinary views through archiving.
- **Why:** Hiding a pending approval or outstanding reimbursement could recreate the lost-in-inbox problem. This is an additional product policy adopted for data visibility; the brief itself only states that reports can be archived/restored without prescribing eligible statuses.

## 18. Separate actionable queues from general report visibility — later reversed

- **Chose in current implementation:** `queueOnly` and `assignedToMe` add `r.owner_id <> $1`, so an approver's own submitted report does not appear as an actionable queue row. The general report-list query still allows an approver to see their own reports.
- **Rejected:** Presenting the approver's own report as an actionable approval item.
- **Why:** The queue was treated as work that the current approver is allowed to decide, while the lifecycle service independently blocks self-approval.
- **Open specification check:** BUSY's bulk requirement explicitly describes a selection that may include a report owned by the acting approver and requires a per-report `OWN_REPORT` refusal. The bulk service handles this if such an ID is submitted, but the current queue UI obtains selectable rows from the queue endpoint and therefore hides the own report from that selection. Review whether the full queue should display the own report as non-actionable (for example, disable its action checkbox) so both visibility and server-side refusal are demonstrated. Do not mark this acceptance case complete until tested.
- **Later reversed:** Re-reading goals 5 and 7, the full queue must show every submitted report, and the bulk result must name reports refused because the approver owns them. With own reports hidden, that refusal could never be triggered from the UI. The full queue now includes the approver's own reports, tagged "Your report", and they can be selected for bulk actions; the server refuses them with `OWN_REPORT` and the queue summary names them separately. The assigned-to-me queue still excludes own reports, since an approver can never be eligible to decide their own report.

## 19. Keep the frontend in the existing repository structure

- **Chose:** Place the React/Vite application in `server/frontend/` and have it call the Express API through `VITE_API_URL`.
- **Rejected:** Moving backend and frontend into separate repositories or restructuring the existing repository late in the assignment.
- **Why:** The existing work and Git history were already organised around this layout. Keeping a single repository simplified local setup and submission.

## 20. Defer optional and infrastructure-heavy features

- **Chose:** One Express service, PostgreSQL, static React frontend and read-time alert evaluation.
- **Rejected:** Receipt OCR, mileage, multi-currency, card reconciliation, multi-level approvals, payment gateway, microservices, analytics warehouse and scheduled background queue.
- **Why:** BUSY prioritises the ten mandatory goals and engineering judgement. Optional work should not displace core workflow correctness, deployment and testing.

## 21. Dashboard figures include archived reports

- **Chose:** Every dashboard query counts archived reports.
- **Rejected:** Filtering `archived_at IS NULL` in the dashboard, which the first version did for the headline, status and category queries but not for the weekly-payments chart.
- **Why:** That mismatch meant archiving a report paid this week lowered "paid this week" while the chart still showed the payment. Archiving is a list-view concern (goal 2 says it removes reports from the *default view*); money that was owed, approved or paid did not stop being real. Only Draft and Paid reports can be archived, so this changes paid and draft figures only.

## 22. Stale alerts cover unassigned reports; only assigned approvers can dismiss

- **Chose:** The alerts list shows stale reports assigned to the current approver plus stale reports with no assigned approver. Dismissing stays limited to assigned approvers.
- **Rejected:** Showing only assigned reports (the first version) or letting any approver dismiss any alert.
- **Why:** The lifecycle lets any approver decide a report with no assigned approvers, so with assigned-only alerts such a report could wait forever without anyone being alerted. Goal 10 only grants dismissal "for a report assigned to them", so unassigned alerts cannot be dismissed and keep showing until someone decides the report or it is assigned.

## 23. Verify the database certificate when a CA is supplied

- **Chose:** `pool.js` builds its SSL options from `DB_SSL` and an optional `DB_SSL_CA` (the provider's CA certificate). With the CA set, the server certificate is verified (`rejectUnauthorized: true`); without it the connection stays encrypted but unverified and the server logs a warning.
- **Rejected:** Keeping `rejectUnauthorized: false` permanently, or making the CA mandatory immediately.
- **Why:** An unverified certificate leaves the connection open to impersonation of the database host. Making the CA optional keeps local development and the existing deployment working while giving production a way to verify the host; the warning makes the weaker mode visible.
