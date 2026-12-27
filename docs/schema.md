# Database Schema and Data Integrity

## 1. Source of truth

The schema is defined by the SQL files in `server/migrations/`:

- `001_init.sql` creates the application enums, core tables, constraints, indexes and triggers.
- `002_reporting_indexes.sql` adds indexes used by report search, queues, exports and dashboard queries.
- `server/src/db/migrate.js` creates and consults `schema_migrations`, then applies unapplied `.sql` files in filename order, each in its own transaction.

PostgreSQL is used as the source of truth for ownership relationships, lifecycle timestamps, allowed values, monetary totals and immutable report events. Monetary values use `NUMERIC`, not floating point. Timestamps use `TIMESTAMPTZ`; date-only values use `DATE`.

## 2. Enumerated types

| Type | Allowed values | Purpose |
|---|---|---|
| `user_role` | `employee`, `approver` | Server-side role model |
| `report_status` | `draft`, `submitted`, `approved`, `paid` | Current report state; `rejected` is not stored as a resting status |
| `expense_category` | `travel`, `lodging`, `meals`, `transport`, `supplies`, `software`, `training`, `other` | Fixed expense categories |
| `report_event_type` | `status_change`, `comment` | Distinguishes lifecycle events from comments |

A rejection is represented by a `report_events` row with `action = 'reject'`, `from_status = 'submitted'`, `to_status = 'draft'`, and the rejection reason in `body`. The report's current state returns to Draft so the owner can correct and resubmit it.

## 3. Tables and columns

### 3.1 `users`

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `id` | `BIGSERIAL` | Not null | Primary key |
| `email` | `TEXT` | Not null | Unique case-insensitively through `users_email_lower_key` on `lower(email)` |
| `name` | `TEXT` | Not null | Display name |
| `password_hash` | `TEXT` | Not null | bcrypt hash; plaintext passwords are not stored |
| `role` | `user_role` | Not null, default `employee` | Employee or approver |
| `created_at` | `TIMESTAMPTZ` | Not null, default `now()` | Account creation time |

Public registration always writes the `employee` role. Approver accounts are provisioned out of band, including through the local demo seed.

