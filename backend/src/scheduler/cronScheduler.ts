import cron from "node-cron";
import parser from "cron-parser";
import { prisma } from "../config/db";

/**
 * Recurring jobs are stored as a single Job row with jobKind=RECURRING and
 * a cronExpression. This scheduler runs every few seconds, finds recurring
 * "template" jobs whose nextRunAt has passed, and:
 *   1. Spawns a fresh QUEUED job instance (of jobKind RECURRING) for a worker
 *      to pick up — so execution history/retries are tracked per-occurrence.
 *   2. Advances the template's own nextRunAt to the next cron occurrence.
 *
 * This keeps "the schedule" and "an individual run" as separate concerns,
 * mirroring how systems like Airflow/cron+queue hybrids behave.
 */
export function startCronScheduler() {
  cron.schedule("*/5 * * * * *", async () => {
    try {
      await promoteDueRecurringJobs();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[cron-scheduler] error promoting recurring jobs:", err);
    }
  });
  // eslint-disable-next-line no-console
  console.log("[cron-scheduler] started (checking every 5s)");
}

async function promoteDueRecurringJobs() {
  const now = new Date();
  const due = await prisma.job.findMany({
    where: { jobKind: "RECURRING", status: "SCHEDULED", nextRunAt: { lte: now } },
  });

  for (const template of due) {
    await prisma.$transaction([
      prisma.job.create({
        data: {
          queueId: template.queueId,
          type: template.type,
          payload: template.payload,
          jobKind: "RECURRING",
          status: "QUEUED",
          priority: template.priority,
          cronExpression: template.cronExpression,
          maxAttempts: template.maxAttempts,
          retryPolicyId: template.retryPolicyId,
          batchId: template.id, // link occurrences back to their template
        },
      }),
      prisma.job.update({
        where: { id: template.id },
        data: {
          nextRunAt: template.cronExpression
            ? parser.parseExpression(template.cronExpression).next().toDate()
            : null,
        },
      }),
    ]);
  }
}
