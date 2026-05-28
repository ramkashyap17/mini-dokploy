import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const deployments = sqliteTable("deployments", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  gitUrl: text("git_url").notNull(),
  dockerfilePath: text("dockerfile_path").notNull(),
  port: integer("port").notNull(),
  status: text("status", {
    enum: ["pending", "building", "deploying", "running", "failed", "removed"],
  })
    .notNull()
    .default("pending"),
  imageTag: text("image_tag"),
  serviceId: text("service_id"),
  subdomain: text("subdomain").notNull(),
  customLabels: text("custom_labels"),
  errorMessage: text("error_message"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export type Deployment = typeof deployments.$inferSelect;
export type NewDeployment = typeof deployments.$inferInsert;
