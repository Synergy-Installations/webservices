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
  FeatureLayers,
  FeatureStates,
  isPlatformFeature,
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
  const [doc, layers] = await Promise.all([
    FeatureSettings.findById(_id).lean<{ features?: unknown }>(),
    layersHere(),
  ]);
  return resolveFeatures(doc?.features, layers);
}

/**
 * What the operator and the subscription say about this company. The operator
 * itself has neither.
 */
async function layersHere(): Promise<FeatureLayers> {
  const companyId = currentCompanyId();
  if (isOperatorId(companyId)) return {};
  // Imported here: these ask for functions themselves.
  const [{ findCompany }, { companyLimits }, { loadSetup }, { standardsOf }] =
    await Promise.all([
      import("./companies"),
      import("../billing/limits"),
      import("../builder/setupStore"),
      import("../builder/featureStandards"),
    ]);
  const [company, limits, standards] = await Promise.all([
    findCompany(companyId),
    companyLimits(),
    runAsCompany(OPERATOR_ID, () => loadSetup("standards")),
  ]);
  return {
    standards: company ? standardsOf(standards, company.kind) : null,
    plan: limits.features,
  };
}

/** The switches of the operator, for what is about the whole platform. */
const loadPlatform = (): Promise<FeatureStates> =>
  runAsCompany(OPERATOR_ID, loadOwn);

/** Every function with its switch and values, as they count here. */
export async function loadFeatures(): Promise<FeatureStates> {
  const own = await loadOwn();
  if (isOperatorId(currentCompanyId())) return own;
  return withPlatformFeatures(own, await loadPlatform());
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
  // Without a look at the company: what counts for it may depend on this.
  const states = isPlatformFeature(key)
    ? await loadPlatform()
    : await loadFeatures();
  return states[key].active;
}

/** The values of a function, e.g. `(await featureConfig("bookingHold")).holdDays`. */
export async function featureConfig<K extends FeatureKey>(
  key: K
): Promise<FeatureConfig<K>> {
  return (await loadFeatures())[key].config as FeatureConfig<K>;
}

/** For the settings page: as stored now, not from memory. */
export async function readFeatures(): Promise<FeatureStates> {
  const own = await read();
  return isOperatorId(currentCompanyId())
    ? own
    : withPlatformFeatures(own, await loadPlatform());
}

/** The roles of the company, if one of them is named here. */
async function ownRolesIn(states: readonly { hiddenFor?: string[] }[]) {
  const isNamed = states.some((state) =>
    state?.hiddenFor?.some((key) => key.startsWith("role:"))
  );
  if (!isNamed) return [];
  const { loadSetup } = await import("../builder/setupStore");
  return (await loadSetup("roles")).roles;
}

/**
 * Stores what changed and says what that was, for the Änderungsprotokoll.
 * Only the changed functions are written, so two people can save two groups
 * at the same time. `isTry`: only says what would change.
 */
export async function saveFeatures(
  values: Partial<Record<FeatureKey, StoredFeature>>,
  isTry = false
): Promise<NamedChange[]> {
  const before = await read();
  // What the operator or the subscription decides is not up to the company.
  const open = Object.fromEntries(
    Object.entries(values).filter(([key]) => !before[key as FeatureKey].blocked)
  );
  if (isOperatorId(currentCompanyId())) {
    // The page says so before; this is for versions that are brought back.
    const { legalProblems } = await import("../companies/legalStore");
    for (const key of Object.keys(await legalProblems(before, open))) {
      delete open[key];
    }
  }
  const { changed, changes } = featureChanges(
    before,
    open,
    await ownRolesIn([...Object.values(before), ...Object.values(open)])
  );
  if (isTry) return changes;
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
