import { eq } from "drizzle-orm";
import { customAlphabet } from "nanoid";
import { dockerImageRef, newDeploymentSlug } from "./slug";

const deploymentRowId = customAlphabet(
  "abcdefghijklmnopqrstuvwxyz0123456789",
  12
);
import { db } from "./db";
import { deployments } from "./db/schema";
import { deploymentSubdomain } from "./config";
import { cloneAndBuild } from "./docker/build";
import {
  createUserService,
  removeUserService,
  scaleUserService,
  waitForServiceGone,
  waitForServiceReady,
} from "./docker/service";
import { log } from "./logs";
import { requireDeploymentForUser } from "./deployments";
import {
  DeployCancelledError,
  assertDeploymentActive,
  deployQueue,
} from "./deploy-queue";
import { sanitizeCustomTraefikLabels } from "./docker/custom-labels";

function parseCustomLabels(raw: string | null): Record<string, string> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return Object.keys(parsed).length ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function runDeploy(
  deploymentId: string,
  redeploy = false,
  token?: symbol
) {
  const [row] = await db
    .select()
    .from(deployments)
    .where(eq(deployments.id, deploymentId));

  if (!row) {
    throw new Error("Deployment not found");
  }

  const customLabels = parseCustomLabels(row.customLabels);
  const imageTag = dockerImageRef(row.slug);

  try {
    if (token) assertDeploymentActive(deploymentId, token);

    await db
      .update(deployments)
      .set({ status: "building", errorMessage: null, updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));

    if (redeploy) {
      log(deploymentId, "Redeploy started");
    } else {
      log(deploymentId, "Deploy started");
    }

    const {
      imageTag: builtTag,
      exposePorts,
      suggestedPort,
      suggestedPortHint,
    } = await cloneAndBuild(
      deploymentId,
      row.gitUrl,
      row.dockerfilePath,
      imageTag
    );

    if (token) assertDeploymentActive(deploymentId, token);

    let effectivePort = row.port;
    if (exposePorts.length === 1 && exposePorts[0] !== row.port) {
      effectivePort = exposePorts[0];
      log(
        deploymentId,
        `Using port ${effectivePort} from Dockerfile EXPOSE (you entered ${row.port}).`
      );
      await db
        .update(deployments)
        .set({ port: effectivePort, updatedAt: new Date() })
        .where(eq(deployments.id, deploymentId));
    } else if (
      exposePorts.length === 0 &&
      suggestedPort != null &&
      suggestedPort !== row.port &&
      suggestedPortHint
    ) {
      effectivePort = suggestedPort;
      log(
        deploymentId,
        `Using port ${effectivePort} (${suggestedPortHint}; you entered ${row.port}).`
      );
      await db
        .update(deployments)
        .set({ port: effectivePort, updatedAt: new Date() })
        .where(eq(deployments.id, deploymentId));
    } else if (
      exposePorts.length > 0 &&
      !exposePorts.includes(row.port)
    ) {
      log(
        deploymentId,
        `Warning: exposed port ${row.port} does not match Dockerfile EXPOSE (${exposePorts.join(", ")}).`
      );
    }

    await db
      .update(deployments)
      .set({ status: "deploying", imageTag: builtTag, updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));

    if (token) assertDeploymentActive(deploymentId, token);

    // Ensure no leftover Swarm service for this slug (redeploy / failed prior attempt)
    await removeUserService(deploymentId, row.slug);
    await waitForServiceGone(deploymentId, row.slug);

    const serviceId = await createUserService(
      deploymentId,
      row.slug,
      builtTag,
      effectivePort,
      customLabels
    );

    try {
      await waitForServiceReady(
        deploymentId,
        row.slug,
        effectivePort,
        serviceId,
        exposePorts
      );
    } catch (readyErr) {
      await removeUserService(deploymentId, row.slug);
      throw readyErr;
    }

    if (token) assertDeploymentActive(deploymentId, token);

    await db
      .update(deployments)
      .set({
        status: "running",
        imageTag: builtTag,
        serviceId,
        updatedAt: new Date(),
      })
      .where(eq(deployments.id, deploymentId));

    log(deploymentId, `Live at http://${deploymentSubdomain(row.slug)}`);
  } catch (err) {
    if (err instanceof DeployCancelledError) return;
    const message = err instanceof Error ? err.message : String(err);
    log(deploymentId, `Failed: ${message}`);
    await db
      .update(deployments)
      .set({ status: "failed", errorMessage: message, updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));
  }
}

