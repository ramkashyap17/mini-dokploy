import fs from "fs";
import path from "path";
import simpleGit from "simple-git";
import { getDocker } from "./client";
import { config } from "../config";
import { log } from "../logs";
import {
  isBuildContextTransferError,
  isMountRequiresBuildKitError,
  isPlatformParseError,
  runImageBuild,
} from "./buildImage";
import { packBuildContextArchive } from "./context";
import {
  dockerfileUsesBuildKitFeatures,
  hostLinuxPlatform,
  parseDockerfileExpose,
  patchDockerfilePlatformVars,
  patchDockerfileUnpinnedPythonAlpine,
  suggestContainerPort,
} from "./dockerfile";

/** Warn when .dockerignore would drop the Dockerfile from a dockerode src-only context. */
function warnIfDockerignoreExcludesDockerfile(
  deploymentId: string,
  contextDir: string,
  dockerfileRel: string
) {
  const ignorePath = path.join(contextDir, ".dockerignore");
  if (!fs.existsSync(ignorePath)) return;
  const content = fs.readFileSync(ignorePath, "utf8");
  const blocksDockerfile =
    /\*?dockerfile\*?/i.test(content) ||
    content
      .split("\n")
      .some((line) => {
        const t = line.trim();
        if (!t || t.startsWith("#")) return false;
        return (
          t === dockerfileRel ||
          t === `/${dockerfileRel}` ||
          t === `**/${dockerfileRel}`
        );
      });
  if (blocksDockerfile) {
    log(
      deploymentId,
      `.dockerignore excludes the Dockerfile; sending full build context so the build can proceed.`
    );
  }
}

export type CloneBuildResult = {
  imageTag: string;
  exposePorts: number[];
  suggestedPort: number | null;
  suggestedPortHint?: string;
};

export async function cloneAndBuild(
  deploymentId: string,
  gitUrl: string,
  dockerfilePath: string,
  imageTag: string
): Promise<CloneBuildResult> {
  const workDir = path.join(config.buildDir, deploymentId);
  if (fs.existsSync(workDir)) {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  fs.mkdirSync(workDir, { recursive: true });

  log(deploymentId, `Cloning ${gitUrl}...`);
  const git = simpleGit();
  await git.clone(gitUrl, workDir, ["--depth", "1"]);

  const dockerfileFull = path.join(workDir, dockerfilePath);
  if (!fs.existsSync(dockerfileFull)) {
    throw new Error(`Dockerfile not found at ${dockerfilePath}`);
  }

  const platform = hostLinuxPlatform();
  const needsBuildKitFeatures = dockerfileUsesBuildKitFeatures(dockerfileFull);

  if (patchDockerfileUnpinnedPythonAlpine(dockerfileFull)) {
    log(
      deploymentId,
      `Pinned unpinned python:alpine to python:3.12-alpine (Python 3.13+ breaks older pip deps).`
    );
  }

  if (patchDockerfilePlatformVars(dockerfileFull, platform)) {
    log(
      deploymentId,
      `Substituted BuildKit platform variables with ${platform} for this build.`
    );
  }

  const exposePorts = parseDockerfileExpose(dockerfileFull);
  const portSuggestion = suggestContainerPort(dockerfileFull);
  if (exposePorts.length > 0) {
    log(
      deploymentId,
      `Dockerfile EXPOSE: ${exposePorts.join(", ")}`
    );
  } else if (portSuggestion.port !== null && portSuggestion.hint) {
    log(
      deploymentId,
      `No EXPOSE; inferred port ${portSuggestion.port} (${portSuggestion.hint})`
    );
  } else if (exposePorts.length === 0) {
    log(
      deploymentId,
      `No EXPOSE and could not infer container port — using the port you configured.`
    );
  }

  const contextDir = path.dirname(dockerfileFull);
  const dockerfileName = path.basename(dockerfileFull);
  const dockerfileRel = path
    .relative(contextDir, dockerfileFull)
    .split(path.sep)
    .join("/");

  warnIfDockerignoreExcludesDockerfile(deploymentId, contextDir, dockerfileRel);

  log(deploymentId, `Building image ${imageTag}...`);
  const docker = getDocker();

  log(deploymentId, `Build platform: ${platform}`);

  if (config.useBuildKit) {
    log(
      deploymentId,
      needsBuildKitFeatures
        ? "BuildKit Dockerfile — using daemon BuildKit (standard /build API)."
        : "Using Docker daemon BuildKit (standard /build API)."
    );
  } else {
    log(deploymentId, "Legacy builder (DOCKER_BUILDKIT=0).");
    if (needsBuildKitFeatures) {
      log(
        deploymentId,
        "Warning: this Dockerfile uses BuildKit-only features; the build may fail."
      );
    }
  }

  const buildOpts = {
    t: imageTag,
    dockerfile: dockerfileRel || dockerfileName,
    platform,
  };

  const archivePath = path.join(
    config.buildDir,
    `${deploymentId}.context.tar.gz`
  );

  try {
    log(deploymentId, "Packing build context (respecting .dockerignore)…");
    const archiveBytes = await packBuildContextArchive(contextDir, archivePath);
    log(
      deploymentId,
      `Build context archive: ${(archiveBytes / (1024 * 1024)).toFixed(1)} MB`
    );

    const buildOnce = async () => {
      await runImageBuild(docker, deploymentId, archivePath, buildOpts);
    };

    const repackAndBuild = async () => {
      log(deploymentId, "Repacking build context after Dockerfile changes…");
      await packBuildContextArchive(contextDir, archivePath);
      await buildOnce();
    };

    try {
      await buildOnce();
    } catch (err) {
      if (isBuildContextTransferError(err)) {
        throw new Error(
          `Failed to upload build context to Docker: ${err instanceof Error ? err.message : err}. ` +
            `For large repositories, add a .dockerignore (e.g. node_modules, .git).`
        );
      }

      if (isPlatformParseError(err)) {
        if (patchDockerfilePlatformVars(dockerfileFull, platform)) {
          log(
            deploymentId,
            "Retrying after platform substitution (repacking context)…"
          );
          await repackAndBuild();
        } else {
          throw err;
        }
      } else if (isMountRequiresBuildKitError(err)) {
        throw new Error(
          "This Dockerfile requires BuildKit (RUN --mount=, # syntax=docker/dockerfile, etc.). The Engine /build API uses the legacy builder; use a simpler Dockerfile or a future buildx-based builder."
        );
      } else {
        throw err;
      }
    }
  } finally {
    if (fs.existsSync(archivePath)) {
      fs.unlinkSync(archivePath);
    }
  }

  try {
    await docker.getImage(imageTag).inspect();
  } catch {
    throw new Error(
      `Docker image was not created (${imageTag}). The Dockerfile may require files or build steps not present in a plain git clone (e.g. pre-built binaries in dist/). Try a repo with a self-contained Dockerfile.`
    );
  }

  log(deploymentId, `Build complete: ${imageTag}`);
  return {
    imageTag,
    exposePorts,
    suggestedPort: portSuggestion.port,
    suggestedPortHint: portSuggestion.hint,
  };
}
