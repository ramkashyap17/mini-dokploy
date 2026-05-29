import type Docker from "dockerode";
import { log } from "../logs";

type DockerBuildEvent = {
  stream?: string;
  status?: string;
  progress?: string;
  error?: string;
  errorDetail?: { message?: string };
};

/** dockerode 4.x exposes followProgress for BuildKit log decoding (not in @types yet). */
type DockerWithFollowProgress = Docker & {
  followProgress(
    stream: NodeJS.ReadableStream,
    onFinished: (err: Error | null, output: DockerBuildEvent[]) => void,
    onProgress?: (event: DockerBuildEvent) => void
  ): void;
};

export type ImageBuildOptions = {
  t: string;
  dockerfile: string;
  platform: string;
};

/** Legacy builder rejected `RUN --mount=`, etc. */
export function isMountRequiresBuildKitError(err: unknown): boolean {
  const msg = errorMessage(err);
  return /--mount|unknown flag|only supported with BuildKit|requires BuildKit|syntax directive/i.test(
    msg
  );
}

/** $BUILDPLATFORM not substituted (e.g. stale context tar). */
export function isPlatformParseError(err: unknown): boolean {
  const msg = errorMessage(err);
  return /failed to parse platform|invalid OS component/i.test(msg);
}

export function isBuildContextTransferError(err: unknown): boolean {
  const msg = errorMessage(err);
  return /unpigz|corrupted|invalid deflate|failed to read dockerfile|transferring context|context canceled/i.test(
    msg
  );
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : typeof err === "string" ? err : "";
}

export async function followImageBuild(
  docker: Docker,
  deploymentId: string,
  stream: NodeJS.ReadableStream
): Promise<void> {
  let buildError: string | null = null;

  const dockerWithProgress = docker as DockerWithFollowProgress;

  await new Promise<void>((resolve, reject) => {
    dockerWithProgress.followProgress(
      stream,
      (err, output) => {
        if (err) {
          reject(err);
          return;
        }
        const fromOutput = output?.find(
          (chunk: { error?: string }) => typeof chunk?.error === "string"
        ) as { error?: string } | undefined;
        if (fromOutput?.error) {
          reject(new Error(fromOutput.error));
          return;
        }
        if (buildError) {
          reject(new Error(buildError));
          return;
        }
        resolve();
      },
      (event) => {
        if (event.error) {
          buildError = String(event.error);
          log(deploymentId, `Build error: ${event.error}`);
        }
        if (event.errorDetail?.message) {
          buildError = String(event.errorDetail.message);
          log(deploymentId, `Build error: ${event.errorDetail.message}`);
        }
        if (event.stream) log(deploymentId, event.stream.trim());
        if (event.status && event.progress) {
          log(deploymentId, `${event.status} ${event.progress}`);
        } else if (event.status) {
          log(deploymentId, event.status);
        }
      }
    );
  });
}

export async function runImageBuild(
  docker: Docker,
  deploymentId: string,
  context: string | NodeJS.ReadableStream,
  opts: ImageBuildOptions
): Promise<void> {
  const stream = await docker.buildImage(context, opts);
  await followImageBuild(docker, deploymentId, stream);
}
