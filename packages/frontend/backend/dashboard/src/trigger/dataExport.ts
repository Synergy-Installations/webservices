import { logger, task } from "@trigger.dev/sdk/v3";

/**
 * „Daten mitnehmen“: packs what an admin asked for, piece by piece, until it
 * is done; then they get a mail. Started by the request itself. Without this
 * task the open page of the admin and the daily run do the same, slower.
 *
 * Needs MONGODB_URI, the SMTP_* settings, and to read and store files:
 * UPLOAD_TOKEN_SECRET, BUNNY_UPLOAD_ENDPOINT, BUNNY_PRIVATE_HOSTNAME and
 * BUNNY_PRIVATE_TOKEN_KEY.
 */
export const dataExport = task({
  id: "data-export",
  maxDuration: 3600,
  retry: { maxAttempts: 2 },
  run: async ({ companyId }: { companyId: string }) => {
    const { workEverywhere } = await import("../companies/dataExportStore");
    const end = Date.now() + 50 * 60 * 1000;
    let isLeft = true;
    while (isLeft && Date.now() < end) {
      isLeft = await workEverywhere(5 * 60 * 1000, companyId);
      // A piece somebody else is at, or one that waits for its next try.
      if (isLeft) await new Promise((done) => setTimeout(done, 10_000));
    }
    logger.info("Data export", { companyId, isLeft });
    return { isLeft };
  },
});
