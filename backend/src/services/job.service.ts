import { v4 as uuid } from "uuid";
import parser from "cron-parser";
import { prisma } from "../config/db";
import { ApiError } from "../middleware/errorHandler";
import { computeBackoffDelayMs, shouldRetry, RetryStrategy } from "../utils/retry";

export interface CreateJobInput {
  queueId: string;
  type: string;
  payload: Record<string, unknown>;
  jobKind: "IMMEDIATE" | "DELAYED" | "SCHEDULED" | "RECURRING" | "BATCH";
  runAt?: string; // ISO date, required for DELAYED/SCHEDULED
  cronExpression?: string; // required for RECURRING
  maxAttempts?: number;
  idempotencyKey?: string;
  batchId?: string;
}

/**
 * Creates a single job, wiring up the correct initial status/nextRunAt
 * depending on jobKind. Recurring jobs get their first `nextRunAt`
 * computed from the cron expression; delayed/scheduled jobs use `runAt`.
 */
export async function createJob(input: CreateJobInput) {
  const queue = await prisma.queue.findUnique({ where: { id: input.queueId } });
  if (!queue) throw new ApiError(404, "Queue not found");

  if (input.idempotencyKey) {
    const existing = await prisma.job.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) return existing; // idempotent create: return the original job
  }

  let status: "QUEUED" | "SCHEDULED" = "QUEUED";
  let nextRunAt: Date | null = null;
  let scheduledFor: Date | null = null;

  if (input.jobKind === "DELAYED" || input.jobKind === "SCHEDULED") {
    if (!input.runAt) throw new ApiError(400, "runAt is required for delayed/scheduled jobs");
    scheduledFor = new Date(input.runAt);
    nextRunAt = scheduledFor;
    status = "SCHEDULED";
  } else if (input.jobKind === "RECURRING") {
    if (!input.cronExpression) throw new ApiError(400, "cronExpression is required for recurring jobs");
    const interval = parser.parseExpression(input.cronExpression);
    nextRunAt = interval.next().toDate();
    status = "SCHEDULED";
  }

  return prisma.job.create({
    data: {
      queueId: input.queueId,
      type: input.type,
      payload: JSON.stringify(input.payload ?? {}),
      jobKind: input.jobKind,
      status,
      scheduledFor,
      nextRunAt,
      cronExpression: input.cronExpression,
      maxAttempts: input.maxAttempts,
      idempotencyKey: input.idempotencyKey,
      batchId: input.batchId,
    },
  });
}

/** Creates many jobs at once under a shared batchId, used for BATCH job kind. */
export async function createBatch(queueId: string, type: string, payloads: Record<string, unknown>[]) {
  const batchId = uuid();
  const jobs = await prisma.$transaction(
    payloads.map((payload) =>
      prisma.job.create({
        data: {
          queueId,
          type,
          payload: JSON.stringify(payload),
          jobKind: "BATCH",
          status: "QUEUED",
          batchId,
        },
      })
    )
  );
  return { batchId, jobs };
}

/**
 * Atomically claims up to `limit` claimable jobs across the given queue ids
 * for a worker. This is the core correctness guarantee of the scheduler:
 * two workers racing to claim the same job must never both succeed.
 *
 * Approach: read candidate ids ordered by priority, then attempt a
 * conditional UPDATE per candidate (`WHERE id = ? AND status = 'QUEUED'`).
 * The database only ever applies one such UPDATE per row — whichever
 * worker's statement executes first wins, and the loser's updateMany
 * simply matches zero rows. No explicit row locks or SELECT ... FOR UPDATE
 * are needed because the WHERE clause on status acts as the compare-and-swap
 * condition, and relational databases guarantee this is atomic per statement.
 */
