import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { db } from "./db";
import { deployments } from "./db/schema";

export async function getDeploymentForUser(id: string, userId: string) {
  const [row] = await db
    .select()
    .from(deployments)
    .where(and(eq(deployments.id, id), eq(deployments.userId, userId)));
  return row ?? null;
}

export async function requireDeploymentForUser(id: string, userId: string) {
  const row = await getDeploymentForUser(id, userId);
  if (!row) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Deployment not found.",
    });
  }
  return row;
}
