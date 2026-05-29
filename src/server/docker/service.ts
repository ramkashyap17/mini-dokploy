import net from "net";
import { getDocker } from "./client";
import { config } from "../config";
import { formatPortMismatchMessage } from "./dockerfile";
import { buildTraefikLabels } from "./labels";
import { ensureOverlayNetwork, ensureSwarm } from "./swarm";
import { log } from "../logs";
import { sanitizeSlug } from "../slug";

const COMMON_PROBE_PORTS = [80, 443, 3000, 4200, 5000, 5173, 8000, 8080];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tcpConnect(host: string, port: number, timeoutMs = 4000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: timeoutMs }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function resolveNetworkId(name: string): Promise<string> {
  const docker = getDocker();
  const networks = await docker.listNetworks();
  const net = networks.find(
    (n) => n.Name === name || n.Name === `${config.stackName}_${name}`
  );
  if (!net?.Id) {
    throw new Error(
      `Overlay network "${name}" not found. Run ./scripts/up.sh first.`
    );
  }
  return net.Id;
}

function serviceNameForSlug(slug: string) {
  return `md-user-${sanitizeSlug(slug)}`;
}

async function getRunningTaskContainerIp(
  serviceId: string
): Promise<string | null> {
  const docker = getDocker();
  const tasks = await docker.listTasks({
    filters: { service: [serviceId] },
  });
  const running = tasks.find((t) => t.Status?.State === "running");
  const containerId = running?.Status?.ContainerStatus?.ContainerID;
  if (!containerId) return null;

  const inspect = await docker.getContainer(containerId).inspect();
  const networks = inspect.NetworkSettings?.Networks ?? {};
  for (const [name, cfg] of Object.entries(networks)) {
    if (
      name.includes("mini-dokploy") ||
      name.includes(config.traefikNetwork)
    ) {
      const ip = cfg.IPAddress;
      if (ip) return ip;
    }
  }
  const first = Object.values(networks)[0]?.IPAddress;
  return first ?? null;
}

/** Wait until a prior service with this slug is fully gone (delete / redeploy). */
export async function waitForServiceGone(
  deploymentId: string,
  slug: string,
  timeoutMs = 60_000
): Promise<void> {
  const serviceName = serviceNameForSlug(slug);
  const docker = getDocker();
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const services = await docker.listServices({
      filters: { name: [serviceName] },
    });
    const exists = services.some((s) => s.Spec?.Name === serviceName);
    if (!exists) return;
    await sleep(1500);
  }

  log(
    deploymentId,
    `Warning: service ${serviceName} still listed after remove; continuing anyway`
  );
}

export async function createUserService(
  deploymentId: string,
  slug: string,
  imageTag: string,
  port: number,
  customLabels?: Record<string, string>
): Promise<string> {
  await ensureSwarm();
  await ensureOverlayNetwork(config.traefikNetwork);

  const serviceName = serviceNameForSlug(slug);
  const labels = buildTraefikLabels(slug, port, customLabels);
  const networkId = await resolveNetworkId(config.traefikNetwork);

  log(deploymentId, `Creating Docker service ${serviceName}...`);

  const docker = getDocker();
  const service = await docker.createService({
    Name: serviceName,
    Labels: labels,
    TaskTemplate: {
      ContainerSpec: {
        Image: imageTag,
      },
      Networks: [{ Target: networkId }],
      RestartPolicy: { Condition: "any" },
    },
    Mode: { Replicated: { Replicas: 1 } },
  });

  const info = await service.inspect();
  const id = info.ID ?? serviceName;
  log(deploymentId, `Service created: ${id}`);
  return id;
}

export async function findServiceIdForSlug(
  slug: string,
  serviceId?: string | null
): Promise<string | null> {
  const docker = getDocker();
  if (serviceId) {
    try {
      await docker.getService(serviceId).inspect();
      return serviceId;
    } catch {
      /* fall through */
    }
  }
  const serviceName = serviceNameForSlug(slug);
  const services = await docker.listServices({
    filters: { name: [serviceName] },
  });
  const match = services.find((s) => s.Spec?.Name === serviceName);
  return match?.ID ?? null;
}

