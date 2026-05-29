import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";

export const deployments = sqliteTable(
  "deployments",
  {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  slug: text("slug").notNull(),
  gitUrl: text("git_url").notNull(),
  dockerfilePath: text("dockerfile_path").notNull(),
  port: integer("port").notNull(),
  status: text("status", {
    enum: [
      "pending",
      "building",
      "deploying",
      "running",
      "stopped",
      "failed",
      "removed",
    ],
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
  },
  (table) => ({
    userSlugIdx: uniqueIndex("deployments_user_slug_idx").on(
      table.userId,
      table.slug
    ),
  })
);

export type Deployment = typeof deployments.$inferSelect;
export type NewDeployment = typeof deployments.$inferInsert;
