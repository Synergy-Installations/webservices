/**
 * „Verlauf“: every save of the settings is kept as a version, and each can
 * be brought back, which is a new version itself. Server only.
 *
 * Settings of their own kind (functions, Regelwerk, Firmendaten …) say here
 * how to read and write them whole; what is set up in the „Baukasten“ comes
 * from setupParts.ts and is saved with saveSetup.ts.
 */
import SettingsVersion, {
  type SettingsVersionInterface,
} from "../db/models/settingsVersion";
import {
  parseValueSection,
  sectionChanges,
  VALUE_SECTION_KEYS,
} from "../offers/calculationValues";
import {
  loadCalculationValues,
  replaceServicePrices,
  saveValueSection,
  servicePriceChanges,
} from "../offers/calculationValuesStore";
import { readPricesByService } from "../services/positions";
import { companyChanges, readCompany } from "../platform/company";
import { currentCompanyId } from "../platform/companyContext";
import { loadCompany, saveCompany } from "../platform/companyStore";
import {
  FEATURE_GROUPS,
  FEATURE_KEYS,
  type FeatureKey,
  isFeatureOf,
  parseFeatureGroup,
  type StoredFeature,
} from "../platform/features";
import { readFeatures, saveFeatures } from "../platform/featureStore";
import { isDocumentId, isObject } from "../platform/inputs";
import {
  clearConfigCache,
  DEFAULT_MONTAGE_CONFIG,
  getConfig,
  saveConfig,
} from "../scheduling/config";
import {
  montageSettingsChanges,
  parseMontageSettings,
} from "../scheduling/settingsForm";
import {
  readTemplateSetup,
  saveTemplateSetup,
} from "../templates/templateStore";
import { isSetupPart, SETUP_PARTS, type SetupPart } from "./setupParts";

export interface Change {
  key: string;
  before: unknown;
  after: unknown;
}

/** Some parts list everything; only what is different counts. */
export const differing = <T extends Change>(changes: readonly T[]): T[] =>
  changes.filter(
    ({ before, after }) =>
      JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)
  );

interface OtherArea {
  name: string;
  /** Goes along when a setup is taken to another company. */
  inPackage: boolean;
  /** Everything of it, as stored now. */
  read: () => Promise<unknown>;
  /**
   * Writes a whole one; what no longer fits is left as it is. `isTry`: only
   * says what would change.
   */
  write: (value: unknown, isTry: boolean) => Promise<Change[]>;
}

/** The settings there were before the „Baukasten“. */
const OTHER_AREAS = {
  features: {
    name: "Funktionen",
    inPackage: true,
    read: async () => {
      const states = await readFeatures();
      const companyId = currentCompanyId();
      return Object.fromEntries(
        FEATURE_KEYS.filter((key) => isFeatureOf(key, companyId)).map((key) => {
          const { on, config, hiddenFor } = states[key];
          return [key, { on, config, ...(hiddenFor ? { hiddenFor } : {}) }];
        })
      );
    },
    write: async (value, isTry) =>
      saveFeatures(readStoredFeatures(value), isTry),
  },
  montage: {
    name: "Montagekalender",
    inPackage: true,
    read: async () => {
      clearConfigCache();
      return getConfig();
    },
    write: async (value, isTry) => {
      const parsed = parseMontageSettings({
        ...DEFAULT_MONTAGE_CONFIG,
        ...(isObject(value) ? value : {}),
      });
      if ("errors" in parsed) return [];
      return montageSettingsChanges(
        isTry ? await getConfig() : await saveConfig(parsed.value),
        parsed.value
      );
    },
  },
  templates: {
    name: "Vorlagen für Schritte",
    inPackage: true,
    read: readTemplateSetup,
    write: saveTemplateSetup,
  },
  // What a company is and what it charges is nobody else's business.
  company: {
    name: "Firmendaten",
    inPackage: false,
    read: loadCompany,
    write: async (value, isTry) => {
      const next = readCompany(value);
      return companyChanges(
        isTry ? await loadCompany() : await saveCompany(next),
        next
      );
    },
  },
  calculation: {
    name: "Kalkulationswerte",
    inPackage: false,
    read: loadCalculationValues,
    write: async (value, isTry) => {
      const stored = isObject(value) ? value : {};
      const provenance = isObject(stored.provenance) ? stored.provenance : {};
      const changes: Change[] = [];
      for (const section of VALUE_SECTION_KEYS) {
        const parsed = parseValueSection({
          section,
          value: stored[section],
          provenance: provenance[section],
        });
        if ("errors" in parsed) continue;
        const before = isTry
          ? await loadCalculationValues()
          : await saveValueSection(parsed.value);
        const after = isTry
          ? { ...before, [section]: parsed.value.value }
          : await loadCalculationValues();
        changes.push(...sectionChanges(section, before, after));
      }
      // Before „Leistungen“ there were none: then there are none again.
      const services = readPricesByService(stored.services);
      const { services: before } = await loadCalculationValues();
      if (!isTry && (services || before)) await replaceServicePrices(services);
      return [...changes, ...(await servicePriceChanges(before, services))];
    },
  },
} satisfies Record<string, OtherArea>;

export type OtherAreaKey = keyof typeof OTHER_AREAS;
export type HistoryArea = OtherAreaKey | SetupPart;

export const isOtherArea = (value: unknown): value is OtherAreaKey =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(OTHER_AREAS, value);

export const isHistoryArea = (value: unknown): value is HistoryArea =>
  isOtherArea(value) || isSetupPart(value);

export const historyArea = (area: OtherAreaKey): OtherArea => OTHER_AREAS[area];

export const areaName = (area: HistoryArea): string =>
  isOtherArea(area) ? OTHER_AREAS[area].name : SETUP_PARTS[area].name;

