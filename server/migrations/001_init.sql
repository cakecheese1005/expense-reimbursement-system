-- 001_init: core schema for expense reimbursement.
-- Money is NUMERIC(12,2), never float. Timestamps are TIMESTAMPTZ.

CREATE TYPE user_role AS ENUM ('employee', 'approver');

-- 'rejected' is deliberately NOT a stored status: per the brief a rejected
-- report goes straight back to Draft. The rejection lives in report_events.
CREATE TYPE report_status AS ENUM ('draft', 'submitted', 'approved', 'paid');

CREATE TYPE expense_category AS ENUM (
  'travel', 'lodging', 'meals', 'transport', 'supplies', 'software', 'training', 'other'
);

CREATE TYPE report_event_type AS ENUM ('status_change', 'comment');

CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          user_role NOT NULL DEFAULT 'employee',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Case-insensitive uniqueness without needing the citext extension.
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE expense_reports (
  id           BIGSERIAL PRIMARY KEY,
  owner_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  status       report_status NOT NULL DEFAULT 'draft',
  -- Denormalised: always SUM(expense_lines.amount), kept in sync by trigger below.
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ,
  approved_at  TIMESTAMPTZ,
  paid_at      TIMESTAMPTZ,
  archived_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT report_dates_ordered CHECK (end_date >= start_date),
  CONSTRAINT submitted_has_timestamp CHECK (status = 'draft' OR submitted_at IS NOT NULL),
  CONSTRAINT approved_has_timestamp CHECK (status NOT IN ('approved', 'paid') OR approved_at IS NOT NULL),
  CONSTRAINT paid_has_timestamp CHECK (status <> 'paid' OR paid_at IS NOT NULL)
);
CREATE INDEX expense_reports_owner_idx ON expense_reports (owner_id);
CREATE INDEX expense_reports_status_idx ON expense_reports (status, submitted_at);

CREATE TABLE expense_lines (
  id           BIGSERIAL PRIMARY KEY,
  report_id    BIGINT NOT NULL REFERENCES expense_reports(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL,
  amount       NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  category     expense_category NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX expense_lines_report_idx ON expense_lines (report_id);

-- Many-to-many: a report has any number of eligible approvers and vice versa.
CREATE TABLE report_approvers (
  report_id   BIGINT NOT NULL REFERENCES expense_reports(id) ON DELETE CASCADE,
  approver_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, approver_id)
);
CREATE INDEX report_approvers_approver_idx ON report_approvers (approver_id);

-- Append-only timeline. Status changes and comments share one table so the
-- timeline is a single ORDER BY created_at query.
CREATE TABLE report_events (
  id          BIGSERIAL PRIMARY KEY,
  report_id   BIGINT NOT NULL REFERENCES expense_reports(id) ON DELETE RESTRICT,
  actor_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_type  report_event_type NOT NULL,
  action      TEXT,            -- submit / approve / reject / pay (status_change only)
  from_status report_status,
  to_status   report_status,
  body        TEXT,            -- rejection reason or comment text
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT status_change_shape CHECK (
    event_type <> 'status_change'
    OR (action IS NOT NULL AND from_status IS NOT NULL AND to_status IS NOT NULL)
  ),
  CONSTRAINT reject_needs_reason CHECK (
    action IS DISTINCT FROM 'reject' OR length(trim(coalesce(body, ''))) > 0
  ),
  CONSTRAINT comment_needs_body CHECK (
    event_type <> 'comment' OR length(trim(coalesce(body, ''))) > 0
  )
);
CREATE INDEX report_events_report_idx ON report_events (report_id, created_at);

-- Goal 9: enforce immutability in the database itself, so no code path
-- (or someone with a SQL console via the app's credentials) can rewrite history.
CREATE FUNCTION forbid_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'report_events is append-only (% not allowed)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER report_events_no_update
  BEFORE UPDATE OR DELETE ON report_events
  FOR EACH ROW EXECUTE FUNCTION forbid_event_mutation();

CREATE TRIGGER report_events_no_truncate
  BEFORE TRUNCATE ON report_events
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_event_mutation();

-- Goal 3: total is always the sum of lines, maintained by the database so
-- no client value and no forgotten code path can make it drift.
CREATE FUNCTION recompute_report_total() RETURNS trigger AS $$
DECLARE
  rid BIGINT;
BEGIN
  FOR rid IN
    SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.report_id END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW.report_id END
    ]) AS x WHERE x IS NOT NULL
  LOOP
    UPDATE expense_reports
       SET total_amount = (SELECT coalesce(sum(amount), 0) FROM expense_lines WHERE report_id = rid),
           updated_at = now()
     WHERE id = rid;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER expense_lines_total
  AFTER INSERT OR UPDATE OR DELETE ON expense_lines
  FOR EACH ROW EXECUTE FUNCTION recompute_report_total();

-- Goal 10: per-approver dismissal of a stale alert. One row per
-- (report, approver); re-dismissing updates dismissed_at.
CREATE TABLE alert_dismissals (
  report_id    BIGINT NOT NULL REFERENCES expense_reports(id) ON DELETE CASCADE,
  approver_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, approver_id)
);
