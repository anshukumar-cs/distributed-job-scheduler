import "express-async-errors";
import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes";
import projectRoutes from "./routes/project.routes";
import queueRoutes from "./routes/queue.routes";
import jobRoutes from "./routes/job.routes";
import workerRoutes from "./routes/worker.routes";
import { errorHandler } from "./middleware/errorHandler";
import { startCronScheduler } from "./scheduler/cronScheduler";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok", timestamp: new Date().toISOString() }));

app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/queues", queueRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/workers", workerRoutes);

app.use(errorHandler);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`API server listening on http://localhost:${PORT}`);
  // The cron scheduler runs inside the API process: it just promotes
  // RECURRING jobs whose nextRunAt has passed into fresh QUEUED job rows.
  // Actual execution is always done by worker processes.
  startCronScheduler();
});