export const OTHER_AREA_KEYS = Object.keys(OTHER_AREAS) as OtherAreaKey[];

/** Everything `saveFeatures` takes, group by group; broken ones are left out. */
function readStoredFeatures(
  value: unknown
): Partial<Record<FeatureKey, StoredFeature>> {
  const stored = isObject(value) ? value : {};
  const companyId = currentCompanyId();
  const values: Partial<Record<FeatureKey, StoredFeature>> = {};
  for (const { key: group, features } of FEATURE_GROUPS) {
    for (const key of features as readonly FeatureKey[]) {
      if (!isObject(stored[key]) || !isFeatureOf(key, companyId)) continue;
      const parsed = parseFeatureGroup({
        group,
        features: { [key]: stored[key] },
      });
      if (!("errors" in parsed)) Object.assign(values, parsed.values);
    }
  }
  return values;
}

// --- Versions ------------------------------------------------------------

/** As many versions as stay of each part. */
const KEPT_VERSIONS = 100;

export interface NewVersion {
  area: HistoryArea;
  before: unknown;
  after: unknown;
  changes: readonly Change[];
  /** Mongo `User._id`; null if nobody did it by hand. */
  by: string | null;
  restoredFrom?: string | null;
}

/**
 * Keeps how a part looks after a save. The first time also how it was
 * before, so that one can go back to the start. Never fails the request:
 * the save itself is done.
 */
export async function keepVersion({
  area,
  before,
  after,
  changes,
  by,
  restoredFrom = null,
}: NewVersion): Promise<void> {
  if (!changes.length) return;
  const at = new Date();
  try {
    const isFirst = !(await SettingsVersion.exists({ area }));
    if (isFirst) {
      await SettingsVersion.create({
        area,
        value: before,
        changes: [],
        by: null,
        at: new Date(at.getTime() - 1),
        isStart: true,
      });
    }
    await SettingsVersion.create({
      area,
      value: after,
      changes: changes.map(({ key, before: old, after: next }) => ({
        key,
        before: old ?? null,
        after: next ?? null,
      })),
      by: by && isDocumentId(by) ? by : null,
      at,
      restoredFrom,
      isStart: false,
    });
    if (!isFirst) await forgetOldVersions(area);
  } catch (error) {
    console.error("SETTINGS_VERSION_NOT_KEPT", area, error);
  }
}

async function forgetOldVersions(area: HistoryArea): Promise<void> {
  const versions = await SettingsVersion.find({ area }, "at")
    .sort({ at: -1 })
    .limit(KEPT_VERSIONS + 1)
    .lean<{ at: Date }[]>();
  const tooOld = versions[KEPT_VERSIONS];
  if (tooOld) {
    await SettingsVersion.deleteMany({ area, at: { $lte: tooOld.at } });
  }
}

/**
 * Saves one of the older settings and keeps the version:
 *
 *   const changes = await withHistory("montage", ctx.dbUserId, async () => …);
 */
export async function withHistory<T extends Change>(
  area: OtherAreaKey,
  by: string | null,
  save: () => Promise<readonly T[]>,
  restoredFrom: string | null = null
): Promise<readonly T[]> {
  const before = await OTHER_AREAS[area].read();
  const saved = await save();
  const changes = differing(saved);
  if (changes.length) {
    await keepVersion({
      area,
      before,
      after: await OTHER_AREAS[area].read(),
      changes,
      by,
      restoredFrom,
    });
  }
  return saved;
}

export interface VersionView {
  _id: string;
  area: HistoryArea;
  areaName: string;
  at: string;
  by: string | null;
  changes: Change[];
  restoredFrom: string | null;
  isStart: boolean;
  /** This is how it is now. */
  isCurrent: boolean;
}

/** The parts that were changed at least once, with their names. */
export async function historyAreas(): Promise<
  { key: HistoryArea; name: string }[]
> {
  const areas: unknown[] = await SettingsVersion.distinct("area", {});
  return areas
    .filter(isHistoryArea)
    .map((key) => ({ key, name: areaName(key) }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** The latest versions, without what stands in them. */
export async function listVersions(
  area: HistoryArea | null,
  { limit = 60, before = null }: { limit?: number; before?: Date | null } = {}
): Promise<VersionView[]> {
  const found = await SettingsVersion.find(
    { ...(area ? { area } : {}), ...(before ? { at: { $lt: before } } : {}) },
    "-value"
  )
    .sort({ at: -1, _id: -1 })
    .limit(limit)
    .lean<Omit<SettingsVersionInterface, "value">[]>();
  const newest = await Promise.all(
    Array.from(new Set(found.map((version) => version.area))).map((one) =>
      SettingsVersion.findOne({ area: one }, "_id")
        .sort({ at: -1, _id: -1 })
        .lean<{ _id: unknown }>()
    )
  );
  const current = new Set(newest.map((version) => String(version?._id)));
  return found
    .filter((version) => isHistoryArea(version.area))
    .map((version) => ({
      _id: String(version._id),
      area: version.area as HistoryArea,
      areaName: areaName(version.area as HistoryArea),
      at: new Date(version.at).toISOString(),
      by: version.by ? String(version.by) : null,
      changes: (version.changes ?? []).map(({ key, before, after }) => ({
        key,
        before,
        after,
      })),
      restoredFrom: version.restoredFrom ? String(version.restoredFrom) : null,
      isStart: version.isStart,
      isCurrent: current.has(String(version._id)),
    }));
}

export async function findVersion(
  id: string
): Promise<{ area: HistoryArea; value: unknown } | null> {
  if (!isDocumentId(id)) return null;
  const version =
    await SettingsVersion.findById(id).lean<SettingsVersionInterface>();
  return version && isHistoryArea(version.area)
    ? { area: version.area, value: version.value }
    : null;
}
