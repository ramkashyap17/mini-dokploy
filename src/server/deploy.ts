import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "./db";
import { deployments } from "./db/schema";
import { deploymentSubdomain } from "./config";
import { cloneAndBuild } from "./docker/build";
import { createUserService, removeUserService } from "./docker/service";
import { log } from "./logs";

function parseCustomLabels(raw: string | null): Record<string, string> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return Object.keys(parsed).length ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function runDeploy(deploymentId: string, redeploy = false) {
  const [row] = await db
    .select()
    .from(deployments)
    .where(eq(deployments.id, deploymentId));

  if (!row) {
    throw new Error("Deployment not found");
  }

  const customLabels = parseCustomLabels(row.customLabels);
  const imageTag = `mini-dokploy/${row.slug}:${Date.now()}`;

  try {
    await db
      .update(deployments)
      .set({ status: "building", errorMessage: null, updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));

    if (redeploy) {
      log(deploymentId, "Redeploy started");
    } else {
      log(deploymentId, "Deploy started");
    }

    await cloneAndBuild(
      deploymentId,
      row.gitUrl,
      row.dockerfilePath,
      imageTag
    );

    await db
      .update(deployments)
      .set({ status: "deploying", imageTag, updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));

    const serviceId = await createUserService(
      deploymentId,
      row.slug,
      imageTag,
      row.port,
      customLabels
    );

    await db
      .update(deployments)
      .set({
        status: "running",
        imageTag,
        serviceId,
        updatedAt: new Date(),
      })
      .where(eq(deployments.id, deploymentId));

    log(deploymentId, `Live at http://${deploymentSubdomain(row.slug)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log(deploymentId, `Failed: ${message}`);
    await db
      .update(deployments)
      .set({ status: "failed", errorMessage: message, updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));
  }
}

export async function createDeployment(input: {
  gitUrl: string;
  dockerfilePath: string;
  port: number;
  customLabels?: Record<string, string>;
}) {
  const id = nanoid(12);
  const slug = `app-${id.toLowerCase()}`;
  const subdomain = deploymentSubdomain(slug);

  await db.insert(deployments).values({
    id,
    slug,
    gitUrl: input.gitUrl,
    dockerfilePath: input.dockerfilePath,
    port: input.port,
    subdomain,
    customLabels: input.customLabels
      ? JSON.stringify(input.customLabels)
      : null,
    status: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  void runDeploy(id);
  return id;
}

export async function redeployDeployment(id: string) {
  await db
    .update(deployments)
    .set({ status: "pending", updatedAt: new Date() })
    .where(eq(deployments.id, id));
  void runDeploy(id, true);
}

export async function removeDeployment(id: string) {
  const [row] = await db
    .select()
    .from(deployments)
    .where(eq(deployments.id, id));

  if (!row) return;

  await removeUserService(id, row.slug);
  await db
    .update(deployments)
    .set({ status: "removed", updatedAt: new Date() })
    .where(eq(deployments.id, id));
  log(id, "Deployment removed");
}
