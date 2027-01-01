/** What the server asks about „Leistungen“. Server only. */
import { answersByKey } from "../builder/answerValues";
import { loadValues } from "../builder/customValueStore";
import { loadSetup } from "../builder/setupStore";
import type { ProjectValues } from "../builder/valueConditions";
import SubmitModel from "../db/models/submit";
import { isFeatureOn } from "../platform/featureStore";
import { submitScopeOf } from "../templates/templateMatching";
import { standardOf } from "../templates/templateList";
import { loadTemplates } from "../templates/templateStore";
import type { Service, ServiceSetup } from "./definition";
import type { StepText } from "../templates/stepTexts";
import {
  measureOf,
  measureText,
  serviceKeysOf,
  servicesOf,
  textForServices,
} from "./ofProject";
import { buildServiceSteps, type ServiceStep } from "./steps";

/** All of them, also those switched off; [] while the function is off. */
export async function loadServices(): Promise<Service[]> {
  return (await isFeatureOn("services"))
    ? (await loadSetup("services")).services
    : [];
}

/**
 * What somebody chose for this project, as it is set up now. [] without a
 * choice: then everything stays as it is without „Leistungen“.
 */
export async function chosenServices(
  submit: { services?: unknown } | null | undefined
): Promise<Service[]> {
  const keys = servicesOf(submit).map(({ key }) => key);
  if (!keys.length) return [];
  return (await loadServices()).filter(({ key }) => keys.includes(key));
}

/** „Innengeräte: 3 Stück“, for everything that says what a project is. */
export interface MeasureLine {
  label: string;
  text: string;
}

/**
 * The „Kennzahl“ of every chosen service that is known. What the
 * questionnaire asks for itself („Leistung: 9,8 kWp“) stands there anyway.
 */
export async function measuresOfProject(
  submit: ProjectOfServices
): Promise<MeasureLine[]> {
  const services = (await chosenServices(submit)).filter(
    ({ measure }) => measure.from === "answer" || measure.from === "field"
  );
  if (!services.length) return [];
  const values = await valuesOfProject(submit);
  return services.flatMap((service) => {
    const measured = measureOf(service, submit, values);
    const text = measured ? measureText(measured) : "";
    return measured && text
      ? [{ label: measured.label || service.name, text }]
      : [];
  });
}

/**
 * „Wallbox, Anzahl: 2 Stück“ for the appointments of these projects, which
 * otherwise say how many kWp it is. Null where that is right: Photovoltaik is
 * part of it, or nobody has chosen anything.
 */
export async function sizesOfProjects(
  ids: readonly unknown[]
): Promise<(id: unknown) => string | null> {
  const sizes = new Map<string, string>();
  const services = ids.length ? await loadServices() : [];
  if (services.length) {
    const plants = services
      .filter(({ key, origin }) => key === "pv" || origin === "pv")
      .map(({ key }) => key);
    const projects = await SubmitModel.find(
      { _id: { $in: ids }, "services.0": { $exists: true } },
      SERVICE_FIELDS
    ).lean<ProjectOfServices[]>();
    for (const project of projects) {
      const chosen = servicesOf(project);
      if (chosen.some(({ key }) => plants.includes(key))) continue;
      const measures = await measuresOfProject(project);
      sizes.set(
        String(project._id),
        [
          ...chosen.map(({ name }) => name),
          ...measures.map(({ label, text }) => `${label}: ${text}`),
        ].join(", ")
      );
    }
  }
  return (id) => sizes.get(String(id)) ?? null;
}

/**
 * The text of a step as the customer of this project reads it: with the
 * words of its services, where somebody wrote some.
 */
export async function projectStepText(
  submit: { services?: unknown } | null | undefined,
  text: StepText,
  stepServices?: readonly string[]
): Promise<StepText> {
  const services = await chosenServices(submit);
  return services.length ? textForServices(text, services, stepServices) : text;
}

export interface ProjectOfServices {
  _id: unknown;
  data?: unknown;
  manual?: unknown;
  services?: unknown;
}
/** What of a project has to be read for these questions. */
export const SERVICE_FIELDS = "data manual services";

/** Everything a condition of a service or a Vorlage can ask about. */
export async function valuesOfProject(
  submit: ProjectOfServices
): Promise<ProjectValues> {
  const [fields, services] = await Promise.all([
    isFeatureOn("ownFields").then((isOn) =>
      isOn ? loadValues("project", String(submit._id)) : {}
    ),
    loadSetup("services"),
  ]);
  return {
    answer: answersByKey(submit),
    field: fields,
    service: { service: serviceKeysOf(submit, services.services) },
  };
}

/** The steps a project with these services can have. */
export async function stepsForProject(
  submit: ProjectOfServices,
  services: readonly Service[]
): Promise<ServiceStep[]> {
  const [templates, values] = await Promise.all([
    loadTemplates(),
    valuesOfProject({
      ...submit,
      services: services.map(({ key, name }) => ({ key, name })),
    }),
  ]);
  return buildServiceSteps({
    services,
    templates,
    standard: standardOf(templates),
    scope: submitScopeOf(submit),
    values,
  });
}

/** How many projects have each of these services, by its key. */
export async function projectsPerService(
  keys: readonly string[]
): Promise<Record<string, number>> {
  const counted = await Promise.all(
    keys.map(
      async (key) =>
        [
          key,
          await SubmitModel.countDocuments({ "services.key": key }),
        ] as const
    )
  );
  return Object.fromEntries(counted);
}

/** Errors for services that would go although projects have them. */
export async function usedServices(
  before: ServiceSetup,
  after: ServiceSetup
): Promise<Record<string, string> | null> {
  const gone = before.services.filter(
    ({ key }) => !after.services.some((service) => service.key === key)
  );
  if (!gone.length) return null;
  const used = await projectsPerService(gone.map(({ key }) => key));
  const errors = gone.flatMap(({ key, name }): [string, string][] =>
    used[key]
      ? [
          [
            "services",
            used[key] === 1
              ? `„${name}“ gehört zu einem Projekt. Schalten Sie die Leistung aus, statt sie zu löschen.`
              : `„${name}“ gehört zu ${used[key]} Projekten. Schalten Sie die Leistung aus, statt sie zu löschen.`,
          ],
        ]
      : []
  );
  return errors.length ? Object.fromEntries(errors) : null;
}
