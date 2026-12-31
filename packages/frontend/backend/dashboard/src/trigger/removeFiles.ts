import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every night: takes the files of deleted messages out of the storage. They
 * could not be opened any more since the message was deleted. Then the folders
 * of companies that were deleted. Needs MONGODB_URI and, like the cleanup of
 * the questionnaire, BUNNY_STORAGE_ZONE, BUNNY_STORAGE_REGION and
 * BUNNY_STORAGE_ACCESS_KEY; without them the files wait.
 */
export const removeFiles = schedules.task({
  id: "remove-files",
  cron: { pattern: "45 3 * * *", timezone: "Europe/Vienna" },
  maxDuration: 600,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { bunnyStorageFromEnv } =
      await import("../storage/funnelUploadRetention");
    if (
      !process.env.BUNNY_STORAGE_ZONE ||
      !process.env.BUNNY_STORAGE_ACCESS_KEY
    ) {
      logger.warn("The storage is not set up: deleted files wait.");
      return { active: false };
    }
    const storage = bunnyStorageFromEnv();
    const { COMPANY_STATES } = await import("../platform/companyRules");
    const { forEachCompany } = await import("../platform/eachCompany");
    const { removeWaitingFiles } = await import("../storage/fileRemoval");
    // Deleted is deleted, also when the company is closed by now.
    const runs = await forEachCompany(
      "remove-files",
      () => removeWaitingFiles(storage),
      COMPANY_STATES
    );
    // Everything of a company that was closed for good.
    const { clearDeletedCompanies } = await import("../companies/companyFiles");
    const cleared = await clearDeletedCompanies(storage, 5 * 60 * 1000);
    logger.info("Removed files", { runs, cleared });
    return { active: true, runs, cleared };
  },
});
