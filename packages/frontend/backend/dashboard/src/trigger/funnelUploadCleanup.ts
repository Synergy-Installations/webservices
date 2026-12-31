import { logger, schedules } from "@trigger.dev/sdk/v3";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";
import { companyRoot } from "../storage/companyFolder";
import {
  bunnyStorageFromEnv,
  cleanupFunnelUploads,
  parseCleanupMode,
  retentionDays,
} from "../storage/funnelUploadRetention";

/**
 * Every night: deletes the funnel uploads the AI read once they are older
 * than 30 days (AVV). Dashboard documents are not touched.
 *
 * Off until FUNNEL_UPLOAD_CLEANUP is set in the Trigger.dev environment:
 *   "dry-run" — only counts what would be deleted (check the run output)
 *   "on"      — deletes
 * Also needs BUNNY_STORAGE_ZONE, BUNNY_STORAGE_REGION ("" = Germany) and
 * BUNNY_STORAGE_ACCESS_KEY there. FUNNEL_UPLOAD_RETENTION_DAYS (1–30,
 * default 30) may shorten the period.
 */
export const funnelUploadCleanup = schedules.task({
  id: "funnel-upload-cleanup",
  cron: { pattern: "30 3 * * *", timezone: "Europe/Vienna" },
  maxDuration: 900,
  run: async () => {
    const mode = parseCleanupMode(process.env.FUNNEL_UPLOAD_CLEANUP);
    if (mode === "off") {
      logger.info("Funnel upload cleanup is off (FUNNEL_UPLOAD_CLEANUP).");
      return { mode };
    }

    const cleanup = async (companyId: string) => {
      const result = await cleanupFunnelUploads({
        storage: bunnyStorageFromEnv(),
        prefix: companyRoot("funnel-uploads", companyId),
        mode,
        now: new Date(),
        days: retentionDays(process.env.FUNNEL_UPLOAD_RETENTION_DAYS),
        log: (message, data) => logger.info(message, { companyId, ...data }),
      });
      if (result.failed > 0) {
        logger.warn("Some deletions failed", {
          companyId,
          failed: result.failed,
        });
      }
      return result;
    };
    const own = await cleanup(OPERATOR_ID);
    // Which other companies there are is in the database. This task did not
    // need one before; without it the operator's files still go in time.
    if (!process.env.MONGODB_URI) {
      logger.warn("MONGODB_URI is missing: only the files of the operator.");
      return own;
    }
    const { companyIds } = await import("../platform/companies");
    const { COMPANY_STATES } = await import("../platform/companyRules");
    // The promise to delete holds for closed companies, too.
    const others = (await companyIds(COMPANY_STATES)).filter(
      (id) => !isOperatorId(id)
    );
    const failed: string[] = [];
    for (const companyId of others) {
      try {
        await cleanup(companyId);
      } catch (error) {
        failed.push(companyId);
        logger.error("Cleanup failed", { companyId, error: String(error) });
      }
    }
    if (failed.length) {
      throw new Error(`Cleanup failed for ${failed.join(", ")}`);
    }
    return own;
  },
});
