import { logger, schedules } from "@trigger.dev/sdk/v3";
import {
  bunnyStorageFromEnv,
  parseCleanupMode,
  retentionDays,
} from "../storage/funnelUploadRetention";

/**
 * Every night: deletes the files Claude read in the questionnaire once they
 * are older than 30 days. Those whose visitors were told that they stay with
 * their Anfrage are left alone (storage/uploadNotice.ts). Dashboard documents
 * are not touched.
 *
 * Off until FUNNEL_UPLOAD_CLEANUP is set in the Trigger.dev environment:
 *   "dry-run" — only counts what would be deleted and what is kept (check
 *               the run output)
 *   "on"      — deletes
 * Also needs BUNNY_STORAGE_ZONE, BUNNY_STORAGE_REGION ("" = Germany) and
 * BUNNY_STORAGE_ACCESS_KEY there, and MONGODB_URI: what has to stay is in the
 * database. Without it nothing is deleted and the run fails.
 * FUNNEL_UPLOAD_RETENTION_DAYS (1–30, default 30) may shorten the period.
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
    if (!process.env.MONGODB_URI) {
      throw new Error(
        "MONGODB_URI is missing: nothing is deleted without knowing what has to stay."
      );
    }
    const { cleanupAllCompanies } = await import("../storage/funnelUploadRun");
    const companies = await cleanupAllCompanies({
      storage: bunnyStorageFromEnv(),
      mode,
      now: new Date(),
      days: retentionDays(process.env.FUNNEL_UPLOAD_RETENTION_DAYS),
      log: (message, data) => logger.info(message, data),
    });
    for (const { companyId, failed } of companies) {
      if (failed > 0) {
        logger.warn("Some deletions failed", { companyId, failed });
      }
    }
    return { mode, companies };
  },
});
