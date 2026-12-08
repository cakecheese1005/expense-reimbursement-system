import { query } from '../db/pool.js';
import { forbidden } from '../lib/httpError.js';

import { rowsToCsv } from '../domain/csv.js';

export async function exportReimbursements(user) {
  if (user.role !== 'approver') throw forbidden('Only approvers can export reimbursements due.');
  const { rows } = await query(
    `SELECT r.id, r.title, owner.name AS owner_name, owner.email AS owner_email,
            r.submitted_at, r.approved_at, r.total_amount, r.status
       FROM expense_reports r
       JOIN users owner ON owner.id = r.owner_id
      WHERE r.status = 'approved'
        AND r.submitted_at IS NOT NULL
      ORDER BY r.approved_at ASC, r.id ASC`,
    [user.id],
  );
  return rowsToCsv(rows);
}
