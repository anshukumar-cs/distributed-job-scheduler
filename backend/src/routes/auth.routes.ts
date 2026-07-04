import { Router } from "express";
import { z } from "zod";
import * as authService from "../services/auth.service";

const router = Router();

const registerSchema = z.object({
  orgName: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

router.post("/register", async (req, res) => {
  const data = registerSchema.parse(req.body);
  const result = await authService.registerOrgAndAdmin(data);
  res.status(201).json(result);
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/login", async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const result = await authService.login(email, password);
  res.json(result);
});

export default router;
