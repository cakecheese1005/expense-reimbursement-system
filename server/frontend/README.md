# Reimburse frontend

React + Vite frontend for the BUSY Expense Reimbursement Management System.

## Requirements

- Node.js 20 or newer
- The Express API running locally on port 4000
- A migrated PostgreSQL database with demo users if you want to test the approver workflow

## Run locally

```bash
cd frontend
npm install
```

Copy `.env.example` to `.env` and set:

```env
VITE_API_URL=http://localhost:4000/api
```

Start the frontend:

```bash
npm run dev
```

Open http://localhost:5173.

In a second terminal, run the backend from `server/`:

```bash
npm ci
npm run migrate
npm run seed:demo
npm run dev
```

Set `DEMO_PASSWORD` in `server/.env` before running the seed script. The demo seed creates two employees and two approvers. Self-registration always creates an employee account; approver accounts are seeded or provisioned by an administrator.

## Included screens

- Login and employee registration
- Role-aware overview dashboard
- Report list with server-side search, status filter, sorting and pagination
- Expense report creation with multiple line items and optional approver assignment
- Report details, expense lines, submission, approval, rejection, payment, comments and activity timeline
- Approver queue with all-submitted / assigned-to-me tabs and bulk decisions
- Stale approval alert list and dismissal
- CSV export for approved, unpaid reimbursements from the approver queue

## API

The frontend expects the completed API routes documented in the root README. The API base URL is configured by `VITE_API_URL`.

## Notes

- JWT is stored in localStorage for this assignment demo. For a production deployment, prefer secure, HttpOnly cookies and a CSRF strategy.
- The dashboard and charts display values returned by the backend; the frontend does not calculate authoritative financial totals.
- The server remains responsible for all authorization and lifecycle validation.
