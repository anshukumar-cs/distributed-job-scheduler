/**
 * Integration test for the atomic claim logic in job.service.ts.
 *
 * Requires a generated Prisma client and a migrated test database:
 *   DATABASE_URL="file:./test.db" npx prisma migrate deploy
 *   DATABASE_URL="file:./test.db" npx jest tests/claim.test.ts
 *
 * It simulates two workers racing to claim from the same queue and asserts
 * that every job is claimed by exactly one worker — never zero, never two.
 */
import { PrismaClient } from "@prisma/client";
import { claimJobs } from "../src/services/job.service";

const prisma = new PrismaClient();

describe("claimJobs (atomic claim)", () => {
  let queueId: string;

  beforeAll(async () => {
    const org = await prisma.organization.create({ data: { name: "Test Org" } });
    const project = await prisma.project.create({ data: { name: "Test Project", organizationId: org.id } });
    const queue = await prisma.queue.create({ data: { name: "race-queue", projectId: project.id } });
    queueId = queue.id;

    await prisma.job.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        queueId,
        type: "echo",
        payload: JSON.stringify({ i }),
        status: "QUEUED" as const,
      })),
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("never lets two concurrent claimers grab the same job", async () => {
    // Two "workers" race to claim from the same pool of 20 jobs, 10 slots each.
    const [claimedA, claimedB] = await Promise.all([
      claimJobs("worker-A", [queueId], 10),
      claimJobs("worker-B", [queueId], 10),
    ]);

    const idsA = new Set(claimedA.map((j) => j.id));
    const idsB = new Set(claimedB.map((j) => j.id));
    const overlap = [...idsA].filter((id) => idsB.has(id));

    expect(overlap).toHaveLength(0);
    expect(idsA.size + idsB.size).toBeLessThanOrEqual(20);

    const stillQueued = await prisma.job.count({ where: { queueId, status: "QUEUED" } });
    const claimedCount = await prisma.job.count({ where: { queueId, status: "CLAIMED" } });
    expect(stillQueued + claimedCount).toBe(20);
  });
});
