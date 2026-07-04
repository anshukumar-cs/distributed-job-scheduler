import { prisma } from "../config/db";

export async function createProject(organizationId: string, name: string, description?: string) {
  return prisma.project.create({ data: { organizationId, name, description } });
}

export async function listProjects(organizationId: string) {
  return prisma.project.findMany({ where: { organizationId }, include: { queues: true } });
}

export async function getProject(id: string) {
  return prisma.project.findUnique({ where: { id }, include: { queues: true } });
}
