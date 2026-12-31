/**
 * Counts what formerly deleted Anfragen left behind, for every company: files
 * in the storage and documents that name an Anfrage that is gone. Reads only;
 * there is no way to make it delete something. Without BUNNY_STORAGE_ZONE and
 * BUNNY_STORAGE_ACCESS_KEY it counts only the documents.
 *
 *   pnpm db:count-leftovers
 */
import {
  connectedDatabaseName,
  dbConnect,
} from "@com.synergy/frontend-backend-dashboard/mongodb";
import { COMPANY_STATES } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { forEachCompany } from "@com.synergy/frontend-backend-dashboard/platform/eachCompany";
import { bunnyStorageFromEnv } from "@com.synergy/frontend-backend-dashboard/storage/funnelUploadRetention";
import { countLeftovers } from "@com.synergy/frontend-backend-dashboard/storage/leftovers";

async function main() {
  const mongoose = await dbConnect();
  console.log(`Database: ${connectedDatabaseName()}`);
  const hasStorage =
    !!process.env.BUNNY_STORAGE_ZONE && !!process.env.BUNNY_STORAGE_ACCESS_KEY;
  if (!hasStorage) console.log("No access to the storage: documents only.");
  const storage = hasStorage ? bunnyStorageFromEnv() : null;
  const runs = await forEachCompany(
    "count-leftovers",
    () => countLeftovers(storage),
    COMPANY_STATES
  );
  // Ids of companies and numbers, no names.
  for (const { companyId, result } of runs) {
    console.log(`  ${companyId}: ${JSON.stringify(result)}`);
  }
  console.log("Counted. Nothing was changed.");
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
