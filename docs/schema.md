# Schema

Source of truth: `server/migrations/*.sql`. PostgreSQL 16.

## Tables

The descriptions below reflect `server/migrations/001_init.sql` as it exists on Day 1.

### `users`
| Column | Type | Notes |
|---|---|---|
| id | BIGSERIAL PK | |
| email | TEXT NOT NULL | unique on `lower(email)` |
| name | TEXT NOT NULL | |
| password_hash | TEXT NOT NULL | bcrypt, cost 10 |
| role | `user_role` enum (`employee`, `approver`) | default `employee` |
| created_at | TIMESTAMPTZ | |

### `expense_reports`
| Column | Type | Notes |
|---|---|---|
| id | BIGSERIAL PK | |
| owner_id | BIGINT FK → users | exactly one owner |
| title | TEXT NOT NULL | CHECK non-blank |
| start_date, end_date | DATE | CHECK `end_date >= start_date` |
| status | `report_status` enum (`draft`, `submitted`, `approved`, `paid`) | no `rejected` — see decisions #1 |
| total_amount | NUMERIC(12,2) | **denormalised**, trigger-maintained |
| submitted_at, approved_at, paid_at | TIMESTAMPTZ | CHECKs tie each to its status |
| archived_at | TIMESTAMPTZ NULL | NULL = not archived (soft archive) |
| created_at, updated_at | TIMESTAMPTZ | |

### `expense_lines`
| Column | Type | Notes |
|---|---|---|
| id | BIGSERIAL PK | |
| report_id | BIGINT FK → expense_reports, ON DELETE CASCADE | |
| expense_date | DATE | must be inside report range (app check) |
| amount | NUMERIC(12,2) | CHECK `> 0` |
| category | `expense_category` enum | travel, lodging, meals, transport, supplies, software, training, other |
| description | TEXT | |

### `report_approvers` (join table)
| Column | Type | Notes |
|---|---|---|
| report_id | FK → expense_reports | PK part |
| approver_id | FK → users | PK part |
| assigned_at | TIMESTAMPTZ | |

### `report_events` (append-only timeline)
| Column | Type | Notes |
|---|---|---|
| id | BIGSERIAL PK | |
| report_id | FK → expense_reports, ON DELETE RESTRICT | |
| actor_id | FK → users | who did it |
| event_type | enum `status_change` / `comment` | |
| action | TEXT | submit / approve / reject / pay |
| from_status, to_status | `report_status` | required for status changes (CHECK) |
| body | TEXT | rejection reason or comment; CHECK required for reject and comment |
| created_at | TIMESTAMPTZ | |

### `alert_dismissals`
| Column | Type | Notes |
|---|---|---|
| report_id | BIGINT FK → expense_reports, ON DELETE CASCADE | PK part |
| approver_id | BIGINT FK → users, ON DELETE CASCADE | PK part |
| dismissed_at | TIMESTAMPTZ NOT NULL | defaults to `now()`; one dismissal per report/approver pair |

The table exists in the Day 1 schema, but the stale-alert query, dismissal endpoint and re-alert behaviour are not implemented yet.

## Relationships

- **One-to-many:** users → expense_reports (owner); expense_reports → expense_lines;
  expense_reports → report_events; users → report_events (actor).
- **Many-to-many:** expense_reports ↔ users (approvers) via `report_approvers`.

## Where each constraint lives

**Database** — anything that must hold no matter which code path writes: foreign keys, money > 0,
date ordering, status/timestamp consistency, "reject needs a reason", total = sum of lines (trigger),
timeline immutability (trigger), unique emails.

**Application** — rules that depend on *who is asking*: owner-only edits, approver role, "never your
own report", assigned-approver eligibility, which transitions are legal, line date inside report range,
archive only Draft/Paid. These need the acting user, which the database doesn't know, and they need
human-readable error messages. They live in `server/src/domain/lifecycle.js` and are unit-tested.

## Deliberate denormalisation

- `expense_reports.total_amount` — avoids a `SUM` + `GROUP BY` on every list, sort and dashboard query.
  Kept correct by trigger, so it can't drift.
- `submitted_at / approved_at / paid_at` — derivable from `report_events`, but the dashboard ("approved
  this week", "paid per week") and stale alerts filter on them constantly; a column + index is far
  cheaper than scanning events.

## At 100× the data

The exact bottleneck depends on the query patterns added for goals 5–10, so these are risks to validate with `EXPLAIN (ANALYZE, BUFFERS)` once those queries exist, not measured performance claims.

1. **Report list and dashboard scans.** The current indexes cover `owner_id` and `(status, submitted_at)`, but the planned filters, sorting and pagination may need composite indexes that match the actual `WHERE` and `ORDER BY` clauses. Adding every possible index now would slow writes and consume space, so indexes should follow measured query plans.
2. **Approver queue lookups.** The join table has an index on `approver_id`, but a high-volume assigned-to-me queue may need an index that also supports joining/filtering by `report_id` or a query-specific strategy. Verify the final SQL before changing the index design.
3. **Timeline growth.** `report_events` is append-only and indexed by `(report_id, created_at)`, which supports one report's timeline. Very large histories may increase index size and make broad audit exports expensive. Keep timeline reads scoped to a report and paginate if the UI needs long histories.
4. **Expense-line total trigger.** Every line insert/update/delete recalculates that report's total using `SUM` over its lines. This is simple and keeps the invariant in the database, but reports with very many lines or high concurrent write rates could make this trigger a write hot spot. Measure before considering a more complex incremental-maintenance approach.
5. **Connection capacity.** A single Node process uses a `pg.Pool`. At higher traffic, the pool size and the database's connection limit need explicit coordination; adding more application instances without a connection budget can exhaust database connections.

At the 100× stage, first capture slow query plans and real row counts, then add only indexes justified by the observed filters/sorts and benchmark write overhead. Consider cursor pagination for deep pages if offset pagination becomes expensive. No partitioning or caching is justified by the current Day 1 scale.
