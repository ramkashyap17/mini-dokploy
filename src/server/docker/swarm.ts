import { getDocker } from "./client";

export async function ensureSwarm(): Promise<void> {
  const docker = getDocker();
  try {
    await docker.swarmInspect();
  } catch {
    await docker.swarmInit({
      ListenAddr: "0.0.0.0:2377",
      AdvertiseAddr: "127.0.0.1:2377",
    });
  }
}

export async function ensureOverlayNetwork(name: string): Promise<void> {
  const docker = getDocker();
  const networks = await docker.listNetworks({ filters: { name: [name] } });
  if (networks.some((n) => n.Name === name)) return;

  await docker.createNetwork({
    Name: name,
    Driver: "overlay",
    Attachable: true,
  });
}
