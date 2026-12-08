-- Query indexes for report queues, financial dashboards and exports.
-- Keep indexes aligned with the filters/orderings used by Goals 6-8.

CREATE INDEX IF NOT EXISTS expense_reports_owner_status_created_idx
  ON expense_reports (owner_id, status, created_at DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS expense_reports_submitted_queue_idx
  ON expense_reports (submitted_at DESC, id DESC)
  WHERE status = 'submitted' AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS expense_reports_approved_at_idx
  ON expense_reports (approved_at DESC)
  WHERE approved_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS expense_reports_paid_at_idx
  ON expense_reports (paid_at DESC)
  WHERE status = 'paid';

CREATE INDEX IF NOT EXISTS expense_reports_total_amount_idx
  ON expense_reports (total_amount DESC, id DESC)
  WHERE archived_at IS NULL;

DROP INDEX IF EXISTS report_approvers_approver_idx;
CREATE INDEX IF NOT EXISTS report_approvers_approver_report_idx
  ON report_approvers (approver_id, report_id);

CREATE INDEX IF NOT EXISTS expense_lines_category_report_idx
  ON expense_lines (category, report_id);
