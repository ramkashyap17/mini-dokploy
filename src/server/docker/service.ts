import { getDocker } from "./client";
import { config } from "../config";
import { buildTraefikLabels } from "./labels";
import { ensureOverlayNetwork, ensureSwarm } from "./swarm";
import { log } from "../logs";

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

export async function createUserService(
  deploymentId: string,
  slug: string,
  imageTag: string,
  port: number,
  customLabels?: Record<string, string>
): Promise<string> {
  await ensureSwarm();
  await ensureOverlayNetwork(config.traefikNetwork);

  const serviceName = `md-user-${slug}`;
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

export async function removeUserService(
  deploymentId: string,
  slug: string
): Promise<void> {
  const serviceName = `md-user-${slug}`;
  const docker = getDocker();

  try {
    const services = await docker.listServices({
      filters: { name: [serviceName] },
    });
    for (const s of services) {
      if (s.Spec?.Name === serviceName && s.ID) {
        const svc = docker.getService(s.ID);
        await svc.remove();
        log(deploymentId, `Removed service ${serviceName}`);
      }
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
  return createUserService(deploymentId, slug, imageTag, port, customLabels);
}