export async function claimJobs(workerId: string, queueIds: string[], limit: number) {
  const now = new Date();

  const candidates = await prisma.job.findMany({
    where: {
      queueId: { in: queueIds },
      status: { in: ["QUEUED", "SCHEDULED"] },
      OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }],
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: limit * 3, // over-fetch since some candidates may lose the race
  });

  const claimed = [];
  for (const job of candidates) {
    if (claimed.length >= limit) break;

    const result = await prisma.job.updateMany({
      where: { id: job.id, status: job.status }, // CAS condition
      data: {
        status: "CLAIMED",
        claimedBy: workerId,
        claimedAt: now,
        lockVersion: { increment: 1 },
      },
    });

    if (result.count === 1) {
      const updated = await prisma.job.findUnique({ where: { id: job.id } });
      if (updated) claimed.push(updated);
    }
  }
  return claimed;
}

export async function markRunning(jobId: string) {
  return prisma.job.update({
    where: { id: jobId },
    data: { status: "RUNNING", startedAt: new Date() },
  });
}

/** Records a successful execution and marks the job completed. */
export async function markCompleted(jobId: string, result: unknown, executionId: string, durationMs: number) {
  return prisma.$transaction([
    prisma.job.update({
      where: { id: jobId },
      data: { status: "COMPLETED", completedAt: new Date(), result: JSON.stringify(result) },
    }),
    prisma.jobExecution.update({
      where: { id: executionId },
      data: { status: "SUCCESS", finishedAt: new Date(), durationMs, output: JSON.stringify(result) },
    }),
  ]);
}

/**
 * Handles a failed execution: decides whether to retry (with backoff,
 * moving the job back to SCHEDULED with a future nextRunAt) or to give up
 * and move it into the Dead Letter Queue.
 */
export async function markFailedAndMaybeRetry(
  jobId: string,
  error: string,
  executionId: string,
  durationMs: number
) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: { retryPolicy: true, queue: { include: { retryPolicy: true } } } });
  if (!job) throw new ApiError(404, "Job not found");

  // strategy is stored as a plain string column (SQLite has no native enum
  // support), so it's cast to our narrower RetryStrategy union here; the
  // value always originates from the fixed set written by queue.service.ts.
  const rawPolicy = job.retryPolicy ?? job.queue.retryPolicy ?? {
    strategy: "EXPONENTIAL",
    baseDelayMs: 1000,
    maxDelayMs: 60000,
    multiplier: 2,
  };
  const policy = { ...rawPolicy, strategy: rawPolicy.strategy as RetryStrategy };
  const maxAttempts = job.maxAttempts ?? 5;
  const attempts = job.attempts + 1;

  await prisma.jobExecution.update({
    where: { id: executionId },
    data: { status: "FAILURE", finishedAt: new Date(), durationMs, error },
  });

  if (shouldRetry(attempts, maxAttempts)) {
    const delayMs = computeBackoffDelayMs(policy, attempts);
    return prisma.job.update({
      where: { id: jobId },
      data: {
        status: "SCHEDULED",
        attempts,
        lastError: error,
        nextRunAt: new Date(Date.now() + delayMs),
        claimedBy: null,
        claimedAt: null,
      },
    });
  }

  // Permanent failure: move to Dead Letter Queue
  return prisma.$transaction([
    prisma.job.update({
      where: { id: jobId },
      data: { status: "DEAD_LETTER", attempts, lastError: error },
    }),
    prisma.deadLetterJob.create({
      data: {
        originalJobId: job.id,
        queueId: job.queueId,
        type: job.type,
        payload: job.payload,
        attempts,
        lastError: error,
      },
    }),
  ]);
}

/** Manually retries a job sitting in the Dead Letter Queue. */
export async function retryDeadLetterJob(dlqId: string) {
  const dlq = await prisma.deadLetterJob.findUnique({ where: { id: dlqId } });
  if (!dlq) throw new ApiError(404, "Dead letter entry not found");

  await prisma.job.update({
    where: { id: dlq.originalJobId },
    data: { status: "QUEUED", attempts: 0, lastError: null, nextRunAt: null },
  });
  return prisma.deadLetterJob.delete({ where: { id: dlqId } });
}

export async function appendLog(jobId: string, message: string, level: "info" | "warn" | "error" = "info") {
  return prisma.jobLog.create({ data: { jobId, message, level } });
}
