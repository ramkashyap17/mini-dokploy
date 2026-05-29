import { betterAuth } from "better-auth";
import Database from "better-sqlite3";
import { getMigrations } from "better-auth/db/migration";
import { ensureDatabaseDir, resolveDatabasePath } from "./db/paths";

const dbPath = resolveDatabasePath();
ensureDatabaseDir(dbPath);

const baseURL =
  process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

const secret =
  process.env.BETTER_AUTH_SECRET ??
  (process.env.NODE_ENV === "production"
    ? undefined
    : "dev-only-change-me-use-openssl-rand-base64-32");

export const auth = betterAuth({
  baseURL,
  secret,
  database: new Database(dbPath),
  emailAndPassword: {
    enabled: true,
  },
  trustedOrigins: [
    baseURL,
    "http://dokploy.127.0.0.1.sslip.io",
    "http://localhost:3000",
  ],
});

export async function runAuthMigrations() {
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
}
