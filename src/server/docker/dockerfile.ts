import fs from "fs";

const PLATFORM_VAR_RE =
  /\$(?:BUILDPLATFORM|TARGETPLATFORM|TARGETOS|TARGETARCH|BUILDOS|BUILDARCH)\b/;

/** True when the Dockerfile likely needs BuildKit (syntax front-end, mounts, heredocs, …). */
export function dockerfileUsesBuildKitFeatures(dockerfilePath: string): boolean {
  const content = fs.readFileSync(dockerfilePath, "utf8");
  return dockerfileContentUsesBuildKitFeatures(content);
}

export function dockerfileContentUsesBuildKitFeatures(content: string): boolean {
  if (/^#\s*syntax\s*=\s*docker\/dockerfile/im.test(content)) return true;
  if (PLATFORM_VAR_RE.test(content)) return true;
  if (/\bRUN\s+--mount=/im.test(content)) return true;
  if (/\bRUN\s+--network=/im.test(content)) return true;
  if (/\bCOPY\s+--link\b/im.test(content)) return true;
  if (/\bADD\s+--link\b/im.test(content)) return true;
  if (/<<-?/m.test(content)) return true;
  return false;
}

export function hostLinuxPlatform(): string {
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  return `linux/${arch}`;
}

/**
 * Replace BuildKit automatic platform variables with literals.
 * Legacy /build API builds do not inject $BUILDPLATFORM into FROM --platform=...
 */
export function patchDockerfilePlatformVars(
  dockerfilePath: string,
  platform = hostLinuxPlatform()
): boolean {
  const content = fs.readFileSync(dockerfilePath, "utf8");
  if (!PLATFORM_VAR_RE.test(content)) return false;

  const arch = platform.split("/")[1] ?? "amd64";
  const patched = content
    .replace(/\$BUILDPLATFORM\b/g, platform)
    .replace(/\$TARGETPLATFORM\b/g, platform)
    .replace(/\$TARGETOS\b/g, "linux")
    .replace(/\$TARGETARCH\b/g, arch)
    .replace(/\$BUILDOS\b/g, "linux")
    .replace(/\$BUILDARCH\b/g, arch);

  fs.writeFileSync(dockerfilePath, patched);
  return true;
}

const UNPINNED_PYTHON_ALPINE = /\bpython:alpine\b/gi;

/**
 * Pin `python:alpine` (latest → 3.14+) to 3.12 for older pip deps (e.g. htmlmin uses `cgi`, removed in 3.13).
 */
export function patchDockerfileUnpinnedPythonAlpine(
  dockerfilePath: string,
  pinTag = "3.12-alpine"
): boolean {
  const content = fs.readFileSync(dockerfilePath, "utf8");
  if (!/\bpython:alpine\b/i.test(content)) return false;

  const patched = content.replace(
    UNPINNED_PYTHON_ALPINE,
    `python:${pinTag}`
  );
  fs.writeFileSync(dockerfilePath, patched);
  return true;
}

/** Parse EXPOSE instructions from a Dockerfile (numeric container ports). */
export function parseDockerfileExpose(dockerfilePath: string): number[] {
  const content = fs.readFileSync(dockerfilePath, "utf8");
  const ports = new Set<number>();

  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!/^EXPOSE\s+/i.test(trimmed)) continue;

    const rest = trimmed.replace(/^EXPOSE\s+/i, "");
    const tokens = rest.split(/\s+/);
    for (const token of tokens) {
      const match = /^(\d+)/.exec(token.replace(/^["']|["']$/g, ""));
      if (match) {
        const n = Number(match[1]);
        if (n >= 1 && n <= 65535) ports.add(n);
      }
    }
  }

  return [...ports].sort((a, b) => a - b);
}

/** Parse PORT from ENV / ARG lines (e.g. ENV PORT=3000, ENV PORT 3000, ARG PORT=8080). */
export function parseDockerfileEnvPort(content: string): number | null {
  let portFromArg: string | null = null;
  let portFromEnv: string | null = null;

  for (const raw of content.split("\n")) {
    const line = raw.trim().replace(/\\$/, "").trim();

    const argMatch = line.match(/^ARG\s+PORT\s*=\s*["']?(\d{1,5})["']?\b/i);
    if (argMatch) {
      portFromArg = argMatch[1];
      continue;
    }

    if (!/^ENV\s/i.test(line)) continue;

    const portEq = line.match(/\bPORT\s*=\s*["']?(\d{1,5})["']?\b/i);
    if (portEq) {
      portFromEnv = portEq[1];
      continue;
    }

    if (/\bPORT\s*=\s*\$\{?PORT\}?\b/i.test(line)) {
      portFromEnv = portFromArg;
      continue;
    }

    const portKv = line.match(/^ENV\s+PORT\s+["']?(\d{1,5})["']?\s*$/i);
    if (portKv) {
      portFromEnv = portKv[1];
    }
  }

  const value = portFromEnv ?? portFromArg;
  if (!value) return null;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : null;
}

export type SuggestedPort = {
  port: number | null;
  hint?: string;
};

/** Suggest container port from EXPOSE, ENV PORT, or Dockerfile heuristics; null if unknown. */
export function suggestContainerPort(dockerfilePath: string): SuggestedPort {
  const content = fs.readFileSync(dockerfilePath, "utf8");

  const exposePorts = parseDockerfileExpose(dockerfilePath);
  if (exposePorts.length > 0) {
    return { port: exposePorts[0], hint: "Dockerfile EXPOSE" };
  }

  const envPort = parseDockerfileEnvPort(content);
  if (envPort !== null) {
    return { port: envPort, hint: `ENV PORT=${envPort}` };
  }

  const inferred = inferPortFromDockerfile(content);
  if (inferred !== null) {
    return { port: inferred.port, hint: inferred.hint };
  }

  return { port: null };
}

/** Guess listen port when the Dockerfile has no EXPOSE or ENV PORT. */
export function inferPortFromDockerfile(
  contentOrPath: string
): { port: number; hint: string } | null {
  const content =
    contentOrPath.includes("\n") || !contentOrPath.includes("/")
      ? contentOrPath
      : fs.readFileSync(contentOrPath, "utf8");

  const flagPort = content.match(/--port(?:=|\s+)(\d{1,5})\b/i);
  if (flagPort) {
    return {
      port: Number(flagPort[1]),
      hint: `--port ${flagPort[1]} in Dockerfile`,
    };
  }

  if (/\bng\s+serve\b/i.test(content)) {
    return {
      port: 4200,
      hint: "`ng serve` defaults to port 4200",
    };
  }

  if (/\bnext\s+(dev|start)\b/i.test(content)) {
    return { port: 3000, hint: "Next.js default port 3000" };
  }

  if (/\bflask\s+run\b/i.test(content)) {
    return { port: 5000, hint: "Flask dev server default port 5000" };
  }

  const gunicornBind = content.match(/\bgunicorn\b[^\n]*:(\d{1,5})\b/i);
  if (gunicornBind) {
    return {
      port: Number(gunicornBind[1]),
      hint: "gunicorn bind port in Dockerfile",
    };
  }

  if (/\bvite\b/i.test(content) || /\b5173\b/.test(content)) {
    return { port: 5173, hint: "Vite default port 5173" };
  }

  const httpServer = content.match(/\bhttp\.server\s+(\d{1,5})\b/i);
  if (httpServer) {
    return {
      port: Number(httpServer[1]),
      hint: "python http.server port in CMD",
    };
  }

  const railsPort = content.match(/\brails\s+server\b[^\n]*-p\s+(\d{1,5})\b/i);
  if (railsPort) {
    return {
      port: Number(railsPort[1]),
      hint: "rails server -p in Dockerfile",
    };
  }

  if (/\bnginx\b/i.test(content) && /\bCMD\b/i.test(content)) {
    return { port: 80, hint: "nginx default HTTP port 80" };
  }

  return null;
}

export function formatPortMismatchMessage(
  configuredPort: number,
  listeningPort: number,
  exposePorts: number[]
): string {
  const exposeHint =
    exposePorts.length > 0
      ? ` Dockerfile EXPOSE declares: ${exposePorts.join(", ")}.`
      : "";
  return (
    `Wrong exposed port: the container is listening on ${listeningPort}, but you entered ${configuredPort}.${exposeHint} ` +
    `Create a new deployment (or redeploy) with exposed port ${listeningPort}.`
  );
}
