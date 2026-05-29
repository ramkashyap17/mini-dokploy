import fs from "fs";
import path from "path";
import simpleGit from "simple-git";
import {
  parseDockerfileExpose,
  suggestContainerPort,
} from "../docker/dockerfile";
import { config } from "../config";

const CACHE_TTL_MS = 5 * 60 * 1000;
const cloneCache = new Map<
  string,
  { workDir: string; expires: number }
>();

export type ValidateGitOk = {
  valid: true;
  normalizedUrl: string;
  availableDockerfiles: string[];
  /** Best default when the repo has one or more Dockerfiles. */
  defaultDockerfile: string | null;
};

export type ValidateGitFail = { valid: false; error: string };
export type ValidateGitResult = ValidateGitOk | ValidateGitFail;

export type DockerfileInspectOk = {
  valid: true;
  exposePorts: number[];
  /** Set when EXPOSE or heuristics found a port; otherwise user must enter one. */
  suggestedPort: number | null;
  hasExpose: boolean;
  portHint?: string;
};

export type DockerfileInspectFail = { valid: false; error: string };
export type DockerfileInspectResult = DockerfileInspectOk | DockerfileInspectFail;

/** Browser / GitHub UI links → clone URL (repo root only). */
export function normalizeGitUrl(input: string): string | null {
  let u = input.trim();
  if (!u) return null;

  const ghRepo = u.match(
    /^(https?:\/\/github\.com\/[\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/.+)?\/?$/i
  );
  if (ghRepo) {
    u = ghRepo[1].replace(/\/$/, "");
  }

  if (/^git@[^:]+:[\w.-]+\/[\w.-]+?(\.git)?$/i.test(u)) {
    return u.endsWith(".git") ? u : `${u}.git`;
  }

  if (/^https?:\/\//i.test(u)) {
    u = u.replace(/\/$/, "");
    return u.endsWith(".git") ? u : `${u}.git`;
  }

  return null;
}

function findDockerfiles(
  dir: string,
  prefix = "",
  depth = 0,
  maxDepth = 5
): string[] {
  if (depth > maxDepth) return [];
  const found: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const ent of entries) {
    if (ent.name === "node_modules" || ent.name === ".git") continue;
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isFile() && /^dockerfile$/i.test(ent.name)) {
      found.push(rel);
    } else if (ent.isDirectory()) {
      found.push(...findDockerfiles(full, rel, depth + 1, maxDepth));
    }
  }
  return found;
}

/** Prefer repo-root Dockerfile, else first path at repo root, else first sorted path. */
export function pickDefaultDockerfile(
  paths: string[],
  current?: string
): string | null {
  if (paths.length === 0) return null;
  if (current && paths.includes(current)) return current;
  if (paths.includes("Dockerfile")) return "Dockerfile";
  const atRoot = paths.find((p) => !p.includes("/"));
  if (atRoot) return atRoot;
  return paths[0];
}

async function cloneToCache(normalizedUrl: string): Promise<string> {
  const now = Date.now();
  const hit = cloneCache.get(normalizedUrl);
  if (hit && hit.expires > now && fs.existsSync(hit.workDir)) {
    return hit.workDir;
  }

  if (hit?.workDir && fs.existsSync(hit.workDir)) {
    fs.rmSync(hit.workDir, { recursive: true, force: true });
  }

  const workDir = path.join(
    config.buildDir,
    `inspect-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );

  const git = simpleGit();
  await git.clone(normalizedUrl, workDir, ["--depth", "1"]);

  cloneCache.set(normalizedUrl, { workDir, expires: now + CACHE_TTL_MS });
  return workDir;
}

/** Validate repo URL and cache a shallow clone for Dockerfile inspection. */
export async function validateGitRepo(rawUrl: string): Promise<ValidateGitResult> {
  const normalizedUrl = normalizeGitUrl(rawUrl);
  if (
    !normalizedUrl ||
    (!/^https?:\/\//i.test(normalizedUrl) && !/^git@/i.test(normalizedUrl))
  ) {
    return {
      valid: false,
      error:
        "Enter a valid Git clone URL (e.g. https://github.com/user/repo.git), not a /tree/ or /blob/ page link.",
    };
  }

  try {
    const workDir = await cloneToCache(normalizedUrl);
    const availableDockerfiles = findDockerfiles(workDir).sort();
    return {
      valid: true,
      normalizedUrl,
      availableDockerfiles,
      defaultDockerfile: pickDefaultDockerfile(availableDockerfiles),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/not found|404|could not read/i.test(msg)) {
      return { valid: false, error: "Repository not found or is private." };
    }
    return { valid: false, error: `Cannot clone repository: ${msg}` };
  }
}

/** Inspect a user-provided Dockerfile path (does not change the path). */
export async function inspectDockerfilePath(
  rawUrl: string,
  dockerfilePath: string
): Promise<DockerfileInspectResult> {
  const normalizedUrl = normalizeGitUrl(rawUrl);
  if (!normalizedUrl) {
    return { valid: false, error: "Invalid Git repository URL." };
  }

  const relPath = dockerfilePath.trim();
  if (!relPath) {
    return { valid: false, error: "Dockerfile path is required." };
  }

  try {
    const workDir = await cloneToCache(normalizedUrl);
    const fullPath = path.join(workDir, relPath);
    if (!fs.existsSync(fullPath)) {
      return {
        valid: false,
        error: `No file at "${relPath}" in this repository.`,
      };
    }
    if (!fs.statSync(fullPath).isFile()) {
      return {
        valid: false,
        error: `"${relPath}" is not a file.`,
      };
    }

    const exposePorts = parseDockerfileExpose(fullPath);
    const hasExpose = exposePorts.length > 0;
    const suggestion = suggestContainerPort(fullPath);

    return {
      valid: true,
      exposePorts,
      suggestedPort: suggestion.port,
      hasExpose,
      portHint: suggestion.port !== null ? suggestion.hint : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { valid: false, error: `Cannot inspect Dockerfile: ${msg}` };
  }
}
