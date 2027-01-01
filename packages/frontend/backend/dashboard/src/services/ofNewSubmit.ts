/** Which services a new Anfrage is about, by where it comes from. Pure. */
import { plainAnswersOfData } from "../forms/submitData";
import type { SubmitSource } from "../submits/submitSources";
import type { Service } from "./definition";
import { asSubmitServices, type SubmitService } from "./ofProject";
import type { ShippedKey } from "./shipped";

/**
 * Key of the question „Was brauchen Sie?“ in a common questionnaire; its
 * options have the keys of the services (services/combineForms.ts).
 */
export const SERVICE_QUESTION = "leistungen";

/** What these sources are always about. */
const BY_SOURCE: Partial<Record<SubmitSource, ShippedKey>> = {
  funnel: "pv",
  "pv-configurator": "pv",
  "adviser-heat-pump": "waermepumpe",
  "adviser-storage": "speicher",
};

const pickedServices = (data: unknown): readonly string[] => {
  const picked = plainAnswersOfData(data)[SERVICE_QUESTION];
  if (Array.isArray(picked)) return picked;
  return typeof picked === "string" ? [picked] : [];
};

/**
 * A common questionnaire is called „Was brauchen Sie?“; the Anfrage is better
 * named after the answer.
 */
export const titleForNewSubmit = (
  {
    source,
    data,
    title,
  }: { source: SubmitSource; data: unknown; title?: string | null },
  services: readonly SubmitService[]
): string | null | undefined =>
  source === "questionnaire" && services.length && pickedServices(data).length
    ? services.map(({ name }) => name).join(", ")
    : title;

export function servicesForNewSubmit(
  input: {
    source: SubmitSource;
    data: unknown;
    questionnaire?: { id: string } | null;
    /** Chosen by the office. */
    serviceKeys?: readonly string[];
  },
  services: readonly Service[]
): SubmitService[] {
  const offered = services.filter(({ isOn }) => isOn);
  const known = (keys: readonly string[]) =>
    asSubmitServices(
      // In the order of the list, whatever was clicked first.
      offered.map(({ key }) => key).filter((key) => keys.includes(key)),
      offered
    );
  if (input.serviceKeys) return known(input.serviceKeys);
  if (input.source === "questionnaire") {
    const chosen = known(pickedServices(input.data));
    if (chosen.length) return chosen;
    // With more than one service behind it, the office chooses.
    const linked = offered.filter(
      ({ questionnaire }) =>
        !!questionnaire.formId &&
        questionnaire.formId === input.questionnaire?.id
    );
    return linked.length === 1 ? known([linked[0].key]) : [];
  }
  const shipped = BY_SOURCE[input.source];
  const service =
    shipped &&
    (offered.find(({ key }) => key === shipped) ??
      offered.find(({ origin }) => origin === shipped));
  return service ? known([service.key]) : [];
}
