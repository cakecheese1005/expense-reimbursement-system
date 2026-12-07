# AI prompts

The prompts you actually used, in the order you used them, grouped by what you were trying to achieve. For each significant one: what you asked, what you got back, and what you had to correct.

Include at least one prompt that produced something wrong, and what you did about it.

If you did not use AI at all, say so here, and describe your process instead.

Tool: Claude (claude.ai), used as a pair programmer. I chose the stack and reviewed every file; the
decisions it proposed that I accepted are logged in `decisions.md` with my reasoning.

## 1. Understanding the brief

### Prompt
> (uploaded the assignment zip + the recruiter's email) tell me what am i supposed to do here

### What you got
A summary of the 10 goals, the deliverables (repo, live URL, five docs, SUBMISSION.md, form), the traps
(the "approver can't act on own report" rule appears in goals 1, 4 and 7) and a day-by-day plan.

### What you corrected
Noticed the README says "no separate form" but the email asks for a Google Form — decided to do both.

## 2. Day 1 backend: schema, auth, lifecycle

### Prompt
> today is 7th dec and last date is ig 11th dec so let's start today make commits daily

Then picked: Express + Postgres + React (Vite); build locally and push myself.

### What you got
Schema migration with triggers, JWT auth, a pure state-machine module with unit tests, and the report /
line / transition / timeline endpoints, committed step by step.

### What you corrected
- `npm test` script used `node --test test/`, which fails on Node 22 (it treats the directory as a
  module). Changed to a glob: `node --test 'test/**/*.test.js'`.
- First version converted Postgres `DATE` values with a JS `Date` helper — timezone-dependent. Replaced
  with a `pg` type parser (see decisions.md #7).
- Error message read "A Approved report cannot be archived"; reworded.
