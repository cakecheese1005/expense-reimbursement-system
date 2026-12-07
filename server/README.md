# API server

Express + PostgreSQL.

```bash
cp .env.example .env      # set DATABASE_URL and JWT_SECRET
npm install
npm run migrate           # applies migrations/*.sql
npm run dev               # http://localhost:4000/api/health
npm test                  # state-machine unit tests
```

Layout:

- `src/domain/` — pure business rules (state machine). No DB, unit-tested.
- `src/services/` — DB access + transactions; calls the domain rules.
- `src/routes/` — HTTP: input validation (zod) and status codes.
- `migrations/` — forward-only SQL; triggers for totals and append-only history live here.
