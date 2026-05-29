import fs from "fs";
import path from "path";

export function resolveDatabasePath(): string {
  return (
    process.env.DATABASE_PATH ??
    process.env.DATABASE_URL?.replace(/^file:/, "") ??
    "./data/mini-dokploy.db"
  );
}

export function ensureDatabaseDir(dbPath: string): void {
  const dir = path.dirname(path.resolve(dbPath));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
