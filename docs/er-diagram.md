# Entity-Relationship Diagram

Full schema source of truth: `backend/prisma/schema.prisma`.

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER : has
    ORGANIZATION ||--o{ PROJECT : has
    PROJECT ||--o{ QUEUE : has
    QUEUE ||--o{ JOB : contains
    QUEUE }o--o| RETRY_POLICY : "default policy"
    JOB }o--o| RETRY_POLICY : "override policy"
    JOB ||--o{ JOB_EXECUTION : "attempt history"
    JOB ||--o{ JOB_LOG : "log lines"
    JOB ||--o| DEAD_LETTER_JOB : "if exhausted"
    WORKER ||--o{ JOB_EXECUTION : runs
    WORKER ||--o{ WORKER_HEARTBEAT : emits

    ORGANIZATION {
        string id PK
        string name
    }
    USER {
        string id PK
        string email UK
        string passwordHash
        string role
        string organizationId FK
    }
    PROJECT {
        string id PK
        string name
        string organizationId FK
    }
    QUEUE {
        string id PK
        string name
        string projectId FK
        int priority
        int concurrencyLimit
        bool isPaused
        string retryPolicyId FK
    }
    RETRY_POLICY {
        string id PK
        string strategy
        int maxAttempts
        int baseDelayMs
        int maxDelayMs
        float multiplier
    }
    JOB {
        string id PK
        string queueId FK
        string type
        string payload
        string jobKind
        string status
        int priority
        string batchId
        string cronExpression
        datetime scheduledFor
        datetime nextRunAt
        int attempts
        int maxAttempts
        string retryPolicyId FK
        string idempotencyKey UK
        string claimedBy
        int lockVersion
        datetime startedAt
        datetime completedAt
        string lastError
        string result
    }
    JOB_EXECUTION {
        string id PK
        string jobId FK
        int attempt
        string workerId FK
        string status
        datetime startedAt
        datetime finishedAt
        int durationMs
        string error
        string output
    }
    JOB_LOG {
        string id PK
        string jobId FK
        string level
        string message
    }
    WORKER {
        string id PK
        string hostname
        int pid
        string status
        int concurrency
        datetime lastSeenAt
    }
    WORKER_HEARTBEAT {
        string id PK
        string workerId FK
        int activeJobs
        float cpuLoad
        float memoryMb
    }
    DEAD_LETTER_JOB {
        string id PK
        string originalJobId UK
        string queueId
        string type
        string payload
        int attempts
        string lastError
    }
```

## Key design choices

- **Primary keys**: UUID strings everywhere. This avoids leaking sequential IDs across an eventual
  multi-tenant/public API surface, and lets job/worker IDs be generated client-side if ever needed
  (e.g. idempotent creation from a retrying HTTP client).
- **Foreign keys & cascading**: `User`, `Project`, `Queue`, `Job`, `JobExecution`, `JobLog`, and
  `WorkerHeartbeat` all cascade-delete from their parent (`onDelete: Cascade`), so deleting an
  Organization/Project/Queue/Job cleans up everything beneath it — no orphaned rows to garbage collect.
  `RetryPolicy` and `Worker` references from `Job`/`JobExecution` are deliberately **not** cascading:
  a retry policy or worker can be deleted/retired without invalidating historical job records.
- **Indexes**: `Job` has a composite index on `(queueId, status, priority)` — exactly the shape of the
  atomic-claim query — and `(status, nextRunAt)` for the cron-promotion sweep. `JobExecution` and
  `JobLog` are indexed on `jobId` since the dashboard's job-detail view is the main read path for both.
- **Normalization**: the schema is in 3NF. `RetryPolicy` is extracted into its own table (rather than
  columns on `Queue`/`Job`) because it's reused across many queues/jobs and is edited independently of
  them. `JobExecution` is a separate table from `Job` (rather than a JSON blob column) specifically so
  retry history and per-attempt metrics are queryable and indexable.
- **Denormalization tradeoff**: `Job.payload` and `DeadLetterJob.payload` are stored as JSON strings
  rather than fully normalized columns, since job payloads are arbitrary and handler-defined — this is
  the same tradeoff most job-queue systems (Sidekiq, Bull, Celery) make.
- **Performance**: `groupBy` on `Job.status` (used for queue stats) benefits from the composite index
  above; execution-history pagination is bounded (`take: 50`) to keep the dashboard's throughput
  calculation O(1) relative to total job volume rather than scanning the whole table.
