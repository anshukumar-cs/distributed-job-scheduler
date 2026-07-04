import { Router } from "express";
import { z } from "zod";
import { requireAuth, AuthedRequest } from "../middleware/auth";
import * as projectService from "../services/project.service";

const router = Router();
router.use(requireAuth);

router.get("/", async (req: AuthedRequest, res) => {
  const projects = await projectService.listProjects(req.user!.organizationId);
  res.json(projects);
});

const createSchema = z.object({ name: z.string().min(1), description: z.string().optional() });

router.post("/", async (req: AuthedRequest, res) => {
  const data = createSchema.parse(req.body);
  const project = await projectService.createProject(req.user!.organizationId, data.name, data.description);
  res.status(201).json(project);
});

router.get("/:id", async (req, res) => {
  const project = await projectService.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  res.json(project);
});

export default router;
