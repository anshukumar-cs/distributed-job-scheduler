import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import * as queueService from "../services/queue.service";

const router = Router();
router.use(requireAuth);

const retryPolicySchema = z.object({
  strategy: z.enum(["FIXED", "LINEAR", "EXPONENTIAL"]),
  maxAttempts: z.number().int().min(1),
  baseDelayMs: z.number().int().min(0),
  maxDelayMs: z.number().int().min(0),
  multiplier: z.number().min(1),
});

const createQueueSchema = z.object({
  name: z.string().min(1),
  priority: z.number().int().optional(),
  concurrencyLimit: z.number().int().positive().optional(),
  retryPolicy: retryPolicySchema.optional(),
});

router.post("/project/:projectId", async (req, res) => {
  const data = createQueueSchema.parse(req.body);
  const queue = await queueService.createQueue(req.params.projectId, data);
  res.status(201).json(queue);
});

router.get("/project/:projectId", async (req, res) => {
  res.json(await queueService.listQueuesForProject(req.params.projectId));
});

router.post("/:id/pause", async (req, res) => {
  res.json(await queueService.setPaused(req.params.id, true));
});

router.post("/:id/resume", async (req, res) => {
  res.json(await queueService.setPaused(req.params.id, false));
});

router.get("/:id/stats", async (req, res) => {
  res.json(await queueService.getQueueStats(req.params.id));
});

export default router;