### 3.2 `expense_reports`

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `id` | `BIGSERIAL` | Not null | Primary key |
| `owner_id` | `BIGINT` | Not null | FK to `users.id`, `ON DELETE RESTRICT`; report owner |
| `title` | `TEXT` | Not null | CHECK requires nonblank trimmed text |
| `start_date` | `DATE` | Not null | Report period start |
| `end_date` | `DATE` | Not null | CHECK requires `end_date >= start_date` |
| `status` | `report_status` | Not null, default `draft` | Current state |
| `total_amount` | `NUMERIC(12,2)` | Not null, default `0` | Denormalised sum of expense lines, maintained by trigger |
| `submitted_at` | `TIMESTAMPTZ` | Nullable | Required whenever status is not Draft; retained on rejection so the prior submission remains visible to approvers |
| `approved_at` | `TIMESTAMPTZ` | Nullable | Required when status is Approved or Paid |
| `paid_at` | `TIMESTAMPTZ` | Nullable | Required when status is Paid |
| `archived_at` | `TIMESTAMPTZ` | Nullable | `NULL` means active; non-NULL is a soft archive timestamp |
| `created_at` | `TIMESTAMPTZ` | Not null, default `now()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | Not null, default `now()` | Last update timestamp |

Status/timestamp consistency is enforced by:

- `submitted_has_timestamp`: non-Draft reports must have `submitted_at`.
- `approved_has_timestamp`: Approved and Paid reports must have `approved_at`.
- `paid_has_timestamp`: Paid reports must have `paid_at`.

### 3.3 `expense_lines`

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `id` | `BIGSERIAL` | Not null | Primary key |
| `report_id` | `BIGINT` | Not null | FK to `expense_reports.id`, `ON DELETE CASCADE` |
| `expense_date` | `DATE` | Not null | Expense date; service checks that it lies within the report period |
| `amount` | `NUMERIC(12,2)` | Not null | CHECK `amount > 0` |
| `category` | `expense_category` | Not null | Fixed enum category |
| `description` | `TEXT` | Not null, default empty string | Expense explanation |
| `created_at` | `TIMESTAMPTZ` | Not null, default `now()` | Creation timestamp |

Each expense line belongs to exactly one report. The service only allows line changes while the owner’s report is Draft and checks line dates against the report's date range.

### 3.4 `report_approvers`

This is the many-to-many join table between reports and eligible approvers.

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `report_id` | `BIGINT` | Not null | FK to `expense_reports.id`, `ON DELETE CASCADE`; part of composite primary key |
| `approver_id` | `BIGINT` | Not null | FK to `users.id`, `ON DELETE RESTRICT`; part of composite primary key |
| `assigned_at` | `TIMESTAMPTZ` | Not null, default `now()` | Assignment timestamp |

The composite primary key `(report_id, approver_id)` prevents duplicate assignments. The application checks that assigned users have role `approver` and are not the report owner.

### 3.5 `report_events`

This table provides one chronological timeline for status transitions and comments.

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `id` | `BIGSERIAL` | Not null | Primary key |
| `report_id` | `BIGINT` | Not null | FK to `expense_reports.id`, `ON DELETE RESTRICT` |
| `actor_id` | `BIGINT` | Not null | FK to `users.id`, `ON DELETE RESTRICT` |
| `event_type` | `report_event_type` | Not null | `status_change` or `comment` |
| `action` | `TEXT` | Nullable | `submit`, `approve`, `reject` or `pay` for status events |
| `from_status` | `report_status` | Nullable | Previous status for a status-change event |
| `to_status` | `report_status` | Nullable | New status for a status-change event |
| `body` | `TEXT` | Nullable | Rejection reason or comment text |
| `created_at` | `TIMESTAMPTZ` | Not null, default `now()` | Event timestamp |

Checks enforce that a status-change event has an action and both statuses, a rejection has a nonblank reason, and a comment has a nonblank body. Database triggers reject UPDATE, DELETE and TRUNCATE operations on this table.

### 3.6 `alert_dismissals`

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `report_id` | `BIGINT` | Not null | FK to `expense_reports.id`, `ON DELETE CASCADE`; part of composite primary key |
| `approver_id` | `BIGINT` | Not null | FK to `users.id`, `ON DELETE CASCADE`; part of composite primary key |
| `dismissed_at` | `TIMESTAMPTZ` | Not null, default `now()` | Time the approver dismissed the alert |

The primary key `(report_id, approver_id)` stores one current dismissal timestamp per report/approver pair. Dismissing again updates the timestamp. A new report submission clears old dismissal rows for that report so its next stale-alert cycle starts fresh. Rows exist only for assigned approvers, because only they may dismiss.

### 3.7 `schema_migrations`

The migration runner creates this table if absent.

| Column | PostgreSQL type | Null/default | Constraints and purpose |
|---|---|---|---|
| `name` | `TEXT` | Not null | Primary key; applied SQL migration filename |
| `applied_at` | `TIMESTAMPTZ` | Not null, default `now()` | Time migration was applied |

It prevents already-applied SQL files from running again.

## 4. Relationships

- `users` 1 → many `expense_reports` through `expense_reports.owner_id`.
- `expense_reports` 1 → many `expense_lines` through `expense_lines.report_id`.
- `expense_reports` many ↔ many `users` with role `approver` through `report_approvers`.
- `expense_reports` 1 → many `report_events`.
- `users` 1 → many `report_events` through `actor_id`.
- `expense_reports` 1 → many `alert_dismissals`.
- `users` 1 → many `alert_dismissals` through `approver_id`.

## 5. Database constraints versus application rules

### Enforced by PostgreSQL

- Primary keys and foreign keys, including explicit delete behaviour.
- Case-insensitive unique email index.
- Enum values for roles, report states, categories and event types.
- Nonblank report title.
- (Archiving is a soft flag only. Dashboard figures count archived reports; the default report list hides them.)
- Ordered report date range.
- Positive expense-line amount.
- Required timestamps for Submitted, Approved and Paid states.
- Shape of status-change events and nonblank rejection/comment bodies.
- Trigger-maintained `expense_reports.total_amount`.
- Append-only `report_events` enforcement through triggers.
- Unique report/approver assignments and report/approver alert-dismissal rows.

### Enforced by application/domain code

- The authenticated user owns a report before creating/updating/submitting it.
- Employees see only their own reports; approvers see reports permitted by submission visibility rules.
- Only approvers can approve, reject, pay, dismiss alerts or export reimbursements.
- An approver cannot approve, reject or pay their own report.
- If a report has assigned approvers, only those assigned approvers can approve/reject it; if it has no assignments, another approver may decide.
- Only the owner can edit a Draft, its lines and approver assignment.
- Expense-line dates must be within the report date range.
- Only Draft and Paid reports can be archived under the current product rule; only archived reports can be restored.
- Lifecycle transitions must follow the state machine and rejection requires a reason.
- Report-list visibility, filter permissions, allowed sort fields and bounded pagination depend on the authenticated user.
- Stale alerts list submitted reports past the threshold that are assigned to the approver or have no assigned approver, excluding the approver's own reports.
- A stale-alert dismissal is allowed only for an assigned, stale, submitted report and not for the approver's own report, so alerts for unassigned reports cannot be dismissed.
- The full approval queue includes the approver's own submitted reports, which the lifecycle check refuses with `OWN_REPORT`; the assigned-to-me queue excludes them.

These rules depend on the request actor, report state or assignment context and therefore require application checks in addition to the database constraints.

## 6. Deliberate denormalisation

### `expense_reports.total_amount`

This duplicates the sum of `expense_lines.amount`. It supports ordering by total and makes dashboard/export queries simpler. The `recompute_report_total()` trigger recalculates the sum after every expense-line INSERT, UPDATE or DELETE. The API rejects unknown/client-supplied total fields.

### Lifecycle timestamps

`submitted_at`, `approved_at` and `paid_at` could be derived from `report_events`, but are stored directly on the report for efficient queue filtering, stale-alert checks and weekly analytics. `report_events` remains the historical record; the timestamps are the current reporting/query fields.

## 7. Indexes

### Created in `001_init.sql`

- `users_email_lower_key` on `lower(email)` — case-insensitive login/uniqueness.
- `expense_reports_owner_idx` on `expense_reports(owner_id)`.
- `expense_reports_status_idx` on `(status, submitted_at)`.
- `expense_lines_report_idx` on `expense_lines(report_id)`.
- `report_approvers_approver_idx` on `report_approvers(approver_id)` (replaced in migration 002).
- `report_events_report_idx` on `(report_id, created_at)`.

### Added/adjusted in `002_reporting_indexes.sql`

- `expense_reports_owner_status_created_idx` on `(owner_id, status, created_at DESC)` for unarchived rows.
- `expense_reports_submitted_queue_idx` on `(submitted_at DESC, id DESC)` for unarchived Submitted rows.
- `expense_reports_approved_at_idx` on `approved_at DESC` where it is non-NULL.
- `expense_reports_paid_at_idx` on `paid_at DESC` for Paid rows.
- `expense_reports_total_amount_idx` on `(total_amount DESC, id DESC)` for unarchived rows.
- Replaces the single-column approver index with `report_approvers_approver_report_idx` on `(approver_id, report_id)`.
- `expense_lines_category_report_idx` on `(category, report_id)` for category aggregation.

Indexes should be retained only while query plans justify their write/storage cost.

## 8. What is likely to be stressed first at 100× data volume

These are risks to measure, not performance bottlenecks already observed:

1. **Offset pagination:** deep `OFFSET` values can become expensive. Consider keyset pagination for large queues while preserving the requested total count.
2. **Dashboard aggregation:** status/category/week aggregations may scan many report and line rows. Use `EXPLAIN (ANALYZE, BUFFERS)` before adding indexes or considering pre-aggregated summaries.
3. **Total trigger:** every expense-line mutation recalculates that report's complete line sum and updates the report row. Very large reports or concurrent writes could create a hot row.
4. **Audit timeline growth:** `report_events` grows indefinitely by design. Keep timeline reads scoped to one report and paginate if histories become large.
5. **Connection capacity:** multiple Express instances and their `pg` pools must stay within the managed PostgreSQL connection limit.
6. **Search:** `ILIKE '%term%'` may need trigram indexing or a dedicated search strategy if title search becomes slow at scale.

No 100× load test or query-plan benchmark is claimed in this assignment implementation.
