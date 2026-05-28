export const config = {
  traefikNetwork: process.env.TRAEFIK_NETWORK ?? "mini-dokploy-net",
  sslipHost: process.env.SSLIP_HOST ?? "127.0.0.1.sslip.io",
  buildDir: process.env.BUILD_DIR ?? "/tmp/mini-dokploy-builds",
  stackName: process.env.STACK_NAME ?? "mini-dokploy",
};

export function deploymentSubdomain(slug: string): string {
  return `${slug}.${config.sslipHost}`;
}

export function deploymentUrl(slug: string): string {
  return `http://${deploymentSubdomain(slug)}`;
}
