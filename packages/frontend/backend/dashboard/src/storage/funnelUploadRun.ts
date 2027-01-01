/**
 * The nightly clean-up of the files of the questionnaire for all companies
 * (trigger/funnelUploadCleanup.ts). First the files that have to stay are read
 * for every company, then it deletes: if the database does not answer, the
 * run fails and everything is still there. Server only.
 */
import { COMPANY_STATES } from "../platform/companyRules";
import { forEachCompany } from "../platform/eachCompany";
import { companyRoot } from "./companyFolder";
import {
  cleanupFunnelUploads,
  type CleanupMode,
  type CleanupResult,
  type FileStorage,
} from "./funnelUploadRetention";
import { keptUploads } from "./uploadNoticeStore";

export interface CompanyCleanup extends CleanupResult {
  companyId: string;
}

export async function cleanupAllCompanies(opts: {
  storage: FileStorage;
  mode: Exclude<CleanupMode, "off">;
  now: Date;
  days: number;
  log?: (message: string, data: Record<string, unknown>) => void;
}): Promise<CompanyCleanup[]> {
  const { storage, mode, now, days, log } = opts;
  // Throws if it does not work for one of them. What was promised holds for
  // closed companies, too.
  const companies = await forEachCompany(
    "funnel-upload-cleanup",
    keptUploads,
    COMPANY_STATES
  );

  const done: CompanyCleanup[] = [];
  const failed: string[] = [];
  for (const { companyId, result: keep } of companies) {
    try {
      const result = await cleanupFunnelUploads({
        storage,
        prefix: companyRoot("funnel-uploads", companyId),
        mode,
        now,
        days,
        keep,
        log: (message, data) => log?.(message, { companyId, ...data }),
      });
      done.push({ companyId, ...result });
    } catch (error) {
      console.error("UPLOAD_CLEANUP_FAILED", companyId, error);
      failed.push(companyId);
    }
  }
  if (failed.length) {
    throw new Error(`Cleanup failed for ${failed.join(", ")}`);
  }
  return done;
}
