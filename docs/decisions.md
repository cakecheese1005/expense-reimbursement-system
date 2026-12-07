# Decisions

Log the decisions that actually shaped this codebase — the ones where a real alternative existed and
you picked one. At least five entries. For each: what you chose, what you rejected, and why. At least
one entry must be a decision you later reversed — say what changed your mind. It can be any entry
below, not necessarily the last one; add a **Later reversed:** line to whichever one it is.

## Decision 1 — "Rejected" is an event, not a stored status

- **Chose:** `report_status` enum has only `draft, submitted, approved, paid`. A rejection is a
  `report_events` row (`action = 'reject'`, `from = submitted`, `to = draft`, `body = reason`).
- **Rejected:** A `rejected` status that the owner then has to move back to draft.
- **Why:** The brief says a rejected report *returns to Draft*. A separate `rejected` state would add a
  transition (rejected → draft) that nobody asked for and a place for reports to get stuck — exactly the
  "thread disappears into an inbox" problem. The rejection is still fully visible in the timeline, with
  its reason, so nothing is lost.

## Decision 2 — Report total maintained by a database trigger

- **Chose:** `total_amount` is a denormalised column on `expense_reports`, recomputed by an
  `AFTER INSERT/UPDATE/DELETE` trigger on `expense_lines` as `SUM(amount)`.
- **Rejected:** (a) computing `SUM` on every read; (b) recomputing in application code after each line
  change.
- **Why:** The list page sorts and filters by total, and the dashboard sums totals — computing it per
  read means a join + group by on every list query. Recomputing in app code works until someone adds a
  new code path (a seed script, a bulk import) and forgets. The trigger makes "total = sum of lines" a
  database invariant. The API schemas are also `.strict()`, so a client sending `totalAmount` gets a 400.

## Decision 3 — Timeline immutability enforced in Postgres, not just by having no edit endpoint

- **Chose:** A trigger on `report_events` that raises on `UPDATE`, `DELETE` and `TRUNCATE`.
- **Rejected:** Relying on the API simply not exposing edit/delete routes.
- **Why:** Goal 9 says nothing in the timeline can be edited "including by approvers". If immutability
  only lives in the API, any future endpoint or a migration script can quietly rewrite history. With the
  trigger, even the app's own DB user can't do it. (A superuser could drop the trigger — out of scope for
  this assignment, but noted.)

## Decision 4 — State machine as pure functions, separate from the DB code

- **Chose:** `server/src/domain/lifecycle.js` takes a report snapshot + actor + action and returns
  `{ok, from, to}` or `{ok: false, code, message}`. The service layer locks the row, builds the snapshot,
  calls it, then writes.
- **Rejected:** `if` checks scattered inside each route handler.
- **Why:** The rules (owner submits, approver decides, never on your own report, reject needs reason)
  are the heart of the assignment and are easy to unit test without a database. Returning a result
  instead of throwing means the bulk-approve endpoint can reuse the exact same check per report and
  collect `OWN_REPORT` refusals separately, as goal 7 requires. The own-report check runs *before* the
  status check so an approver always sees the real reason.

## Decision 5 — Assigned approvers are the eligible deciders (with a fallback)

- **Chose:** If a report has assigned approvers, only they can approve/reject it. If none are assigned,
  any approver other than the owner can. Marking as paid is open to any approver except the owner.
- **Rejected:** (a) Assignment as a display-only filter (any approver can decide anything); (b) requiring
  at least one assignee before submitting.
- **Why:** The brief calls them "eligible approvers", which reads as a restriction, not a label. But
  forcing assignment would block employees who don't know who to send it to. Paying is a finance step,
  not an approval decision, so it isn't tied to assignment.

## Decision 6 — Row lock around every status change

- **Chose:** `SELECT … FOR UPDATE` on the report inside a transaction before checking and applying a
  transition.
- **Rejected:** Check-then-update without a lock.
- **Why:** Two approvers clicking approve/reject at the same moment could both pass the "is Submitted"
  check and write conflicting events. The lock serialises them; the second one sees the new status and
  gets a clear "Cannot reject a report that is Approved" message.

## Decision 7 — How DATE columns come out of Postgres

- **Chose (first):** Let `pg` return `DATE` as a JS `Date` and convert it back to `YYYY-MM-DD` with a
  helper in the service.
- **Later reversed:** Registered a type parser (`pg.types.setTypeParser(1082, v => v)`) so DATE stays a
  plain string everywhere. A JS `Date` for a date-only value is midnight in the *server's* timezone;
  Render runs in UTC while I develop in IST, so the same row could print as different days depending on
  where the code ran. Fixing it at the driver boundary removed the helper and the whole bug class.
