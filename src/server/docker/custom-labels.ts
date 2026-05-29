import { sanitizeSlug } from "../slug";

const TRAEFIK_PREFIX = "traefik.";

/**
 * Allow only Traefik-related custom labels. Block overrides of routing
 * labels Mini-Dokploy generates for this deployment.
 */
export function sanitizeCustomTraefikLabels(
  slug: string,
  custom?: Record<string, string>
): Record<string, string> | undefined {
  if (!custom || Object.keys(custom).length === 0) return undefined;

  const safe = sanitizeSlug(slug);
  const routerName = `md-${safe}`;
  const blockedKeyPrefixes = [
    `traefik.http.routers.${routerName}.`,
    `traefik.http.services.${routerName}.`,
  ];
  const reserved = new Set(["traefik.enable"]);

  const out: Record<string, string> = {};

  for (const [key, value] of Object.entries(custom)) {
    const trimmedKey = key.trim();
    const trimmedValue = value.trim();

    if (!trimmedKey.startsWith(TRAEFIK_PREFIX)) {
      throw new Error(
        `Custom label "${trimmedKey}" is not allowed. Only keys starting with "traefik." are permitted.`
      );
    }
    if (reserved.has(trimmedKey)) {
      throw new Error(`Cannot override reserved label "${trimmedKey}".`);
    }
    for (const prefix of blockedKeyPrefixes) {
      if (trimmedKey.startsWith(prefix)) {
        throw new Error(
          `Cannot override routing label "${trimmedKey}" for this deployment.`
        );
      }
    }
    if (!trimmedValue) {
      throw new Error(`Custom label "${trimmedKey}" must have a non-empty value.`);
    }
    if (trimmedValue.length > 4096) {
      throw new Error(`Custom label "${trimmedKey}" value is too long.`);
    }
    out[trimmedKey] = trimmedValue;
  }

  return Object.keys(out).length ? out : undefined;
}
