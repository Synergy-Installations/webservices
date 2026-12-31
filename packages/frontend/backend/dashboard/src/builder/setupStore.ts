/**
 * Reads and writes what a company set up for itself, part by part. Server
 * only. What may stand in a part is up to setupParts.ts; saving with checks
 * and history is saveSetup.ts.
 *
 * Every page asks for some of it, so the answers stay in memory for half a
 * minute, like the switches (platform/featureStore.ts).
 */
import CompanySetup, {
  type CompanySetupInterface,
} from "../db/models/companySetup";
import { ownDocumentId, PerCompany } from "../platform/perCompany";
import {
  readSetup,
  type SetupPart,
  type SetupValues,
  type StoredSetup,
} from "./setupParts";

const CACHE_TTL_MS = 30_000;

interface Known {
  value: unknown;
  at: number;
}
const cache = new PerCompany<Map<SetupPart, Known>>();

const idOf = (part: SetupPart): string => ownDocumentId(`setup-${part}`);

/** As stored now, for the page where it is changed. */
export async function readStoredSetup<P extends SetupPart>(
  part: P
): Promise<StoredSetup<P>> {
  // Imported here: without MONGODB_URI this module still loads (tests).
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
  const doc = await CompanySetup.findById(
    idOf(part)
  ).lean<CompanySetupInterface>();
  return {
    value: readSetup(part, doc?.value),
    version: doc?.version ?? 0,
  };
}

/**
 * As it counts here. If the database does not answer, the last known state
 * counts, else the standard: a page must not fail because of a menu.
 */
export async function loadSetup<P extends SetupPart>(
  part: P
): Promise<SetupValues[P]> {
  const all = cache.get() ?? new Map<SetupPart, Known>();
  const known = all.get(part);
  if (known && Date.now() - known.at < CACHE_TTL_MS) {
    return known.value as SetupValues[P];
  }
  try {
    const { value } = await readStoredSetup(part);
    all.set(part, { value, at: Date.now() });
    cache.set(all);
    return value;
  } catch (error) {
    console.error("SETUP_NOT_READ", part, error);
    return (known?.value as SetupValues[P]) ?? readSetup(part, null);
  }
}

/** False if somebody saved this part since `version` was read. */
export async function writeSetup<P extends SetupPart>(
  part: P,
  value: SetupValues[P],
  version: number
): Promise<boolean> {
  const _id = idOf(part);
  const updatedAt = new Date();
  try {
    if (version === 0) {
      await CompanySetup.create({ _id, value, version: 1, updatedAt });
      return true;
    }
    const { matchedCount } = await CompanySetup.updateOne(
      { _id, version },
      { $set: { value, updatedAt }, $inc: { version: 1 } }
    );
    return matchedCount > 0;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return false;
    throw error;
  } finally {
    clearSetupCache();
  }
}

export function clearSetupCache(): void {
  cache.clear();
}
