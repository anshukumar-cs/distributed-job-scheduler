import bcrypt from "bcryptjs";
import { prisma } from "../config/db";
import { signToken } from "../utils/jwt";
import { ApiError } from "../middleware/errorHandler";

export async function registerOrgAndAdmin(params: {
  orgName: string;
  name: string;
  email: string;
  password: string;
}) {
  const existing = await prisma.user.findUnique({ where: { email: params.email } });
  if (existing) throw new ApiError(409, "Email already in use");

  const passwordHash = await bcrypt.hash(params.password, 10);

  const org = await prisma.organization.create({
    data: {
      name: params.orgName,
      users: {
        create: {
          name: params.name,
          email: params.email,
          passwordHash,
          role: "ADMIN",
        },
      },
    },
    include: { users: true },
  });

  const admin = org.users[0];
  const token = signToken({ userId: admin.id, organizationId: org.id, role: admin.role });
  return { token, user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } };
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new ApiError(401, "Invalid credentials");

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) throw new ApiError(401, "Invalid credentials");

  const token = signToken({ userId: user.id, organizationId: user.organizationId, role: user.role });
  return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
}
