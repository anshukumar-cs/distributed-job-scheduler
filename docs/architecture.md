# Architecture

## Overview

The system is split into three independently deployable pieces that share one database:

1. **API service** (`backend/src/index.ts`) — stateless Express app. Handles auth, project/queue/job CRUD,
   dashboard queries, and DLQ management. Also hosts a lightweight in-process cron scheduler that promotes
   due recurring jobs into runnable instances (it does not execute anything itself).
2. **Worker service** (`backend/src/worker/workerService.ts`) — a separate process, horizontally scalable.
   Each instance polls the DB, atomically claims jobs, executes them concurrently, sends heartbeats, and
   drains in-flight work on shutdown. You run as many of these as you want; they never talk to each other
   directly, only through the shared database.
3. **Dashboard** (`frontend/`) — a React SPA that talks to the API service over REST and polls for live status.

Because the API and worker are separate processes from day one, this maps directly onto a real distributed
deployment: N worker containers behind no load balancer (they pull, they're not pushed to), M API replicas
behind a normal load balancer, and one database.

## Request / job flow

```mermaid
flowchart LR
    Client[Dashboard / API client] -->|REST| API[API Service]
    API -->|creates row| DB[(Database)]
    API -->|cron tick every 5s| DB

    subgraph Worker Pool
      W1[Worker 1]
      W2[Worker 2]
      W3[Worker N]
    end

    W1 -->|poll + atomic claim| DB
    W2 -->|poll + atomic claim| DB
    W3 -->|poll + atomic claim| DB
    W1 -->|heartbeat| DB
    W2 -->|heartbeat| DB
    W3 -->|heartbeat| DB
    W1 -->|execute handler| Handler[Job Handler]
```

## Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> Queued: create (immediate)
    [*] --> Scheduled: create (delayed/scheduled/recurring)
    Scheduled --> Queued: nextRunAt reached (cron promotion) / delay elapsed
    Queued --> Claimed: worker wins atomic claim
    Claimed --> Running: worker starts execution
    Running --> Completed: handler resolves
    Running --> Scheduled: handler throws, retries remain (backoff applied)
    Running --> DeadLetter: handler throws, retries exhausted
    Queued --> Cancelled: user cancels
    DeadLetter --> Queued: manual DLQ retry
```

## Why polling instead of push?

A push-based design (API pushes jobs to specific workers) requires the API to track worker capacity and
handle worker crashes mid-push. Polling-with-atomic-claim pushes that complexity into a single SQL statement:
a worker only ever holds a job once its conditional UPDATE affects exactly one row. This is simpler to reason
about and trivially horizontally scalable — you can add or kill worker processes at any time with no
coordination step. The tradeoff is a small fixed latency floor (`WORKER_POLL_INTERVAL_MS`), which is
acceptable for a background-job system (as opposed to, say, a low-latency RPC system).

## Atomic claim in detail

See `backend/src/services/job.service.ts::claimJobs`. The core guarantee: two workers racing for the same
job can never both succeed, because the claiming UPDATE is conditioned on the job's current status
(`WHERE id = ? AND status = 'QUEUED'`). Whichever worker's UPDATE statement the database applies first
changes the status; the second worker's UPDATE matches zero rows and is silently skipped. This works
without explicit row locks because relational databases guarantee that a single UPDATE statement is atomic.

## Scaling out

- **More throughput** → run more worker processes (`npm run dev:worker` multiple times, or scale a
  `worker` container/deployment in Kubernetes). No coordination needed.
- **More queues/priority isolation** → workers currently poll all unpaused queues; a straightforward
  extension is to assign specific worker pools to specific queues via an env var allow-list.
- **Postgres for production** → swap the Prisma `provider` from `sqlite` to `postgresql` and point
  `DATABASE_URL` at a real instance; the schema and all queries are portable. Postgres additionally
  supports `SELECT ... FOR UPDATE SKIP LOCKED`, which is a natural follow-up optimization for claim
  performance at very high job volumes (see design-decisions.md).
