import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import zlib from "zlib";
import DockerIgnore from "@balena/dockerignore";
import tar from "tar-fs";

/**
 * Pack the build context as a complete gzip tar on disk.
 * Streaming tar+gzip directly to dockerode can truncate on large contexts and
 * breaks BuildKit's remote context loader (unpigz: corrupted).
 *
 * `archivePath` must not be inside `contextDir` (causes "Premature close").
 */
export async function packBuildContextArchive(
  contextDir: string,
  archivePath: string
): Promise<number> {
  const resolvedArchive = path.resolve(archivePath);
  const resolvedContext = path.resolve(contextDir);
  if (
    resolvedArchive === resolvedContext ||
    resolvedArchive.startsWith(resolvedContext + path.sep)
  ) {
    throw new Error(
      "Build context archive path must be outside the context directory."
    );
  }
  let ignoreFn: ((name: string) => boolean) | undefined;
  const ignorePath = path.join(contextDir, ".dockerignore");

  if (fs.existsSync(ignorePath)) {
    const dockerIgnore = DockerIgnore({ ignorecase: false }).add(
      fs.readFileSync(ignorePath, "utf8")
    );
    const filter = dockerIgnore.createFilter();
    ignoreFn = (name: string) => !filter(name);
  }

  await pipeline(
    tar.pack(contextDir, { ignore: ignoreFn }),
    zlib.createGzip(),
    fs.createWriteStream(archivePath)
  );

  return fs.statSync(archivePath).size;
}
