import { query } from '../db/pool.js';

// Archiving only hides a report from the default list view. Money owed,
// paid and spent is still real, so every dashboard figure counts archived
// reports too; otherwise archiving a paid report would change the totals.
function visibleReportsWhere(user) {
  return user.role === 'approver'
    ? '(r.owner_id = $1 OR r.submitted_at IS NOT NULL)'
    : 'r.owner_id = $1';
}

export async function getDashboard(user) {
  const visibility = visibleReportsWhere(user);
  const values = [user.id];

  const headlineSql = `
    SELECT
      count(*) FILTER (WHERE r.status = 'submitted')::int AS awaiting_approval,
      coalesce(sum(r.total_amount) FILTER (WHERE r.status = 'approved'), 0)::numeric(14,2) AS reimbursements_due,
      count(*) FILTER (WHERE r.approved_at >= date_trunc('week', now()))::int AS approved_this_week,
      count(*) FILTER (WHERE r.status = 'paid' AND r.paid_at >= date_trunc('week', now()))::int AS paid_this_week
    FROM expense_reports r
    WHERE ${visibility}`;

  const statusSql = `
    SELECT r.status, count(*)::int AS report_count,
           coalesce(sum(r.total_amount), 0)::numeric(14,2) AS total_amount
      FROM expense_reports r
     WHERE ${visibility}
     GROUP BY r.status
     ORDER BY r.status`;

  const categorySql = `
    SELECT el.category, count(*)::int AS line_count,
           coalesce(sum(el.amount), 0)::numeric(14,2) AS total_amount
      FROM expense_lines el
      JOIN expense_reports r ON r.id = el.report_id
     WHERE ${visibility}
     GROUP BY el.category
     ORDER BY total_amount DESC, el.category`;

  const weeklyPaymentsSql = `
    WITH weeks AS (
      SELECT generate_series(
        date_trunc('week', now()) - interval '7 weeks',
        date_trunc('week', now()),
        interval '1 week'
      ) AS week_start
    ), payments AS (
      SELECT date_trunc('week', r.paid_at) AS week_start,
             sum(r.total_amount)::numeric(14,2) AS amount,
             count(*)::int AS report_count
        FROM expense_reports r
       WHERE ${visibility}
         AND r.status = 'paid'
         AND r.paid_at >= date_trunc('week', now()) - interval '7 weeks'
         AND r.paid_at < date_trunc('week', now()) + interval '1 week'
       GROUP BY date_trunc('week', r.paid_at)
    )
    SELECT weeks.week_start,
           coalesce(payments.amount, 0)::numeric(14,2) AS amount,
           coalesce(payments.report_count, 0)::int AS report_count
      FROM weeks LEFT JOIN payments USING (week_start)
     ORDER BY weeks.week_start`;

  const [headline, statuses, categories, weeklyPayments] = await Promise.all([
    query(headlineSql, values),
    query(statusSql, values),
    query(categorySql, values),
    query(weeklyPaymentsSql, values),
  ]);

  return {
    metrics: headline.rows[0] ?? {
      awaiting_approval: 0,
      reimbursements_due: '0.00',
      approved_this_week: 0,
      paid_this_week: 0,
    },
    reportsByStatus: statuses.rows,
    expensesByCategory: categories.rows,
    paymentsByWeek: weeklyPayments.rows,
  };
}