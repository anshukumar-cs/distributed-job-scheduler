# API Documentation

Base URL: `http://localhost:4000/api`

All endpoints except `/auth/register` and `/auth/login` require:
```
Authorization: Bearer <token>
```

---

## Auth

### `POST /auth/register`
Creates a new Organization + first ADMIN user.

Body:
```json
{ "orgName": "Acme Corp", "name": "Ada Admin", "email": "[email protected]", "password": "password123" }
```
Response `201`: `{ "token": "...", "user": { "id", "name", "email", "role" } }`

### `POST /auth/login`
Body: `{ "email": "...", "password": "..." }` → same response shape as register.

---

## Projects

### `GET /projects`
List all projects for the caller's organization (with their queues).

### `POST /projects`
Body: `{ "name": "string", "description": "string?" }`

### `GET /projects/:id`

---

## Queues

### `POST /queues/project/:projectId`
```json
{
  "name": "email-queue",
  "priority": 10,
  "concurrencyLimit": 5,
  "retryPolicy": {
    "strategy": "EXPONENTIAL",
    "maxAttempts": 5,
    "baseDelayMs": 1000,
    "maxDelayMs": 60000,
    "multiplier": 2
  }
}
```
`retryPolicy` is optional; omit it to use the built-in default when a job fails.

### `GET /queues/project/:projectId`
Lists queues for a project.

### `POST /queues/:id/pause` / `POST /queues/:id/resume`
Toggles whether workers will claim jobs from this queue.

### `GET /queues/:id/stats`
Returns status counts, recent throughput (success/failure counts over the last 50 executions),
and average execution duration.

---

## Jobs

### `POST /jobs`
Creates a single job.
```json
{
  "queueId": "uuid",
  "type": "send-email",
  "payload": { "to": "[email protected]" },
  "jobKind": "IMMEDIATE",
  "runAt": "2026-07-05T10:00:00.000Z",
  "cronExpression": "0 */6 * * *",
  "maxAttempts": 5,
  "idempotencyKey": "optional-unique-string"
}
```
- `jobKind`: one of `IMMEDIATE | DELAYED | SCHEDULED | RECURRING | BATCH`.
- `runAt` is required for `DELAYED`/`SCHEDULED`.
- `cronExpression` is required for `RECURRING` (standard 5 or 6-field cron syntax).
- `idempotencyKey`, if reused, returns the original job instead of creating a duplicate.

### `POST /jobs/batch`
```json
{ "queueId": "uuid", "type": "resize-image", "payloads": [{ "url": "a.png" }, { "url": "b.png" }] }
```
Creates many jobs sharing one `batchId` in a single transaction.

### `GET /jobs?queueId=&status=&page=&pageSize=`
Paginated, filterable job list. `pageSize` capped at 100.

### `GET /jobs/:id`
Full job detail including execution history and logs.

### `POST /jobs/:id/cancel`

### `GET /jobs/dlq/list`
Lists jobs that exhausted all retries.

### `POST /jobs/dlq/:id/retry`
Resets the original job to `QUEUED` with a fresh attempt counter and removes the DLQ entry.

---

## Workers

### `GET /workers`
Lists registered worker processes with their most recent heartbeat (active job count, CPU load, memory).

---

## Error format

All errors: `{ "error": "message", "details"?: {...} }` with an appropriate HTTP status
(400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 500 server error).
