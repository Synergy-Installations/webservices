import { logger, task } from "@trigger.dev/sdk/v3";

/**
 * „Abläufe“: one run whose next block takes its time, because Claude thinks
 * or another program is asked. Started by the run itself
 * (processes/work.ts). Without this task the open page and the hourly run do
 * the same, later.
 *
 * Needs MONGODB_URI and the SMTP_* settings; ANTHROPIC_API_KEY for the
 * assistant, UPLOAD_TOKEN_SECRET and the BUNNY_PRIVATE_* settings to look at
 * files and to sign what goes to other programs.
 */
export const processWork = task({
  id: "process-work",
  maxDuration: 300,
  // The run itself remembers what it did and when to try again.
  retry: { maxAttempts: 1 },
  run: async ({ companyId, runId }: { companyId: string; runId: string }) => {
    const { runAsCompany } = await import("../platform/companyContext");
    const { workOn } = await import("../processes/hourly");
    await runAsCompany(companyId, () =>
      workOn(runId, { until: Date.now() + 200_000 })
    );
    logger.info("Process", { companyId, runId });
  },
});
