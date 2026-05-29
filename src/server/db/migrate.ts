import Database from "better-sqlite3";
import { runAuthMigrations } from "../auth";
import { ensureDatabaseDir, resolveDatabasePath } from "./paths";

export async function migrate() {
  const dbPath = resolveDatabasePath();
  ensureDatabaseDir(dbPath);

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

  const deploymentCols = sqlite
    .prepare("PRAGMA table_info(deployments)")
    .all() as { name: string }[];

  if (!deploymentCols.some((c) => c.name === "user_id")) {
    sqlite.exec(`ALTER TABLE deployments ADD COLUMN user_id TEXT`);
    console.log("Added deployments.user_id column");
  }

  const indexes = sqlite
    .prepare("PRAGMA index_list(deployments)")
    .all() as { name: string }[];

  if (!indexes.some((i) => i.name === "deployments_user_slug_idx")) {
    sqlite.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS deployments_user_slug_idx
      ON deployments(user_id, slug);
    `);
    console.log("Created deployments_user_slug_idx");
  }

  sqlite.close();

  await runAuthMigrations();
  console.log(`Migrated database at ${dbPath}`);
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