export async function createDeployment(
  userId: string,
  input: {
    gitUrl: string;
    dockerfilePath: string;
    port: number;
    customLabels?: Record<string, string>;
  }
) {
  const id = deploymentRowId();
  const slug = newDeploymentSlug();
  const subdomain = deploymentSubdomain(slug);
  const customLabels = sanitizeCustomTraefikLabels(slug, input.customLabels);

  await db.insert(deployments).values({
    id,
    userId,
    slug,
    gitUrl: input.gitUrl,
    dockerfilePath: input.dockerfilePath,
    port: input.port,
    subdomain,
    customLabels: customLabels ? JSON.stringify(customLabels) : null,
    status: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  deployQueue.scheduleDeploy(id, userId);
  return id;
}

export async function redeployDeployment(id: string, userId: string) {
  const row = await requireDeploymentForUser(id, userId);
  await removeUserService(id, row.slug);
  await waitForServiceGone(id, row.slug);
  await db
    .update(deployments)
    .set({ status: "pending", updatedAt: new Date() })
    .where(eq(deployments.id, id));
  deployQueue.scheduleDeploy(id, userId, true);
}

export async function removeDeployment(id: string, userId: string) {
  const row = await requireDeploymentForUser(id, userId);

  await removeUserService(id, row.slug);
  await waitForServiceGone(id, row.slug);
  await db
    .update(deployments)
    .set({ status: "removed", updatedAt: new Date() })
    .where(eq(deployments.id, id));
  log(id, "Deployment removed");
}

export async function stopDeployment(id: string, userId: string) {
  const row = await requireDeploymentForUser(id, userId);
  if (row.status !== "running") {
    throw new Error("Only running deployments can be stopped");
  }
  if (!row.serviceId && !row.imageTag) {
    throw new Error("No Swarm service to stop");
  }

  const serviceId = await scaleUserService(
    id,
    row.slug,
    row.serviceId ?? "",
    0
  );

  await db
    .update(deployments)
    .set({ status: "stopped", serviceId, updatedAt: new Date() })
    .where(eq(deployments.id, id));

  log(id, "Deployment stopped");
}

export async function startDeployment(id: string, userId: string) {
  const row = await requireDeploymentForUser(id, userId);
  if (row.status !== "stopped") {
    throw new Error("Only stopped deployments can be started");
  }
  if (!row.imageTag) {
    throw new Error("No built image — redeploy first");
  }

  await db
    .update(deployments)
    .set({ status: "deploying", errorMessage: null, updatedAt: new Date() })
    .where(eq(deployments.id, id));

  deployQueue.scheduleStart(id, userId);
}

export async function runStart(id: string, token?: symbol) {
  const [row] = await db
    .select()
    .from(deployments)
    .where(eq(deployments.id, id));

  if (!row?.imageTag) return;

  const customLabels = parseCustomLabels(row.customLabels);

  log(id, "Starting deployment…");

  try {
    if (token) assertDeploymentActive(id, token);

    let serviceId: string;
    try {
      serviceId = await scaleUserService(
        id,
        row.slug,
        row.serviceId ?? "",
        1
      );
    } catch {
      serviceId = await createUserService(
        id,
        row.slug,
        row.imageTag,
        row.port,
        customLabels
      );
    }

    await waitForServiceReady(id, row.slug, row.port, serviceId, []);

    if (token) assertDeploymentActive(id, token);

    await db
      .update(deployments)
      .set({
        status: "running",
        serviceId,
        updatedAt: new Date(),
      })
      .where(eq(deployments.id, id));

    log(id, `Live at http://${deploymentSubdomain(row.slug)}`);
  } catch (err) {
    if (err instanceof DeployCancelledError) return;
    const message = err instanceof Error ? err.message : String(err);
    log(id, `Start failed: ${message}`);
    await db
      .update(deployments)
      .set({
        status: "stopped",
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(deployments.id, id));
  }
}
