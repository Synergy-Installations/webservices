/**
 * Takes the setup of the company out as a package, and puts one in. Server
 * only. Every part goes through its own checks, as if somebody had typed it.
 */
import type { NewCompanyKind } from "../platform/companyRules";
import { runAsCompany } from "../platform/companyContext";
import { readFeatures } from "../platform/featureStore";
import { isObject } from "../platform/inputs";
import { EXCHANGE } from "./exchange";
import {
  areaName,
  type HistoryArea,
  historyArea,
  isOtherArea,
  OTHER_AREA_KEYS,
} from "./history";
import type { ChangedPerson } from "./rolePeople";
import { compareArea, replaceArea, type SetupActor } from "./saveSetup";
import {
  newPackage,
  type PackagePart,
  readPackage,
  type SetupPackage,
} from "./setupPackage";
import { SETUP_PART_KEYS, SETUP_PARTS } from "./setupParts";
import { loadSetup, readStoredSetup } from "./setupStore";

/** Functions first: the others hang on their switches. */
const PACKAGE_AREAS: readonly HistoryArea[] = [
  ...OTHER_AREA_KEYS.filter((area) => historyArea(area).inPackage),
  ...SETUP_PART_KEYS.filter((part) => SETUP_PARTS[part].inPackage),
];

const readArea = async (area: HistoryArea): Promise<unknown> =>
  isOtherArea(area)
    ? historyArea(area).read()
    : (await readStoredSetup(area)).value;

/** Everything that is switched on here and may leave the company. */
export async function makePackage(name: string): Promise<SetupPackage> {
  const states = await readFeatures();
  const areas: Record<string, unknown> = {};
  for (const area of PACKAGE_AREAS) {
    const feature = isOtherArea(area) ? null : SETUP_PARTS[area].feature;
    if (feature && !states[feature].active) continue;
    const value = await readArea(area);
    areas[area] = EXCHANGE[area]?.out?.(value) ?? value;
  }
  return newPackage(name, areas);
}

export interface AppliedPart extends PackagePart {
  area: HistoryArea;
  people?: ChangedPerson[];
}

const NOT_OPEN =
  "Diese Funktion ist hier ausgeschaltet oder nicht in Ihrem Abo.";

/** Would the function of this part be on, with the switches of the package? */
async function opensWith(
  area: HistoryArea,
  switches: unknown,
  isTry: boolean
): Promise<boolean> {
  const feature = isOtherArea(area) ? null : SETUP_PARTS[area].feature;
  if (!feature) return true;
  const state = (await readFeatures())[feature];
  if (state.active) return true;
  const incoming = isObject(switches) ? switches[feature] : null;
  return isTry && !state.blocked && isObject(incoming) && incoming.on === true;
}

/**
 * Puts a package in, or only says what it would change. Nothing that is
 * there gets lost, see exchange.ts. `areas`: only these parts.
 */
export async function applyPackage(
  { areas: values }: SetupPackage,
  actor: SetupActor,
  { areas, isTry = false }: { areas?: readonly string[]; isTry?: boolean } = {}
): Promise<AppliedPart[]> {
  const parts: AppliedPart[] = [];
  const switches =
    !areas || areas.includes("features") ? values.features : null;
  for (const area of PACKAGE_AREAS) {
    if (!(area in values) || (areas && !areas.includes(area))) continue;
    const name = areaName(area);
    if (!(await opensWith(area, switches, isTry))) {
      parts.push({ area, name, changes: [], problem: NOT_OPEN });
      continue;
    }
    const incoming = isOtherArea(area)
      ? values[area]
      : SETUP_PARTS[area].read(values[area]);
    const next =
      EXCHANGE[area]?.into?.(await readArea(area), incoming) ?? incoming;
    const answer = await (isTry ? compareArea : replaceArea)(area, next, actor);
    parts.push(
      "errors" in answer
        ? {
            area,
            name,
            changes: [],
            problem: Object.values(answer.errors).find(Boolean) ?? "",
          }
        : { area, name, ...answer }
    );
  }
  return parts;
}

/**
 * What the operator gives a new company to begin with. Called right after it
 * was created, in the frame of the operator; if something does not fit, the
 * company is there all the same and starts with the standards.
 */
export async function applyStarter({
  id,
  kind,
}: {
  id: string;
  kind: string;
}): Promise<void> {
  try {
    const starters = await loadSetup("starter");
    const starter = readPackage(starters[kind as NewCompanyKind]);
    if (!starter) return;
    const parts = await runAsCompany(id, () =>
      applyPackage(starter, { dbUserId: null, accessRights: ["all:*"] })
    );
    for (const { area, problem } of parts) {
      if (problem) console.warn("STARTER_PART_SKIPPED", id, area, problem);
    }
  } catch (error) {
    console.error("STARTER_NOT_APPLIED", id, error);
  }
}
