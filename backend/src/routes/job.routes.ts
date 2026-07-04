import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { prisma } from "../config/db";
import * as jobService from "../services/job.service";

const router = Router();
router.use(requireAuth);

const createJobSchema = z.object({
  queueId: z.string(),
  type: z.string().min(1),
  payload: z.record(z.unknown()).default({}),
  jobKind: z.enum(["IMMEDIATE", "DELAYED", "SCHEDULED", "RECURRING", "BATCH"]).default("IMMEDIATE"),
  runAt: z.string().datetime().optional(),
  cronExpression: z.string().optional(),
  maxAttempts: z.number().int().positive().optional(),
  idempotencyKey: z.string().optional(),
});

router.post("/", async (req, res) => {
  const data = createJobSchema.parse(req.body);
  const job = await jobService.createJob(data);
  res.status(201).json(job);
});

const batchSchema = z.object({
  queueId: z.string(),
  type: z.string().min(1),
  payloads: z.array(z.record(z.unknown())).min(1),
});

router.post("/batch", async (req, res) => {
  const data = batchSchema.parse(req.body);
  const result = await jobService.createBatch(data.queueId, data.type, data.payloads);
  res.status(201).json(result);
});

// GET /jobs?queueId=&status=&page=&pageSize=
router.get("/", async (req, res) => {
  const { queueId, status, page = "1", pageSize = "25" } = req.query as Record<string, string>;
  const take = Math.min(parseInt(pageSize, 10) || 25, 100);
  const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;

  const where: Record<string, unknown> = {};
  if (queueId) where.queueId = queueId;
  if (status) where.status = status;

  const [items, total] = await Promise.all([
    prisma.job.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.job.count({ where }),
  ]);

  res.json({ items, total, page: Number(page), pageSize: take });
});

router.get("/:id", async (req, res) => {
  const job = await prisma.job.findUnique({
    where: { id: req.params.id },
    include: { executions: { orderBy: { startedAt: "desc" } }, logs: { orderBy: { createdAt: "desc" } } },
  });
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(job);
});

router.post("/:id/cancel", async (req, res) => {
  const job = await prisma.job.update({ where: { id: req.params.id }, data: { status: "CANCELLED" } });
  res.json(job);
});

// Dead Letter Queue management
router.get("/dlq/list", async (req, res) => {
  res.json(await prisma.deadLetterJob.findMany({ orderBy: { movedAt: "desc" } }));
});

router.post("/dlq/:id/retry", async (req, res) => {
  res.json(await jobService.retryDeadLetterJob(req.params.id));
});

export default router;
