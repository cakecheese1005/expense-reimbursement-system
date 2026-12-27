import { query, withTransaction } from '../db/pool.js';
import { conflict, forbidden, notFound } from '../lib/httpError.js';
import { config } from '../config.js';

export async function getStaleAlerts(user) {
  if (user.role !== 'approver') throw forbidden('Only approvers can view approval alerts.');
  const { rows } = await query(
    `SELECT r.id, r.title, r.owner_id, owner.name AS owner_name,
            r.total_amount, r.submitted_at, now() - r.submitted_at AS waiting_for,
            d.dismissed_at,
            EXISTS (SELECT 1 FROM report_approvers ra
                     WHERE ra.report_id = r.id AND ra.approver_id = $1) AS assigned_to_me
       FROM expense_reports r
       JOIN users owner ON owner.id = r.owner_id
       LEFT JOIN alert_dismissals d ON d.report_id = r.id AND d.approver_id = $1
      WHERE r.status = 'submitted'
        AND r.owner_id <> $1
        -- Reports assigned to me, plus reports with no assigned approver
        -- (any approver may decide those, so they must not go unnoticed).
        AND (EXISTS (SELECT 1 FROM report_approvers ra
                      WHERE ra.report_id = r.id AND ra.approver_id = $1)
             OR NOT EXISTS (SELECT 1 FROM report_approvers ra WHERE ra.report_id = r.id))
        AND r.submitted_at <= now() - ($2::int * interval '1 day')
        AND (d.dismissed_at IS NULL OR d.dismissed_at <= now() - ($3::int * interval '1 day'))
      ORDER BY r.submitted_at ASC, r.id ASC`,
    [user.id, config.staleAfterDays, config.realertAfterDays],
  );
  return {
    count: rows.length,
    staleAfterDays: config.staleAfterDays,
    realertAfterDays: config.realertAfterDays,
    items: rows,
  };
}

export async function dismissStaleAlert(user, reportId) {
  if (user.role !== 'approver') throw forbidden('Only approvers can dismiss approval alerts.');

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, owner_id, status, submitted_at
         FROM expense_reports
        WHERE id = $1
        FOR UPDATE`,
      [reportId],
    );
    const report = rows[0];
    if (!report) throw notFound('Report not found');
    if (Number(report.owner_id) === user.id) {
      throw forbidden('You cannot dismiss an alert for your own report.');
    }

    const { rows: assignment } = await client.query(
      'SELECT 1 FROM report_approvers WHERE report_id = $1 AND approver_id = $2',
      [reportId, user.id],
    );
    if (!assignment.length) throw forbidden('You can only dismiss alerts for reports assigned to you.');
    if (report.status !== 'submitted' || !report.submitted_at) {
      throw conflict('This report is no longer awaiting approval.');
    }

    const { rows: stale } = await client.query(
      `SELECT ($1::timestamptz <= now() - ($2::int * interval '1 day')) AS is_stale`,
      [report.submitted_at, config.staleAfterDays],
    );
    if (!stale[0]?.is_stale) throw conflict('This report has not reached the stale-alert threshold yet.');

    const { rows: dismissed } = await client.query(
      `INSERT INTO alert_dismissals (report_id, approver_id, dismissed_at)
       VALUES ($1, $2, now())
       ON CONFLICT (report_id, approver_id)
       DO UPDATE SET dismissed_at = EXCLUDED.dismissed_at
       RETURNING report_id, approver_id, dismissed_at`,
      [reportId, user.id],
    );
    return { dismissed: true, ...dismissed[0] };
  });
}