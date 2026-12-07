# Schema

Source of truth: `server/migrations/*.sql`. PostgreSQL 16.

## Tables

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
| report_id, approver_id | PK | one row per pair; re-dismiss updates the timestamp |
| dismissed_at | TIMESTAMPTZ | alert hidden while `dismissed_at > submitted_at` and newer than N days |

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

(to be filled in after the list and dashboard queries are written on Wed/Thu)
