# Architecture

## Current scope (Day 1)

This repository currently contains the backend foundation only. The React/Vite browser application, hosting configuration, demo seed data, dashboard, search/list endpoints, bulk actions and stale-alert endpoints have not been implemented yet. They are planned work, not completed features.

## Moving pieces

| Piece | Responsibility | Where it runs today |
|---|---|---|
| Express application (`server/src/app.js`) | HTTP routing, JSON parsing, CORS and centralized error handling | Node.js process |
| Auth routes and middleware | Registration, login, JWT creation and authentication of protected routes | Inside Express |
| Report routes (`server/src/routes/reports.js`) | Parse and validate request parameters/bodies with Zod; call report services | Inside Express |
| Domain lifecycle (`server/src/domain/lifecycle.js`) | Pure business rules for transitions, edits and archiving; has no database dependency | Imported by report services |
| Report service (`server/src/services/reports.js`) | Authorization-aware reads, SQL operations and transactions | Inside Express |
| PostgreSQL (`server/migrations/001_init.sql`) | Persistent data, foreign keys, checks, indexes, total-maintenance trigger and append-only event enforcement | Local or managed PostgreSQL, configured through `DATABASE_URL` |
| React/Vite client | Not implemented in Day 1 | Planned browser application |

The browser client will eventually call the Express API over HTTP. The API accesses PostgreSQL through the `pg` connection pool. The browser must not connect directly to PostgreSQL.

## Representative request: an approver approves a submitted report

1. The client sends `POST /api/reports/:id/approve` with a JWT in the `Authorization: Bearer ...` header.
2. `reportsRouter` applies `requireAuth` to the report routes. The middleware verifies the JWT and attaches the authenticated user to the request.
3. The route handler parses the report ID and calls `reports.transition(user, reportId, 'approve', reason)`.
4. The service opens a PostgreSQL transaction and loads the report using `SELECT ... FOR UPDATE`. The row lock prevents two approvers from concurrently making decisions based on the same old status.
5. The service builds a small report snapshot and passes it, together with the authenticated actor, to `checkTransition` in `domain/lifecycle.js`.
6. The domain function checks that the report is not archived, the actor is an approver, the actor is not the report owner, the report is Submitted, and (when assignments exist) the actor is assigned.
7. If the transition is allowed, the service updates the report status and `approved_at`, then inserts a `status_change` row in `report_events` in the same transaction. If a check fails, the transaction is rolled back and the API returns a clear error.
8. After commit, the service fetches the report representation and returns it as JSON.

## Configuration and local run

The backend reads its configuration from `server/.env` (copy `server/.env.example` first). `DATABASE_URL` points to PostgreSQL; `JWT_SECRET` signs tokens; `PORT`, `CORS_ORIGIN`, `DB_SSL`, `STALE_AFTER_DAYS` and `REALERT_AFTER_DAYS` configure the server and future alert behaviour. `.env` is ignored by Git.

From the `server/` directory, install dependencies, run `npm run migrate`, start with `npm run dev`, and run the current unit tests with `npm test`.

## Deliberately not built on Day 1

- React/Vite UI: scheduled for the next development session.
- Refresh tokens, password reset, invitation flows and a production identity provider: beyond the assignment's initial email/password login requirement.
- OCR, receipt extraction, multi-currency support and recurring expenses: optional stretch ideas; the ten required goals take priority.
- Background job infrastructure: stale-alert calculation and re-alert scheduling are not implemented yet.
- Deployment and demo seed data: planned after the core features are implemented and tested.
