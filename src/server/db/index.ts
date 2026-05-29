import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { ensureDatabaseDir, resolveDatabasePath } from "./paths";

const dbPath = resolveDatabasePath();
ensureDatabaseDir(dbPath);

const sqlite = new Database(dbPath);
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite, { schema });
