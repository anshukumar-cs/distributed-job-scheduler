import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
 
const prisma = new PrismaClient();
 
async function main() {
  const passwordHash = await bcrypt.hash("password123", 10);
 
  const org = await prisma.organization.create({
    data: {
      name: "Acme Corp",
      users: { create: { name: "Ada Admin", email: "admin" + "@acme.test", passwordHash, role: "ADMIN" } },
    },
  });
 
  const project = await prisma.project.create({
    data: { name: "Notifications Platform", organizationId: org.id, description: "Email/SMS/push jobs" },
  });
 
  const retryPolicy = await prisma.retryPolicy.create({
    data: { name: "default-exponential", strategy: "EXPONENTIAL", maxAttempts: 5, baseDelayMs: 1000, maxDelayMs: 60000, multiplier: 2 },
  });
 
  const queue = await prisma.queue.create({
    data: { name: "email-queue", projectId: project.id, priority: 10, concurrencyLimit: 5, retryPolicyId: retryPolicy.id },
  });
 
  await prisma.job.create({
    data: { queueId: queue.id, type: "echo", payload: JSON.stringify({ hello: "world" }), jobKind: "IMMEDIATE", status: "QUEUED" },
  });
 
  await prisma.job.create({
    data: { queueId: queue.id, type: "fail-randomly", payload: JSON.stringify({ failureRate: 0.7 }), jobKind: "IMMEDIATE", status: "QUEUED", retryPolicyId: retryPolicy.id },
  });
 
  await prisma.job.create({
    data: {
      queueId: queue.id,
      type: "echo",
      payload: JSON.stringify({ recurring: true }),
      jobKind: "RECURRING",
      status: "SCHEDULED",
      cronExpression: "*/30 * * * * *",
      nextRunAt: new Date(Date.now() + 5000),
    },
  });
 
  console.log("Seed complete. Login with admin" + "@acme.test / password123");
}
 
main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());