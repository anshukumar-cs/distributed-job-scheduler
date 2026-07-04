# Design Decisions & Trade-offs

## 1. SQLite by default, Postgres-ready

**Decision**: Ship with SQLite (`file:./dev.db`) so the whole project runs with zero external
infrastructure — clone, `npm install`, `npx prisma migrate dev`, done.

**Trade-off**: SQLite serializes writes at the file level, so under heavy concurrent write load (many
workers claiming jobs simultaneously) it will bottleneck sooner than Postgres. The schema and all queries
were written to be provider-agnostic (no SQLite-only syntax), so switching `datasource.provider` to
`postgresql` and pointing `DATABASE_URL` at a real instance is a one-line change for production.

## 1b. Status/kind/role fields as validated strings, not native DB enums

**Decision**: `Job.status`, `Job.jobKind`, `User.role`, `RetryPolicy.strategy`, `Worker.status`, and
`JobExecution.status` are all plain `String` columns with a documented set of allowed values, rather than
native Prisma `enum` types.

**Trade-off**: this gives up database-level enforcement that only the listed values can ever be stored —
an errant raw SQL write could insert an invalid status. In exchange, the schema runs unmodified on SQLite,
which has no native enum support (Postgres does). Validation happens at the application boundary instead
(Zod schemas on every route that accepts one of these fields). If the project standardizes on Postgres,
converting these back to real `enum` blocks is a mechanical schema change with no application code impact,
since the code only ever compares against the same string literals either way.

## 2. Poll-based claiming vs. push-based dispatch

**Decision**: Workers poll and atomically claim, rather than the API pushing jobs to specific workers.

**Trade-off**: introduces a small latency floor (`WORKER_POLL_INTERVAL_MS`, default 1s) before a queued
job is picked up. In exchange, workers can join/leave the pool with zero coordination, there's no need to
track worker addresses or health from the API side, and the correctness of "exactly one worker gets this
job" reduces to a single conditional UPDATE rather than a distributed lock. For a background-job system
(as opposed to a low-latency RPC path) this trade is almost always worth it.

## 3. Optimistic claim (conditional UPDATE) vs. `SELECT ... FOR UPDATE SKIP LOCKED`

**Decision**: Claim by reading candidates, then issuing a per-row `UPDATE ... WHERE id = ? AND status = 'QUEUED'`
and checking the affected-row count.

**Trade-off**: this does an extra round trip per candidate compared to Postgres's `SELECT ... FOR UPDATE
SKIP LOCKED`, which can claim a batch in one statement. It was chosen because it works identically on
SQLite and Postgres (SKIP LOCKED is Postgres/Postgres-family only), keeping the "run anywhere" story
simple. The documented follow-up (see architecture.md) is to add a Postgres-specific fast path using
`SKIP LOCKED` once the project standardizes on Postgres in production.

## 4. Retry policy as a separate, reusable table

**Decision**: `RetryPolicy` is its own model, attachable to a `Queue` (as a default) or overridden per
`Job`.

**Trade-off**: adds a join compared to inlining `strategy/maxAttempts/baseDelayMs/...` columns directly
onto `Job`/`Queue`. In exchange, an organization can define a policy once ("aggressive-retry",
"no-retry") and reuse it across many queues, and changing a policy's parameters retroactively affects
every queue/job referencing it — which matches how retry policy is actually managed operationally.

## 5. Recurring jobs modeled as a template + spawned occurrences

**Decision**: A `RECURRING` job is stored as one "template" row holding the cron expression and
`nextRunAt`. A lightweight in-process scheduler (in the API process) sweeps for due templates every 5s,
spawns a fresh `QUEUED` job instance for that occurrence, and advances the template's `nextRunAt`.

**Trade-off**: this means a recurring job's *schedule* and its *individual runs* are different rows,
which costs one extra table scan every 5 seconds. The benefit: every occurrence gets its own execution
history, retry count, and DLQ behavior — a single missed 3am run doesn't corrupt the schedule for every
future run, and the dashboard can show "this recurring job failed on Tuesday" without conflating it with
Wednesday's run.

## 6. Idempotency via a unique key, not automatic dedup

**Decision**: `Job.idempotencyKey` is optional and unique; if a client retries a `POST /jobs` call with
the same key, the original job is returned instead of a duplicate being created.

**Trade-off**: this only protects against duplicate *creation* (e.g. a client retrying a network timeout).
It does not make arbitrary job *handlers* idempotent — that responsibility is left to each handler, since
whether "running twice" is safe is entirely handler-specific (sending an email twice is bad; recomputing
a report twice is usually fine).

## 7. Dead Letter Queue as a distinct table, not just a job status

**Decision**: permanently-failed jobs get a `DEAD_LETTER` status on the original `Job` row *and* a
denormalized copy in `DeadLetterJob` (type, payload, attempts, last error).

**Trade-off**: this duplicates a few fields, but it means the DLQ view never has to join against
`JobExecution` history to answer "what failed and why," and manual retry (`POST /jobs/dlq/:id/retry`) is
a simple two-step reset rather than reconstructing state from scattered execution rows.

## 8. Concurrency limits enforced at the worker-process level, not per-queue in the DB

**Decision**: `Queue.concurrencyLimit` currently caps how many jobs a *single worker* will run from that
queue at once (via the claim batch size), rather than being enforced as a global "N jobs running across
all workers" constraint in the database.

**Trade-off**: with multiple workers, true global concurrency could exceed `concurrencyLimit` (e.g. 2
workers each running up to the limit). This was accepted for v1 to avoid a distributed-counter/lock on
every claim; the natural extension is a per-queue "in-flight" counter maintained transactionally
alongside the claim UPDATE, which the current schema (`Job.status = RUNNING` count per queue) already
supports computing — it just isn't enforced as a hard cap yet.