export async function scaleUserService(
  deploymentId: string,
  slug: string,
  serviceId: string,
  replicas: number
): Promise<string> {
  const docker = getDocker();
  const resolvedId = await findServiceIdForSlug(slug, serviceId);
  if (!resolvedId) {
    throw new Error(`Swarm service for ${slug} not found`);
  }

  const svc = docker.getService(resolvedId);
  const info = await svc.inspect();
  const version = info.Version?.Index;
  const spec = info.Spec;
  if (!spec || version === undefined) {
    throw new Error("Cannot read service spec");
  }

  await svc.update({
    version,
    ...spec,
    Mode: { Replicated: { Replicas: replicas } },
  } as object & { version: number });

  log(
    deploymentId,
    replicas === 0
      ? "Service stopped (0 replicas)"
      : `Service started (${replicas} replica)`
  );
  return resolvedId;
}

async function findOpenPort(
  ip: string,
  ports: number[]
): Promise<number | null> {
  for (const p of ports) {
    if (await tcpConnect(ip, p)) return p;
  }
  return null;
}

export async function waitForServiceReady(
  deploymentId: string,
  slug: string,
  port: number,
  serviceId: string,
  exposePorts: number[] = [],
  timeoutMs = 180_000
): Promise<void> {
  const serviceName = serviceNameForSlug(slug);
  const docker = getDocker();
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;

  log(deploymentId, "Waiting for container to start and pass health check...");

  while (Date.now() < deadline) {
    attempt += 1;

    const tasks = await docker.listTasks({
      filters: { service: [serviceId] },
    });

    const failed = tasks.find(
      (t) =>
        t.Status?.State === "failed" || t.Status?.State === "rejected"
    );
    if (failed) {
      const err =
        failed.Status?.Err ?? `Task entered state ${failed.Status?.State}`;
      throw new Error(String(err));
    }

    const pending = tasks.filter(
      (t) =>
        t.Status?.State === "pending" || t.Status?.State === "assigned"
    );
    const running = tasks.filter((t) => t.Status?.State === "running");

    if (running.length === 0) {
      if (attempt % 5 === 1) {
        const states = tasks.map((t) => t.Status?.State ?? "?").join(", ");
        log(
          deploymentId,
          `Container not running yet (tasks: ${states || "none"}), retrying...`
        );
      }
      await sleep(2000);
      continue;
    }

    const ip = await getRunningTaskContainerIp(serviceId);
    if (!ip) {
      await sleep(2000);
      continue;
    }

    const tcpOk = await tcpConnect(ip, port);
    if (tcpOk) {
      log(
        deploymentId,
        `App is listening on ${ip}:${port} (task running, ${pending.length} pending)`
      );
      await sleep(2000);
      log(deploymentId, "Traefik route should be ready");
      return;
    }

    if (attempt >= 4) {
      const probeList = [
        ...new Set([
          ...exposePorts.filter((p) => p !== port),
          ...COMMON_PROBE_PORTS.filter((p) => p !== port),
        ]),
      ];
      const detected = await findOpenPort(ip, probeList);
      if (detected !== null) {
        log(
          deploymentId,
          `Detected app listening on port ${detected}, not ${port}.`
        );
        throw new Error(
          formatPortMismatchMessage(port, detected, exposePorts)
        );
      }
    }

    if (attempt % 5 === 1) {
      const exposeHint =
        exposePorts.length > 0
          ? ` (Dockerfile EXPOSE: ${exposePorts.join(", ")})`
          : "";
      log(
        deploymentId,
        `Port ${port} not open on ${ip} yet (${serviceName})${exposeHint}, retrying...`
      );
    }

    await sleep(2000);
  }

  const exposeHint =
    exposePorts.length > 0
      ? ` Dockerfile EXPOSE: ${exposePorts.join(", ")}.`
      : "";
  throw new Error(
    `Timed out: nothing listening on port ${port} for ${serviceName}.${exposeHint} ` +
      `Set the exposed port to match the app (e.g. whoami uses 80).`
  );
}

export async function removeUserService(
  deploymentId: string,
  slug: string
): Promise<void> {
  const serviceName = serviceNameForSlug(slug);
  const docker = getDocker();

  try {
    const services = await docker.listServices();
    for (const s of services) {
      if (s.Spec?.Name !== serviceName || !s.ID) continue;
      const svc = docker.getService(s.ID);
      await svc.remove();
      log(deploymentId, `Removed service ${serviceName}`);
    }
  } catch (err) {
    log(
      deploymentId,
      `Service remove warning: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export async function updateUserService(
  deploymentId: string,
  slug: string,
  imageTag: string,
  port: number,
  customLabels?: Record<string, string>
): Promise<string> {
  await removeUserService(deploymentId, slug);
  await waitForServiceGone(deploymentId, slug);
  return createUserService(deploymentId, slug, imageTag, port, customLabels);
}
