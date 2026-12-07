# Plan

Received the assignment Mon 7 Dec 2026, due Fri 11 Dec. The brief suggests about 12 hours total. The schedule below is the intended sequence; update it when the work actually happens.

## Sessions

| Day | Planned | Goals |
|-----|---------|-------|
| Mon 7 | Repository, schema, auth and roles, reports + lines, state machine, timeline | Backend foundation for 1, 2, 3, 4 and 9 |
| Tue 8 | React/Vite frontend: login, employee reports, report editor, approver view and timeline | User interface for implemented backend features |
| Wed 9 | Assigned approver queue, server-side search/filter/sort/pagination, bulk actions and CSV export | 5, 6, 7 |
| Thu 10 | Dashboard metrics and weekly chart, stale alerts and badge, deployment | 8, 10 and hosting |
| Fri 11 | Seed demo data, end-to-end testing, fixes, complete documentation and submission details | Verification and submission |

## Why this order

The data model and lifecycle rules are dependencies for the rest of the system. The report list, bulk actions, dashboard and alerts all depend on reliable report ownership, statuses, timestamps and totals. Building and testing those invariants first should reduce rework when the UI and reporting features are added. Deployment is planned before the final day to leave time for hosting issues.

## Estimate vs actual

The actual time must be recorded from the work session; it is intentionally not guessed after the fact.

| Day | Estimate | Actual | Notes |
|-----|----------|--------|-------|
| Mon 7 | ~3 h | **Record actual time** | Day 1 backend foundation committed in seven original commits; 14 lifecycle unit tests pass in the local Node 22 environment. |
| Tue 8 | ~3 h | To update after session | |
| Wed 9 | ~3 h | To update after session | |
| Thu 10 | ~2 h | To update after session | |
| Fri 11 | ~1 h | To update after session | |

## Cut / deferred

- Day 1 did not include the React/Vite frontend, demo seed script, deployment, or goals 5–8 and 10. These are planned for later sessions, not claimed as complete.
- Optional stretch ideas (OCR, multi-currency support and recurring expense templates) are deferred unless all ten required goals are working and tested.
- At the end of each session, replace or supplement this list with the actual work cut and the reason.
