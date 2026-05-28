import { z } from "zod";
import { desc, eq, ne } from "drizzle-orm";
import { db } from "../../db";
import { deployments } from "../../db/schema";
import { deploymentUrl } from "../../config";
import {
  createDeployment,
  redeployDeployment,
  removeDeployment,
} from "../../deploy";
import { publicProcedure, router } from "../trpc";

const customLabelsSchema = z.record(z.string(), z.string()).optional();

export const deploymentsRouter = router({
  list: publicProcedure.query(async () => {
    const rows = await db
      .select()
      .from(deployments)
      .where(ne(deployments.status, "removed"))
      .orderBy(desc(deployments.createdAt));

    return rows.map((r) => ({
      ...r,
      url: deploymentUrl(r.slug),
    }));
  }),

  get: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ input }) => {
      const [row] = await db
        .select()
        .from(deployments)
        .where(eq(deployments.id, input.id));
      if (!row) return null;
      return { ...row, url: deploymentUrl(row.slug) };
    }),

  create: publicProcedure
    .input(
      z.object({
        gitUrl: z.string().url(),
        dockerfilePath: z.string().min(1),
        port: z.number().int().min(1).max(65535),
        customLabels: customLabelsSchema,
      })
    )
    .mutation(async ({ input }) => {
      const id = await createDeployment(input);
      return { id };
    }),

  redeploy: publicProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input }) => {
      await redeployDeployment(input.id);
      return { ok: true };
    }),

  remove: publicProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input }) => {
      await removeDeployment(input.id);
      return { ok: true };
    }),
});
