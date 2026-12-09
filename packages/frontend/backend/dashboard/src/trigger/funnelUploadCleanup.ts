import { logger, schedules } from "@trigger.dev/sdk/v3";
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

    const result = await cleanupFunnelUploads({
      storage: bunnyStorageFromEnv(),
      mode,
      now: new Date(),
      days: retentionDays(process.env.FUNNEL_UPLOAD_RETENTION_DAYS),
      log: (message, data) => logger.info(message, data),
    });
    if (result.failed > 0) {
      logger.warn("Some deletions failed", { failed: result.failed });
    }
    return result;
  },
});
