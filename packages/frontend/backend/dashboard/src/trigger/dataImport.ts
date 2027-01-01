import { logger, task } from "@trigger.dev/sdk/v3";

/**
 * „Importieren“: opens the files, takes over or takes back, piece by piece,
 * until it is done. Started by the request itself; no schedule. Without this
 * task the open page and the hourly `automations` do the same, slower.
 *
 * Needs MONGODB_URI, and to read and take away files: BUNNY_PRIVATE_HOSTNAME,
 * BUNNY_PRIVATE_TOKEN_KEY. ANTHROPIC_API_KEY only if Claude reads.
 */
export const dataImport = task({
  id: "data-import",
  maxDuration: 3600,
  // Opening a big Excel file needs several times its size.
  machine: "medium-1x",
  retry: { maxAttempts: 2 },
  run: async ({ companyId }: { companyId: string }) => {
    const { importEverywhere } = await import("../dataImport/importWork");
    const end = Date.now() + 50 * 60 * 1000;
    let isLeft = true;
    while (isLeft && Date.now() < end) {
      isLeft = await importEverywhere(5 * 60 * 1000, companyId);
      // A step somebody else is at, or one that waits for its next try.
      if (isLeft) await new Promise((done) => setTimeout(done, 10_000));
    }
    logger.info("Data import", { companyId, isLeft });
    return { isLeft };
  },
});
