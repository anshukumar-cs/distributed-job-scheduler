import { prisma } from "../config/db";
import { ApiError } from "../middleware/errorHandler";

export async function createQueue(projectId: string, data: {
  name: string;
  priority?: number;
  concurrencyLimit?: number;
  retryPolicy?: {
    strategy: "FIXED" | "LINEAR" | "EXPONENTIAL";
    maxAttempts: number;
    baseDelayMs: number;
    maxDelayMs: number;
    multiplier: number;
  };
}) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new ApiError(404, "Project not found");

  let retryPolicyId: string | undefined;
  if (data.retryPolicy) {
    const rp = await prisma.retryPolicy.create({
      data: { name: `${data.name}-policy`, ...data.retryPolicy },
    });
    retryPolicyId = rp.id;
  }

  return prisma.queue.create({
    data: {
      projectId,
      name: data.name,
      priority: data.priority ?? 0,
      concurrencyLimit: data.concurrencyLimit ?? 5,
      retryPolicyId,
    },
  });
}

export async function setPaused(queueId: string, paused: boolean) {
  return prisma.queue.update({ where: { id: queueId }, data: { isPaused: paused } });
}

export async function getQueueStats(queueId: string) {
  const queue = await prisma.queue.findUnique({ where: { id: queueId } });
  if (!queue) throw new ApiError(404, "Queue not found");

  const grouped = await prisma.job.groupBy({
    by: ["status"],
    where: { queueId },
    _count: { _all: true },
  });

  const counts: Record<string, number> = {};
  for (const g of grouped) counts[g.status] = g._count._all;

  const recentExecutions = await prisma.jobExecution.findMany({
    where: { job: { queueId } },
    orderBy: { startedAt: "desc" },
    take: 50,
  });

  const successCount = recentExecutions.filter((e) => e.status === "SUCCESS").length;
  const failureCount = recentExecutions.filter((e) => e.status === "FAILURE").length;
  const avgDurationMs =
    recentExecutions.filter((e) => e.durationMs != null).reduce((sum, e) => sum + (e.durationMs || 0), 0) /
      (recentExecutions.filter((e) => e.durationMs != null).length || 1);

  return {
    queue,
    statusCounts: counts,
    throughput: { successCount, failureCount, avgDurationMs: Math.round(avgDurationMs) },
  };
}

export async function listQueuesForProject(projectId: string) {
  return prisma.queue.findMany({ where: { projectId }, include: { retryPolicy: true } });
}
