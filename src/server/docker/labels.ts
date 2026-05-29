import { config } from "../config";
import { sanitizeSlug } from "../slug";
import { sanitizeCustomTraefikLabels } from "./custom-labels";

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

  const extra = sanitizeCustomTraefikLabels(slug, customLabels);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      labels[key] = value;
    }
  }

  return labels;
}

export function labelsToArray(labels: Record<string, string>): string[] {
  return Object.entries(labels).map(([k, v]) => `${k}=${v}`);
}
