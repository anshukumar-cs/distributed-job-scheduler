import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import * as workerService from "../services/worker.service";

const router = Router();
router.use(requireAuth);

router.get("/", async (_req, res) => {
  res.json(await workerService.listWorkers());
});

export default router;
