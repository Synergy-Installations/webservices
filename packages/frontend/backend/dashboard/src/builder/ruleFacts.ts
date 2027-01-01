/** What a rule needs to know about a project, as it is right now. Server only. */
import { toObjectIdString } from "../auth/submitInput";
import { submitHeading } from "../auth/invitations";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import { offerTotals } from "../offers/lines";
import { newestVersions } from "../offers/offerSummary";
import { offersOfSubmit } from "../offers/offerStore";
import { extractSubmitFields } from "../scheduling/submitFields";
import { isPlant, serviceKeysOf, servicesOf } from "../services/ofProject";
import { loadServices } from "../services/serviceStore";
import { submitSourceOf } from "../submits/submitSources";
import { loadValues } from "./customValueStore";
import type { ConditionKind, Rule, RuleFacts } from "./rules";

export interface RuleProject {
  submitId: string;
  /** „Titel – Name“ */
  heading: string;
  customerName: string;
  customerAddress: string | null;
  currentStepId: string | null;
  members: { userUid?: unknown; userAuthId?: string; rights?: string[] }[];
  facts: RuleFacts;
}

const needs = (rules: readonly Pick<Rule, "conditions">[]) =>
  new Set<ConditionKind>(
    rules.flatMap(({ conditions }) => conditions.map(({ kind }) => kind))
  );

/**
 * Null: the project is gone. Offers and own fields are only read if one of
 * the rules asks for them.
 */
export async function loadRuleProject(
  submitId: string,
  rules: readonly Pick<Rule, "conditions">[]
): Promise<RuleProject | null> {
  const submit = await Submit.findById(
    submitId,
    "title data manual source services emailAddress members currentStepId"
  ).lean<{
    _id: unknown;
    title?: string;
    data?: unknown;
    manual?: unknown;
    source?: unknown;
    services?: unknown;
    emailAddress?: string;
    members?: RuleProject["members"];
    currentStepId?: unknown;
  }>();
  if (!submit) return null;
  const asked = needs(rules);
  const currentStepId = submit.currentStepId
    ? String(submit.currentStepId)
    : null;
  const [step, offers, values, services] = await Promise.all([
    currentStepId
      ? Step.findOne({ _id: currentStepId, submitId }, "title").lean<{
          title?: string;
        }>()
      : null,
    asked.has("amount") || asked.has("offerAnswered")
      ? offersOfSubmit(submitId)
      : [],
    asked.has("field") ? loadValues("project", submitId) : {},
    asked.has("service") || (asked.has("power") && servicesOf(submit).length)
      ? loadServices()
      : [],
  ]);
  const offer = newestVersions(offers)
    .filter(({ release }) => release.state !== "withdrawn")
    .sort((a, b) => String(b._id).localeCompare(String(a._id)))[0];
  const serviceKeys = serviceKeysOf(submit, services);
  // A Wallbox with 11 kW is no plant: then there are no kWp to ask for.
  const isOther =
    servicesOf(submit).length > 0 &&
    services.length > 0 &&
    !services.some(
      (service) => isPlant(service) && serviceKeys.includes(service.key)
    );
  const kWp = isOther ? 0 : extractSubmitFields(submit).kWp;
  return {
    submitId,
    heading: submitHeading(submit),
    // Not the title of the Anfrage, which stands in for a missing name.
    customerName: extractSubmitFields({ ...submit, title: "" }).customerName,
    customerAddress: submit.emailAddress?.trim() || null,
    currentStepId,
    members: submit.members ?? [],
    facts: {
      source: submitSourceOf(submit),
      stepTitle: step?.title ?? "",
      serviceKeys,
      kWp,
      amountCents: offer
        ? offerTotals(offer.content.lines, offer.content.tax).grossCents
        : null,
      offerAnswered: !!offer?.answer,
      personIds: (submit.members ?? []).flatMap(
        ({ userUid }) => toObjectIdString(userUid) ?? []
      ),
      values,
    },
  };
}
