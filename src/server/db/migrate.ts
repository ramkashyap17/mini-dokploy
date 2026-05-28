import fs from "fs";
import path from "path";
import Database from "better-sqlite3";

const dbPath =
  process.env.DATABASE_PATH ??
  process.env.DATABASE_URL?.replace(/^file:/, "") ??
  "./data/mini-dokploy.db";
const dir = path.dirname(dbPath);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const sqlite = new Database(dbPath);

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS deployments (
    id TEXT PRIMARY KEY NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    git_url TEXT NOT NULL,
    dockerfile_path TEXT NOT NULL,
    port INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    image_tag TEXT,
    service_id TEXT,
    subdomain TEXT NOT NULL,
    custom_labels TEXT,
    error_message TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

console.log(`Migrated database at ${dbPath}`);
