import { config } from "../config";
import { sanitizeSlug } from "../slug";

export function buildTraefikLabels(
  slug: string,
  port: number,
  customLabels?: Record<string, string>
): Record<string, string> {
  const safe = sanitizeSlug(slug);
  const host = `${safe}.${config.sslipHost}`;
  const routerName = `md-${safe}`;

  const labels: Record<string, string> = {
    "traefik.enable": "true",
    [`traefik.http.routers.${routerName}.rule`]: `Host(\`${host}\`)`,
    [`traefik.http.routers.${routerName}.entrypoints`]: "web",
    [`traefik.http.services.${routerName}.loadbalancer.server.port`]: String(port),
  };

  if (customLabels) {
    for (const [key, value] of Object.entries(customLabels)) {
      labels[key] = value;
    }
  }

  return labels;
}

export function labelsToArray(labels: Record<string, string>): string[] {
  return Object.entries(labels).map(([k, v]) => `${k}=${v}`);
}
