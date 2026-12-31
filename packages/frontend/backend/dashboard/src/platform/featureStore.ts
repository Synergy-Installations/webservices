/**
 * Reads and writes which functions are switched on in the company of the
 * frame. Server only.
 *
 * Also for public routes and pages: it connects by itself. If the database
 * does not answer, the last known state counts, else the standard — the
 * website must not go down because of a switch.
 */
import FeatureSettings, {
  FEATURE_SETTINGS_ID,
} from "../db/models/featureSettings";
import {
  featureChanges,
  FeatureConfig,
  FeatureKey,
  FeatureStates,
  NamedChange,
  resolveFeatures,
  StoredFeature,
  withPlatformFeatures,
} from "./features";
import { currentCompanyId, runAsCompany } from "./companyContext";
import { ownDocumentId, PerCompany } from "./perCompany";
import { isOperatorId, OPERATOR_ID } from "./tenant";

/** How long another server may still answer with the old state. */
const CACHE_TTL_MS = 30_000;
const cache = new PerCompany<{ value: FeatureStates; at: number }>();

async function read(): Promise<FeatureStates> {
  const _id = ownDocumentId(FEATURE_SETTINGS_ID);
  // Imported here: without MONGODB_URI this module still loads (tests), and
  // the standard counts.
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
  const doc = await FeatureSettings.findById(_id).lean<{
    features?: unknown;
  }>();
  return resolveFeatures(doc?.features);
}

/** Every function with its switch and values, as they count here. */
export async function loadFeatures(): Promise<FeatureStates> {
  const own = await loadOwn();
  if (isOperatorId(currentCompanyId())) return own;
  return withPlatformFeatures(own, await runAsCompany(OPERATOR_ID, loadOwn));
}

/** The switches of the company of the frame. */
async function loadOwn(): Promise<FeatureStates> {
  // Outside of `try`: asking without a company is a mistake, not a problem of
  // the database.
  const cached = cache.get();
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
  try {
    const value = await read();
    cache.set({ value, at: Date.now() });
    return value;
  } catch (error) {
    console.error("FEATURES_NOT_READ", error);
    return cached?.value ?? resolveFeatures(null);
  }
}

/** Switched on, and so is everything it needs. */
export async function isFeatureOn(key: FeatureKey): Promise<boolean> {
  return (await loadFeatures())[key].active;
}

/** The values of a function, e.g. `(await featureConfig("bookingHold")).holdDays`. */
export async function featureConfig<K extends FeatureKey>(
  key: K
): Promise<FeatureConfig<K>> {
  return (await loadFeatures())[key].config as FeatureConfig<K>;
}

/** For the settings page: as stored now, not from memory. */
export async function readFeatures(): Promise<FeatureStates> {
  return read();
}

/**
 * Stores what changed and says what that was, for the Änderungsprotokoll.
 * Only the changed functions are written, so two people can save two groups
 * at the same time.
 */
export async function saveFeatures(
  values: Partial<Record<FeatureKey, StoredFeature>>
): Promise<NamedChange[]> {
  const before = await read();
  const { changed, changes } = featureChanges(before, values);
  if (changed.length) {
    await FeatureSettings.updateOne(
      { _id: ownDocumentId(FEATURE_SETTINGS_ID) },
      {
        $set: {
          ...Object.fromEntries(
            changed.map((key) => [`features.${key}`, values[key]])
          ),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
  }
  clearFeatureCache();
  return changes;
}

export function clearFeatureCache(): void {
  cache.clear();
}
