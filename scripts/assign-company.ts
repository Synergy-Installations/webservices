/**
 * One-off backfill: writes the company "synergie" (the operator) to every
 * document from before there were several companies. The platform reads those
 * documents as the operator's anyway, so nothing depends on this having run;
 * afterwards the queries can use their indexes fully.
 *
 * Only adds the missing field, never changes one. Running it twice changes
 * nothing.
 *
 * Dry run by default (counts only). To write:
 *   pnpm db:assign-company --apply
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  connectedDatabaseName,
  dbConnect,
} from "@com.synergy/frontend-backend-dashboard/mongodb";
import { collectionsOfCompanies } from "@com.synergy/frontend-backend-dashboard/companyPlugin";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";

const apply = process.argv.includes("--apply");

const MODELS = join(
  __dirname,
  "../packages/frontend/backend/dashboard/src/db/models"
);

/** Every model registers its collection and whose documents are in there. */
async function loadModels(): Promise<void> {
  const files = readdirSync(MODELS).filter((name) => name.endsWith(".ts"));
  for (const file of files) await import(join(MODELS, file));
}

async function main() {
  const mongoose = await dbConnect();
  console.log(`Database: ${connectedDatabaseName()}`);
  console.log(apply ? "Connected. Writing (--apply)." : "Connected. Dry run.");
  await loadModels();
  const { db } = mongoose.connection;
  if (!db) throw new Error("No database");

  const counts: Record<string, number> = {};
  const failed: string[] = [];
  for (const name of collectionsOfCompanies()) {
    // Past the models on purpose: they never change the company of a
    // document. `null` also matches a missing field.
    const collection = db.collection(name);
    const old = { tenantId: null };
    try {
      const count = apply
        ? (
            await collection.updateMany(old, {
              $set: { tenantId: OPERATOR_ID },
            })
          ).modifiedCount
        : await collection.countDocuments(old);
      if (count) counts[name] = count;
    } catch (error) {
      failed.push(name);
      console.error(`  ${name}:`, error);
    }
  }

  console.log(apply ? "Done:" : "Would change (dry run):", counts);
  await mongoose.disconnect();
  if (failed.length) {
    console.error(`Not finished: ${failed.join(", ")}. Run it again.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
