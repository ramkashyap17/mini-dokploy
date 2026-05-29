import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "../../db";
import { deployments } from "../../db/schema";
import { deploymentUrl } from "../../config";
import {
  createDeployment,
  redeployDeployment,
  removeDeployment,
  startDeployment,
  stopDeployment,
} from "../../deploy";
import { getDeploymentForUser } from "../../deployments";
import {
  inspectDockerfilePath,
  normalizeGitUrl,
  validateGitRepo,
} from "../../git/inspect";
import { logBus } from "../../logs";
import { protectedProcedure, router } from "../trpc";

const customLabelsSchema = z.record(z.string(), z.string()).optional();

export const deploymentsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const rows = await db
      .select()
      .from(deployments)
      .where(
        and(
          eq(deployments.userId, ctx.user.id),
          ne(deployments.status, "removed")
        )
      )
      .orderBy(desc(deployments.createdAt));

    return rows.map((r) => ({
      ...r,
      url: deploymentUrl(r.slug),
    }));
  }),

  validateRepo: protectedProcedure
    .input(z.object({ gitUrl: z.string().min(1) }))
    .mutation(async ({ input }) => validateGitRepo(input.gitUrl)),

  inspectDockerfile: protectedProcedure
    .input(
      z.object({
        gitUrl: z.string().min(1),
        dockerfilePath: z.string().min(1),
      })
    )
    .mutation(async ({ input }) =>
      inspectDockerfilePath(input.gitUrl, input.dockerfilePath)
    ),

  create: protectedProcedure
    .input(
      z.object({
        gitUrl: z.string().min(1),
        dockerfilePath: z.string().min(1),
        port: z.number().int().min(1).max(65535),
        customLabels: customLabelsSchema,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const normalized = normalizeGitUrl(input.gitUrl);
      if (!normalized) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid Git repository URL.",
        });
      }
      try {
        const id = await createDeployment(ctx.user.id, {
          ...input,
          gitUrl: normalized,
        });
        return { id };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (/custom label|traefik\./i.test(message)) {
          throw new TRPCError({ code: "BAD_REQUEST", message });
        }
        throw err;
      }
    }),

  redeploy: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await redeployDeployment(input.id, ctx.user.id);
      return { ok: true };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await removeDeployment(input.id, ctx.user.id);
      return { ok: true };
    }),

  stop: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      try {
        await stopDeployment(input.id, ctx.user.id);
        return { ok: true };
      } catch (err) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }),

  start: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      try {
        await startDeployment(input.id, ctx.user.id);
        return { ok: true };
      } catch (err) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }),

  getLogs: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const row = await getDeploymentForUser(input.id, ctx.user.id);
      if (!row) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }
      return logBus.getHistory(input.id);
    }),
});
