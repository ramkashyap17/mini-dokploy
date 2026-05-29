import { eq } from "drizzle-orm";
import { db } from "./db";
import { deployments } from "./db/schema";
import { log } from "./logs";

export class DeployCancelledError extends Error {
  constructor() {
    super("Deploy cancelled");
    this.name = "DeployCancelledError";
  }
}

export class DeployTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Deploy timed out after ${Math.round(timeoutMs / 60_000)} minutes`);
    this.name = "DeployTimeoutError";
  }
}

type QueuedJob = {
  deploymentId: string;
  userId: string;
  kind: "deploy" | "start";
  redeploy: boolean;
  token: symbol;
};

const maxGlobal = () =>
  Math.max(1, Number(process.env.DEPLOY_MAX_CONCURRENT ?? 2));
const maxPerUser = () =>
  Math.max(1, Number(process.env.DEPLOY_MAX_CONCURRENT_PER_USER ?? 1));
const deployTimeoutMs = () =>
  Math.max(60_000, Number(process.env.DEPLOY_TIMEOUT_MS ?? 45 * 60 * 1000));

const activeTokens = new Map<string, symbol>();

/** Returns false if this deploy token was superseded (timeout, redeploy, or newer job). */
export function isDeploymentActive(deploymentId: string, token: symbol): boolean {
  return activeTokens.get(deploymentId) === token;
}

export function assertDeploymentActive(
  deploymentId: string,
  token: symbol
): void {
  if (!isDeploymentActive(deploymentId, token)) {
    throw new DeployCancelledError();
  }
}

async function failDeployment(deploymentId: string, message: string) {
  log(deploymentId, `Failed: ${message}`);
  await db
    .update(deployments)
    .set({ status: "failed", errorMessage: message, updatedAt: new Date() })
    .where(eq(deployments.id, deploymentId));
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  onTimeout: () => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout();
      reject(new DeployTimeoutError(ms));
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

class DeployQueue {
  private queue: QueuedJob[] = [];
  private queuedIds = new Set<string>();
  private runningIds = new Set<string>();
  private runningByUser = new Map<string, number>();
  private draining = false;

  private beginJob(deploymentId: string): symbol {
    const token = Symbol("deploy");
    activeTokens.set(deploymentId, token);
    return token;
  }

  private enqueue(job: QueuedJob) {
    if (this.queuedIds.has(job.deploymentId) || this.runningIds.has(job.deploymentId)) {
      return;
    }
    this.queue.push(job);
    this.queuedIds.add(job.deploymentId);
    if (this.runningIds.size >= maxGlobal() || this.queue.length > 1) {
      log(
        job.deploymentId,
        `Queued (${this.queue.length} waiting, max ${maxGlobal()} concurrent builds)`
      );
    }
    void this.drain();
  }

  scheduleDeploy(deploymentId: string, userId: string, redeploy = false) {
    const token = this.beginJob(deploymentId);
    this.enqueue({
      deploymentId,
      userId,
      kind: "deploy",
      redeploy,
      token,
    });
  }

  scheduleStart(deploymentId: string, userId: string) {
    const token = this.beginJob(deploymentId);
    this.enqueue({
      deploymentId,
      userId,
      kind: "start",
      redeploy: false,
      token,
    });
  }

  private async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        if (this.runningIds.size >= maxGlobal()) break;

        const idx = this.queue.findIndex(
          (j) => (this.runningByUser.get(j.userId) ?? 0) < maxPerUser()
        );
        if (idx === -1) break;

        const job = this.queue.splice(idx, 1)[0]!;
        this.queuedIds.delete(job.deploymentId);
        this.runningIds.add(job.deploymentId);
        this.runningByUser.set(
          job.userId,
          (this.runningByUser.get(job.userId) ?? 0) + 1
        );

        void this.runJob(job).finally(() => {
          this.runningIds.delete(job.deploymentId);
          const n = (this.runningByUser.get(job.userId) ?? 1) - 1;
          if (n <= 0) this.runningByUser.delete(job.userId);
          else this.runningByUser.set(job.userId, n);
          void this.drain();
        });
      }
    } finally {
      this.draining = false;
    }
  }

  private async runJob(job: QueuedJob) {
    const { deploymentId, token, kind, redeploy } = job;
    const timeoutMs = deployTimeoutMs();
    const { runDeploy, runStart } = await import("./deploy");

    const work =
      kind === "deploy"
        ? runDeploy(deploymentId, redeploy, token)
        : runStart(deploymentId, token);

    try {
      await withTimeout(work, timeoutMs, () => {
        activeTokens.delete(deploymentId);
      });
    } catch (err) {
      if (err instanceof DeployCancelledError) return;
      if (err instanceof DeployTimeoutError) {
        if (!isDeploymentActive(deploymentId, token)) return;
        activeTokens.delete(deploymentId);
        await failDeployment(deploymentId, err.message);
        return;
      }
      throw err;
    }
  }
}

export const deployQueue = new DeployQueue();
