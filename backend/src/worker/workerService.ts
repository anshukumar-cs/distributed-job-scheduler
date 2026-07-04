import dotenv from "dotenv";
dotenv.config();

import { prisma } from "../config/db";
import * as jobService from "../services/job.service";
import * as workerService from "../services/worker.service";
import { executeJob } from "./jobExecutor";

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS ?? 1000);
const HEARTBEAT_INTERVAL_MS = Number(process.env.WORKER_HEARTBEAT_INTERVAL_MS ?? 5000);
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 5);

let workerId: string;
let draining = false;
let activeJobs = 0;
let pollTimer: NodeJS.Timeout;
let heartbeatTimer: NodeJS.Timeout;

async function getActiveQueueIds(): Promise<string[]> {
  const queues = await prisma.queue.findMany({ where: { isPaused: false }, select: { id: true } });
  return queues.map((q) => q.id);
}

async function runOneJob(job: { id: string; type: string; payload: string }) {
  activeJobs++;
  const start = Date.now();
  const execution = await prisma.jobExecution.create({
    data: { jobId: job.id, attempt: 1, workerId, status: "RUNNING" },
  });

  try {
    await jobService.markRunning(job.id);
    await jobService.appendLog(job.id, `Worker ${workerId} started execution`);

    const payload = JSON.parse(job.payload || "{}");
    const result = await executeJob(job.type, payload);

    const durationMs = Date.now() - start;
    await jobService.markCompleted(job.id, result, execution.id, durationMs);
    await jobService.appendLog(job.id, `Completed successfully in ${durationMs}ms`);
  } catch (err) {
    const durationMs = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    await jobService.markFailedAndMaybeRetry(job.id, message, execution.id, durationMs);
    await jobService.appendLog(job.id, `Execution failed: ${message}`, "error");
  } finally {
    activeJobs--;
  }
}

async function pollAndClaim() {
  if (draining) return;
  const availableSlots = CONCURRENCY - activeJobs;
  if (availableSlots <= 0) return;

  try {
    const queueIds = await getActiveQueueIds();
    if (queueIds.length === 0) return;

    const claimed = await jobService.claimJobs(workerId, queueIds, availableSlots);
    // Fire-and-forget: each job runs independently so the poll loop isn't blocked.
    for (const job of claimed) {
      runOneJob({ id: job.id, type: job.type, payload: job.payload });
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[worker] poll error:", err);
  }
}

async function sendHeartbeat() {
  try {
    await workerService.heartbeat(workerId, activeJobs);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[worker] heartbeat error:", err);
  }
}

async function gracefulShutdown(signal: string) {
  // eslint-disable-next-line no-console
  console.log(`\n[worker] received ${signal}, draining (${activeJobs} job(s) in flight)...`);
  draining = true;
  clearInterval(pollTimer);
  clearInterval(heartbeatTimer);
  await workerService.markDraining(workerId);

  const deadline = Date.now() + 30_000; // give in-flight jobs up to 30s to finish
  while (activeJobs > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 250));
  }

  await workerService.markOffline(workerId);
  // eslint-disable-next-line no-console
  console.log("[worker] shutdown complete");
  await prisma.$disconnect();
  process.exit(0);
}

async function main() {
  const worker = await workerService.registerWorker(CONCURRENCY);
  workerId = worker.id;
  // eslint-disable-next-line no-console
  console.log(`[worker] started id=${workerId} concurrency=${CONCURRENCY}`);

  pollTimer = setInterval(pollAndClaim, POLL_INTERVAL_MS);
  heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("[worker] fatal error on startup:", err);
  process.exit(1);
});
