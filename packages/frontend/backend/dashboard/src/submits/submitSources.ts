/**
 * Where an Anfrage came from, and the configurators that can be part of
 * one — pure, no database.
 *
 * Every Anfrage has the same core whatever its source: title, e-mail
 * address, members, steps and `data`, the questionnaire of the website
 * (filters, step templates, the contact card and the form to edit read it).
 * A configurator keeps its own result in one form of that questionnaire, so
 * the PV-Konfigurator stores its plan the same way on its own page and
 * inside the Funnel.
 *
 * A new configurator (e.g. a heat pump) needs: a source here, an entry in
 * CONFIGURATORS, and a card in the dashboard (answers/configuratorViews).
 */
import { type AdviserRequest, parseAdviserRequest } from "../adviser/result";
import { ADVISER_SELECTED_KEY, adviserFormUid } from "../adviser/submitForm";
import type { AdviserProduct } from "../adviser/topics";
import { PV_PLAN_FORM } from "../pvConfigurator/answers";
import { parsePvPlan, type PvPlan } from "../pvConfigurator/plan";

export const SUBMIT_SOURCES = [
  "funnel",
  "pv-configurator",
  "questionnaire",
  "manual",
  "adviser-heat-pump",
  "adviser-storage",
  "adviser-renovation",
  "adviser-tariff",
  "assistant",
] as const;
export type SubmitSource = (typeof SUBMIT_SOURCES)[number];

/** For the office: where the Anfrage came from. */
export const SUBMIT_SOURCE_LABELS: Record<SubmitSource, string> = {
  funnel: "Fragebogen",
  "pv-configurator": "PV-Konfigurator",
  questionnaire: "Eigener Fragebogen",
  manual: "Vom Büro aufgenommen",
  "adviser-heat-pump": "Energieberater (Wärmepumpe)",
  "adviser-storage": "Energieberater (Stromspeicher)",
  "adviser-renovation": "Energieberater (Sanierung)",
  "adviser-tariff": "Energieberater (Stromtarif)",
  assistant: "Assistent",
};

export const isSubmitSource = (value: unknown): value is SubmitSource =>
  typeof value === "string" &&
  (SUBMIT_SOURCES as readonly string[]).includes(value);

/**
 * The source of an Anfrage. Anfragen from before `source` existed: entered
 * by hand if they have `manual`, else from the Funnel (the PV-Konfigurator
 * stores it from the start).
 */
export function submitSourceOf(submit: unknown): SubmitSource {
  const record = (submit ?? {}) as { source?: unknown; manual?: unknown };
  if (isSubmitSource(record.source)) return record.source;
  return record.manual ? "manual" : "funnel";
}

/** For the office; an own questionnaire by its name. */
export function submitSourceLabel(submit: unknown): string {
  const source = submitSourceOf(submit);
  const { questionnaire } = (submit ?? {}) as {
    questionnaire?: { name?: unknown } | null;
  };
  return (
    (source === "questionnaire" &&
      typeof questionnaire?.name === "string" &&
      questionnaire.name.trim()) ||
    SUBMIT_SOURCE_LABELS[source]
  );
}

/** What each configurator stores. */
export interface ConfiguratorPayloads extends Record<
  `adviser-${AdviserProduct}`,
  AdviserRequest
> {
  pv: PvPlan;
}
export type ConfiguratorKind = keyof ConfiguratorPayloads;

interface Configurator<K extends ConfiguratorKind> {
  /** The form of the questionnaire that holds the result. */
  formUid: string;
  /** The key in `form.selected` under which the result is kept. */
  selectedKey: string;
  /** Checks what comes from outside; null if it is no valid result. */
  parse: (value: unknown) => ConfiguratorPayloads[K] | null;
  /** The source of an Anfrage sent on the configurator's own page. */
  source: SubmitSource;
  label: string;
}

/** One product of the Berater on the website. */
const adviser = <P extends AdviserProduct>(product: P) => {
  const source = `adviser-${product}` as const;
  return {
    formUid: adviserFormUid(product),
    selectedKey: ADVISER_SELECTED_KEY,
    parse: (value: unknown) => {
      const request = parseAdviserRequest(value);
      return request?.product === product ? request : null;
    },
    source,
    label: SUBMIT_SOURCE_LABELS[source],
  };
};

export const CONFIGURATORS: { [K in ConfiguratorKind]: Configurator<K> } = {
  pv: {
    formUid: PV_PLAN_FORM,
    selectedKey: "pvPlan",
    parse: parsePvPlan,
    source: "pv-configurator",
    label: "PV-Konfigurator",
  },
  "adviser-heat-pump": adviser("heat-pump"),
  "adviser-storage": adviser("storage"),
  "adviser-renovation": adviser("renovation"),
  "adviser-tariff": adviser("tariff"),
};

const CONFIGURATOR_KINDS = Object.keys(CONFIGURATORS) as ConfiguratorKind[];

/** The configurator whose own page sends Anfragen of this source. */
export const configuratorOfSource = (
  source: SubmitSource
): ConfiguratorKind | null =>
  CONFIGURATOR_KINDS.find((kind) => CONFIGURATORS[kind].source === source) ??
  null;

/** The forms that hold a configurator's result (not an answer to read). */
export const configuratorFormUids = (): string[] =>
  CONFIGURATOR_KINDS.map((kind) => CONFIGURATORS[kind].formUid);

export type ConfiguratorPayload = {
  [K in ConfiguratorKind]: { kind: K; payload: ConfiguratorPayloads[K] };
}[ConfiguratorKind];

/** Every form of the questionnaire, wherever it is (Map or plain object). */
function formsOf(data: unknown): Record<string, any>[] {
  const values = (value: unknown): unknown[] =>
    value instanceof Map
      ? Array.from(value.values())
      : value && typeof value === "object"
        ? Object.values(value)
        : [];
  return values(data)
    .flatMap((question) => values((question as { form?: unknown })?.form))
    .filter(
      (form): form is Record<string, any> => !!form && typeof form === "object"
    );
}

/** The first form with this uid, null if there is none. */
export function findConfiguratorForm(
  data: unknown,
  kind: ConfiguratorKind
): Record<string, any> | null {
  const { formUid } = CONFIGURATORS[kind];
  return formsOf(data).find((form) => form.uid === formUid) ?? null;
}

/** The valid results of configurators in the questionnaire of an Anfrage. */
export function configuratorPayloadsOf(data: unknown): ConfiguratorPayload[] {
  const result: ConfiguratorPayload[] = [];
  for (const kind of CONFIGURATOR_KINDS) {
    const { selectedKey, parse } = CONFIGURATORS[kind];
    const payload = parse(
      findConfiguratorForm(data, kind)?.selected?.[selectedKey]
    );
    if (payload) result.push({ kind, payload } as ConfiguratorPayload);
  }
  return result;
}

/**
 * Puts the checked result into its form of the questionnaire, so what the
 * browser sent cannot differ from what the server checked. Changes `data`
 * in place; false if the questionnaire has no such form.
 */
export function storeConfiguratorPayload<K extends ConfiguratorKind>(
  data: unknown,
  kind: K,
  payload: ConfiguratorPayloads[K]
): boolean {
  const form = findConfiguratorForm(data, kind);
  if (!form) return false;
  form.selected = {
    ...(form.selected && typeof form.selected === "object"
      ? form.selected
      : {}),
    [CONFIGURATORS[kind].selectedKey]: payload,
  };
  return true;
}
