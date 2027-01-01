/**
 * What has to be done for an Anfrage and how long it takes: by the
 * questionnaire as ever, and by its „Leistungen“. One place for everybody who
 * looks for free days or books them, so that both always agree. Server only.
 */
import { isFeatureOn } from "../platform/featureStore";
import { tradeTitle } from "../services/capabilities";
import type { Service } from "../services/definition";
import {
  capabilitiesOf,
  durationOf,
  isPlant,
  measureOf,
  measureText,
} from "../services/ofProject";
import {
  chosenServices,
  type ProjectOfServices,
  valuesOfProject,
} from "../services/serviceStore";
import { extractRequirements, type Requirements } from "./capabilities";
import {
  type DurationOption,
  durationOptions,
  durationParts,
  type DurationSurcharges,
  type ServiceEffort,
  type WorkEffort,
  type WorkFactor,
  type WorkFacts,
} from "./duration";
import type { SplitService } from "./splitAppointments";
import { extractWorkFacts } from "./submitFields";

export interface ProjectWork {
  requirements: Requirements;
  facts: WorkFacts;
  /** Null: everything goes by the size of the plant, as ever. */
  services: ServiceEffort | null;
  /** A plant is part of it, so its size in kWp is needed. */
  hasPlant: boolean;
  /** Those this appointment is about; [] while nobody has chosen any. */
  parts: SplitService[];
  /** „Heizlast“: what is still missing for the other services. */
  missing: string[];
  /** Surcharges that mean nothing here, or would count a service twice. */
  unfit: WorkFactor[];
}

/** They are about the roof, or about what belongs to a plant. */
const ONLY_WITH_PLANT: readonly WorkFactor[] = [
  "roof",
  "steepRoof",
  "storage",
  "wallbox",
];

const NO_FACTS: WorkFacts = {
  roofTypes: [],
  tilt: null,
  height: null,
  hasStorage: false,
  hasWallbox: false,
};

/**
 * The names stand with the keys: a Montagetermin keeps them, whatever is
 * changed later.
 */
function requirementsOf(
  plant: Requirements,
  services: readonly Service[]
): Requirements {
  const own = capabilitiesOf(services);
  const labels = { ...plant.labels };
  for (const key of own) {
    const title = tradeTitle(key);
    if (title) labels[key] ??= title;
  }
  return {
    keys: Array.from(new Set([...plant.keys, ...own])).sort(),
    labels,
  };
}

export async function projectWork(
  submit: ProjectOfServices,
  /** Only these of its services: one of several appointments. */
  only?: readonly string[] | null
): Promise<ProjectWork> {
  const chosen = await chosenServices(submit);
  const some = only?.length
    ? chosen.filter(({ key }) => only.includes(key))
    : chosen;
  const services = some.length ? some : chosen;
  const plants = services.filter(isPlant);
  const hasPlant = !services.length || plants.length > 0;
  const plantNeeds = hasPlant
    ? extractRequirements(submit.data)
    : { keys: [], labels: {} };
  const facts = hasPlant ? extractWorkFacts(submit) : NO_FACTS;
  if (!services.length) {
    return {
      requirements: plantNeeds,
      facts,
      services: null,
      hasPlant,
      parts: [],
      missing: [],
      unfit: [],
    };
  }

  const values = await valuesOfProject(submit);
  const missing: string[] = [];
  const work = services.flatMap((service): ServiceEffort["work"] => {
    const measured = measureOf(service, submit, values);
    const time = durationOf(service, measured?.value ?? null);
    // Without own hours the rules of the calendar count, by kWp.
    if (isPlant(service) && !time) return [];
    const lacks = time?.isGuess ? measured?.label || service.name : "";
    if (lacks) missing.push(lacks);
    return [
      {
        key: service.key,
        name: service.name,
        size: measured ? measureText(measured) : "",
        hours: time?.hours ?? 0,
        ...(lacks ? { missing: lacks } : {}),
      },
    ];
  });
  const isIn = (origin: string) =>
    services.some((service) => [service.key, service.origin].includes(origin));
  return {
    requirements: requirementsOf(plantNeeds, services),
    facts: {
      ...facts,
      // They have hours of their own, and count only once.
      hasStorage: facts.hasStorage && !isIn("speicher"),
      hasWallbox: facts.hasWallbox && !isIn("wallbox"),
    },
    services: work.length
      ? {
          hasPlant: plants.some((plant) =>
            work.every(({ key }) => key !== plant.key)
          ),
          work,
        }
      : null,
    hasPlant,
    parts: services.map((service) => ({
      key: service.key,
      name: service.name,
      capabilities: isPlant(service)
        ? Array.from(new Set([...plantNeeds.keys, ...service.capabilities]))
        : service.capabilities,
    })),
    missing,
    unfit: [
      ...(hasPlant ? [] : ONLY_WITH_PLANT),
      ...(isIn("speicher") ? (["storage"] as const) : []),
      ...(isIn("wallbox") ? (["wallbox"] as const) : []),
    ],
  };
}

/** The surcharges to choose from; [] while the function is off. */
export const effortOptions = async (
  { facts, unfit }: Pick<ProjectWork, "facts" | "unfit">,
  surcharges: DurationSurcharges
): Promise<DurationOption[] | null> =>
  (await isFeatureOn("complexityDuration"))
    ? durationOptions(facts, surcharges).filter(
        ({ factor }) => !unfit.includes(factor)
      )
    : null;

/** Null: only the size of the plant counts. */
export const effortOf = (
  { services }: Pick<ProjectWork, "services">,
  options: readonly DurationOption[] | null,
  chosen: {
    factors?: readonly WorkFactor[] | null;
    fixedDays?: number | null;
  } = {}
): WorkEffort | null =>
  options || services
    ? {
        parts: options ? durationParts(options, chosen.factors) : [],
        fixedDays: (options && chosen.fixedDays) ?? null,
        ...(services ? { services } : {}),
      }
    : null;
