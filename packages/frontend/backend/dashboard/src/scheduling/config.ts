import MontageSettings, {
  DurationRule,
  MONTAGE_SETTINGS_ID,
} from "@com.synergy/frontend-backend-dashboard/settings";
import { ownDocumentId, PerCompany } from "../platform/perCompany";
import {
  DurationSurcharges,
  STANDARD_HOURS_PER_DAY,
  STANDARD_SURCHARGES,
} from "./duration";

/**
 * The scheduling Regelwerk as a plain object (no Mongoose document methods),
 * safe to pass into the pure date/rules functions.
 */
export interface MontageConfig {
  workingWeekdays: number[];
  durationRules: DurationRule[];
  /** Days that difficult work adds; count with „Dauer nach Aufwand“. */
  surcharges: DurationSurcharges;
  twoTeamHalving: boolean;
  /** Turns the hours of „Leistungen“ into working days. */
  hoursPerDay: number;
  bufferDays: number;
  leadBaseWeeks: number;
  leadHeavyWeeks: number;
  holdTtlMinutes: number;
  horizonDays: number;
  additionalNonWorkingDays: string[];
}

/**
 * Default Regelwerk shipped from the meetings. `maxKwp: null` marks the
 * unbounded catch-all tier. Refine the thresholds upward with Michael.
 */
export const DEFAULT_MONTAGE_CONFIG: MontageConfig = {
  workingWeekdays: [1, 2, 3, 4, 5],
  // Days per team (2 PAX), by system size. Bounds are "ab X kWp" (inclusive
  // lower) — see durationDaysPerTeam. Two teams halve the span (twoTeamHalving).
  durationRules: [
    { maxKwp: 20, daysPerTeam: 2 }, // Standardmontage: unter 20 kWp
    { maxKwp: 30, daysPerTeam: 3 }, // ab 20 kWp
    { maxKwp: 50, daysPerTeam: 4 }, // ab 30 kWp
    { maxKwp: 75, daysPerTeam: 5 }, // ab 50 kWp
    { maxKwp: 100, daysPerTeam: 7 }, // ab 75 kWp
    { maxKwp: null, daysPerTeam: 10 }, // ab 100 kWp
  ],
  surcharges: STANDARD_SURCHARGES,
  twoTeamHalving: true,
  hoursPerDay: STANDARD_HOURS_PER_DAY,
  bufferDays: 0,
  leadBaseWeeks: 2,
  leadHeavyWeeks: 3,
  holdTtlMinutes: 15,
  horizonDays: 120,
  additionalNonWorkingDays: [],
};

/**
 * Upsert the singleton settings document with the default Regelwerk. Uses
 * `$setOnInsert` so re-running never clobbers values Michael has since tuned.
 */
export async function seedMontageSettings() {
  const _id = ownDocumentId(MONTAGE_SETTINGS_ID);
  await MontageSettings.updateOne(
    { _id },
    { $setOnInsert: { _id, ...DEFAULT_MONTAGE_CONFIG } },
    { upsert: true }
  );
}

/** Only the rules; a field an old document lacks counts as the standard. */
function toConfig(doc: Partial<MontageConfig>): MontageConfig {
  const standard = DEFAULT_MONTAGE_CONFIG;
  return {
    workingWeekdays: doc.workingWeekdays ?? standard.workingWeekdays,
    durationRules: doc.durationRules?.length
      ? doc.durationRules
      : standard.durationRules,
    surcharges: {
      ...standard.surcharges,
      ...doc.surcharges,
      // Roofs the questionnaire got later count without a surcharge.
      roofTypes: standard.surcharges.roofTypes.map(
        (roof) =>
          doc.surcharges?.roofTypes?.find(({ type }) => type === roof.type) ??
          roof
      ),
    },
    twoTeamHalving: doc.twoTeamHalving ?? standard.twoTeamHalving,
    hoursPerDay: doc.hoursPerDay ?? standard.hoursPerDay,
    bufferDays: doc.bufferDays ?? standard.bufferDays,
    leadBaseWeeks: doc.leadBaseWeeks ?? standard.leadBaseWeeks,
    leadHeavyWeeks: doc.leadHeavyWeeks ?? standard.leadHeavyWeeks,
    holdTtlMinutes: doc.holdTtlMinutes ?? standard.holdTtlMinutes,
    horizonDays: doc.horizonDays ?? standard.horizonDays,
    additionalNonWorkingDays:
      doc.additionalNonWorkingDays ?? standard.additionalNonWorkingDays,
  };
}

const cache = new PerCompany<{ value: MontageConfig; at: number }>();
const CACHE_TTL_MS = 30_000;

/**
 * Return the current Regelwerk, cached in-process for a short TTL. Falls back
 * to the defaults if the settings document has not been seeded yet.
 */
export async function getConfig(): Promise<MontageConfig> {
  const cached = cache.get();
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.value;
  }

  const doc = await MontageSettings.findById(
    ownDocumentId(MONTAGE_SETTINGS_ID)
  ).lean<MontageConfig & { _id: string }>();

  const value = doc ? toConfig(doc) : DEFAULT_MONTAGE_CONFIG;

  cache.set({ value, at: Date.now() });
  return value;
}

/**
 * Stores the whole (checked) Regelwerk and returns the one it replaced. New
 * bookings follow it; existing ones keep their days.
 */
export async function saveConfig(next: MontageConfig): Promise<MontageConfig> {
  const before = await MontageSettings.findOneAndUpdate(
    { _id: ownDocumentId(MONTAGE_SETTINGS_ID) },
    { $set: next },
    { upsert: true, new: false, runValidators: true }
  ).lean<MontageConfig>();
  clearConfigCache();
  return before ? toConfig(before) : DEFAULT_MONTAGE_CONFIG;
}

/** Clear the in-process config cache (call after an admin edits the settings). */
export function clearConfigCache() {
  cache.clear();
}
