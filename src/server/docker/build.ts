import fs from "fs";
import path from "path";
import simpleGit from "simple-git";
import { getDocker } from "./client";
import { config } from "../config";
import { log } from "../logs";

export async function cloneAndBuild(
  deploymentId: string,
  gitUrl: string,
  dockerfilePath: string,
  imageTag: string
): Promise<string> {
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

  const contextDir = path.dirname(dockerfileFull);
  const dockerfileName = path.basename(dockerfileFull);

  log(deploymentId, `Building image ${imageTag}...`);
  const docker = getDocker();

  const stream = await docker.buildImage(
    {
      context: contextDir,
      src: fs.readdirSync(contextDir),
    },
    {
      t: imageTag,
      dockerfile: dockerfileName,
    }
  );

  await new Promise<void>((resolve, reject) => {
    docker.modem.followProgress(
      stream,
      (err, output) => {
        if (err) reject(err);
        else resolve();
      },
      (event) => {
        if (event.stream) log(deploymentId, event.stream.trim());
        if (event.status && event.progress) {
          log(deploymentId, `${event.status} ${event.progress}`);
        } else if (event.status) {
          log(deploymentId, event.status);
        }
      }
    );
  });

  log(deploymentId, `Build complete: ${imageTag}`);
  return imageTag;
}
