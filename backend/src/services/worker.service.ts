import os from "os";
import { prisma } from "../config/db";

export async function registerWorker(concurrency: number) {
  return prisma.worker.create({
    data: { hostname: os.hostname(), pid: process.pid, concurrency, status: "ONLINE" },
  });
}

export async function heartbeat(workerId: string, activeJobs: number) {
  await prisma.worker.update({ where: { id: workerId }, data: { lastSeenAt: new Date() } });
  return prisma.workerHeartbeat.create({
    data: {
      workerId,
      activeJobs,
      cpuLoad: os.loadavg()[0],
      memoryMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 100) / 100,
    },
  });
}

export async function markDraining(workerId: string) {
  return prisma.worker.update({ where: { id: workerId }, data: { status: "DRAINING" } });
}

export async function markOffline(workerId: string) {
  return prisma.worker.update({ where: { id: workerId }, data: { status: "OFFLINE" } });
}

export async function listWorkers() {
  return prisma.worker.findMany({
    orderBy: { lastSeenAt: "desc" },
    include: { heartbeats: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
}
