import { customAlphabet } from "nanoid";

/** a-z0-9 only — valid for Docker image names, Swarm services, and DNS host labels. */
const deploymentId = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 12);

export function newDeploymentSlug(): string {
  return `app-${deploymentId()}`;
}

/** Normalize legacy slugs that may contain `_` from older nanoid defaults. */
export function sanitizeSlug(slug: string): string {
  const safe = slug
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
  return safe.length > 0 ? safe : "app-unknown";
}

export function dockerImageRef(slug: string, tag: number = Date.now()): string {
  return `mini-dokploy/${sanitizeSlug(slug)}:${tag}`;
}
