# Plan

Received the assignment Mon 7 Dec 2026, due Fri 11 Dec. ~12 h budget, so roughly 2.5–3 h a day.

## Sessions

| Day | Planned | Goals |
|-----|---------|-------|
| Mon 7 | Repo, schema, auth & roles, reports + lines, state machine, timeline | 1, 2, 3, 4, 9 |
| Tue 8 | React frontend: login, my reports, report editor, approver view | UI for 1–4, 9 |
| Wed 9 | Server-side search/filter/sort/pagination, assigned queue, bulk actions, CSV export | 5, 6, 7 |
| Thu 10 | Dashboard + weekly chart, stale alerts + badge, deploy (Supabase + Render + Vercel) | 8, 10 |
| Fri 11 | Seed data, fixes from testing on the live URL, finish docs and SUBMISSION.md | — |

## Why this order

The data model and the lifecycle rules are what every other goal depends on: the list, bulk actions,
dashboard and alerts are all just queries over reports and events. Getting the schema and state machine
right first (with tests) means later days are mostly read queries and UI. Deploying on Thursday rather
than Friday leaves a day to deal with free-tier surprises (SSL to Supabase, cold starts, CORS).

## Estimate vs actual

| Day | Estimate | Actual | Notes |
|-----|----------|--------|-------|
| Mon 7 | 3 h | | Backend core done; triggers and state-machine tests passing; full API flow checked with curl. |
| Tue 8 | 3 h | | |
| Wed 9 | 3 h | | |
| Thu 10 | 2.5 h | | |
| Fri 11 | 1.5 h | | |

## Cut / deferred

- (fill in as it happens)
