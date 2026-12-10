import bcrypt from 'bcryptjs';
import { pool, withTransaction } from './pool.js';

const demoPassword = process.env.DEMO_PASSWORD;
if (!demoPassword || demoPassword.length < 12) {
  throw new Error('Set DEMO_PASSWORD in server/.env (at least 12 characters) before running the demo seed.');
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function dateOnly(value) {
  return value.toISOString().slice(0, 10);
}

async function upsertUser(client, { email, name, role }, passwordHash) {
  const { rows } = await client.query(
    `INSERT INTO users (email, name, password_hash, role)
     VALUES ($1, $2, $3, $4::user_role)
     ON CONFLICT ((lower(email)))
     DO UPDATE SET name = EXCLUDED.name,
                   password_hash = EXCLUDED.password_hash,
                   role = EXCLUDED.role
     RETURNING id, email, name, role`,
    [email, name, passwordHash, role],
  );
  return { ...rows[0], id: Number(rows[0].id) };
}

async function addEvent(client, reportId, actorId, action, fromStatus, toStatus, createdAt, body = null) {
  await client.query(
    `INSERT INTO report_events
       (report_id, actor_id, event_type, action, from_status, to_status, body, created_at)
     VALUES ($1, $2, 'status_change', $3, $4::report_status, $5::report_status, $6, $7)`,
    [reportId, actorId, action, fromStatus, toStatus, body, createdAt],
  );
}

async function addLine(client, reportId, line) {
  await client.query(
    `INSERT INTO expense_lines (report_id, expense_date, amount, category, description)
     VALUES ($1, $2, $3, $4::expense_category, $5)`,
    [reportId, line.date, line.amount, line.category, line.description],
  );
}

async function seedReport(client, options) {
  const {
    owner, approvers, title, status, submittedDaysAgo,
    approvedDaysAgo, paidDaysAgo, amount, category, description,
  } = options;

  const existing = await client.query(
    'SELECT id FROM expense_reports WHERE owner_id = $1 AND title = $2 ORDER BY id LIMIT 1',
    [owner.id, title],
  );
  if (existing.rows[0]) return Number(existing.rows[0].id);

  const createdAt = daysAgo((submittedDaysAgo ?? 1) + 1);
  const submittedAt = submittedDaysAgo === null ? null : daysAgo(submittedDaysAgo);
  const approvedAt = approvedDaysAgo === null ? null : daysAgo(approvedDaysAgo);
  const paidAt = paidDaysAgo === null ? null : daysAgo(paidDaysAgo);
  const startDate = dateOnly(daysAgo(20));
  const endDate = dateOnly(daysAgo(14));

  const inserted = await client.query(
    `INSERT INTO expense_reports
       (owner_id, title, start_date, end_date, status, submitted_at, approved_at, paid_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5::report_status, $6, $7, $8, $9, now())
     RETURNING id`,
    [owner.id, title, startDate, endDate, status, submittedAt, approvedAt, paidAt, createdAt],
  );
  const reportId = Number(inserted.rows[0].id);

  await addLine(client, reportId, {
    date: dateOnly(daysAgo(18)),
    amount,
    category,
    description,
  });
  await addLine(client, reportId, {
    date: dateOnly(daysAgo(17)),
    amount: (Number(amount) / 3).toFixed(2),
    category: 'meals',
    description: 'Business meal',
  });

  for (const approver of approvers) {
    await client.query(
      'INSERT INTO report_approvers (report_id, approver_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [reportId, approver.id],
    );
  }

  if (submittedAt) {
    await addEvent(client, reportId, owner.id, 'submit', 'draft', 'submitted', submittedAt);
  }
  if (approvedAt) {
    await addEvent(client, reportId, approvers[0]?.id ?? owner.id, 'approve', 'submitted', 'approved', approvedAt);
  }
  if (paidAt) {
    await addEvent(client, reportId, approvers[0]?.id ?? owner.id, 'pay', 'approved', 'paid', paidAt);
  }

  return reportId;
}

async function main() {
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  await withTransaction(async (client) => {
    const employeeOne = await upsertUser(client, {
      email: 'employee.one@example.com', name: 'Aarav Sharma', role: 'employee',
    }, passwordHash);
    const employeeTwo = await upsertUser(client, {
      email: 'employee.two@example.com', name: 'Meera Kapoor', role: 'employee',
    }, passwordHash);
    const approverOne = await upsertUser(client, {
      email: 'approver.one@example.com', name: 'Rohan Mehta', role: 'approver',
    }, passwordHash);
    const approverTwo = await upsertUser(client, {
      email: 'approver.two@example.com', name: 'Sara Iyer', role: 'approver',
    }, passwordHash);

    // Draft: editable report owned by an employee.
    await seedReport(client, {
      owner: employeeOne, approvers: [approverOne],
      title: 'Demo · Client visit expenses (Draft)', status: 'draft',
      submittedDaysAgo: null, approvedDaysAgo: null, paidDaysAgo: null,
      amount: '1800.00', category: 'travel', description: 'Cab to client office',
    });

    // Submitted for long enough to appear in the stale-alert list.
    await seedReport(client, {
      owner: employeeOne, approvers: [approverOne],
      title: 'Demo · Regional sales visit (Awaiting approval)', status: 'submitted',
      submittedDaysAgo: 5, approvedDaysAgo: null, paidDaysAgo: null,
      amount: '4200.00', category: 'travel', description: 'Intercity travel',
    });

    // A recent submitted report appears in the ordinary approval queue.
    await seedReport(client, {
      owner: employeeTwo, approvers: [approverTwo],
      title: 'Demo · Supplier meeting (Submitted)', status: 'submitted',
      submittedDaysAgo: 1, approvedDaysAgo: null, paidDaysAgo: null,
      amount: '2600.00', category: 'transport', description: 'Travel to supplier meeting',
    });

    await seedReport(client, {
      owner: employeeTwo, approvers: [approverOne, approverTwo],
      title: 'Demo · Industry conference (Approved, unpaid)', status: 'approved',
      submittedDaysAgo: 4, approvedDaysAgo: 2, paidDaysAgo: null,
      amount: '8600.00', category: 'lodging', description: 'Conference hotel',
    });

    await seedReport(client, {
      owner: employeeOne, approvers: [approverTwo],
      title: 'Demo · Team workshop (Paid)', status: 'paid',
      submittedDaysAgo: 10, approvedDaysAgo: 8, paidDaysAgo: 6,
      amount: '5100.00', category: 'supplies', description: 'Workshop materials',
    });

    // An approver may submit their own claim, but only another approver can decide it.
    await seedReport(client, {
      owner: approverOne, approvers: [approverTwo],
      title: 'Demo · Approver own claim (Self-approval blocked)', status: 'submitted',
      submittedDaysAgo: 2, approvedDaysAgo: null, paidDaysAgo: null,
      amount: '1900.00', category: 'meals', description: 'Client lunch',
    });
  });

  console.log('Demo data is ready.');
  console.log('Accounts: employee.one@example.com, employee.two@example.com, approver.one@example.com, approver.two@example.com');
  console.log('Password: the value configured in DEMO_PASSWORD (not printed).');
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error('Demo seed failed:', error);
    await pool.end();
    process.exitCode = 1;
  });
