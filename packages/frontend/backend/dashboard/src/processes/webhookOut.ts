/**
 * Tells another program that an „Ablauf“ got somewhere: ids and the ticked
 * fields, signed, and nothing else. Server only.
 */
import { valueText } from "../builder/customFields";
import { loadValues } from "../builder/customValueStore";
import { loadRuleProject } from "../builder/ruleFacts";
import { type ActionResult, done, failed } from "../builder/ruleActions";
import { loadSetup } from "../builder/setupStore";
import Submit from "../db/models/submit";
import { isFeatureOn } from "../platform/featureStore";
import { AddressRefused, postPublic } from "../platform/publicAddress";
import { extractSubmitFields } from "../scheduling/submitFields";
import { servicesOf } from "../services/ofProject";
import type { ExtraAction, WebhookField } from "./blocks";
import { HOOK_HEADERS, mayHaveHooks, signatureFor } from "./hookSecret";
import { outSecret } from "./hookStore";

export type WebhookAction = Extract<ExtraAction, { kind: "webhook" }>;

/** Only what is ticked is read at all. */
export async function webhookValues(
  submitId: string,
  fields: readonly string[]
): Promise<Record<string, string | number | null>> {
  if (!fields.length) return {};
  const wants = (field: WebhookField) => fields.includes(field);
  const own = fields.filter((field) => field.startsWith("field:"));
  const [submit, project, setup, values] = await Promise.all([
    Submit.findById(submitId, "title data manual services emailAddress").lean<{
      title?: string;
      data?: unknown;
      manual?: unknown;
      services?: unknown;
      emailAddress?: string;
    }>(),
    loadRuleProject(submitId, [
      {
        conditions: wants("offer.amount")
          ? [{ kind: "amount", op: "min", cents: 0 }]
          : [],
      },
    ]),
    own.length ? loadSetup("customFields") : null,
    own.length
      ? loadValues("project", submitId)
      : ({} as Record<string, unknown>),
  ]);
  if (!submit || !project) return {};
  const answers = extractSubmitFields(submit);
  const known: Record<WebhookField, () => string | number | null> = {
    "project.title": () => project.heading,
    "customer.name": () => project.customerName || null,
    "customer.email": () => project.customerAddress,
    "customer.phone": () => answers.phone || null,
    "customer.address": () => answers.address || null,
    step: () => project.facts.stepTitle || null,
    services: () =>
      servicesOf(submit)
        .map(({ name }) => name)
        .join(", ") || null,
    power: () => project.facts.kWp || null,
    "offer.amount": () =>
      project.facts.amountCents === null
        ? null
        : project.facts.amountCents / 100,
  };
  return Object.fromEntries(
    fields.flatMap((key) => {
      if (key in known) return [[key, known[key as WebhookField]()]];
      const field = setup?.fields.find(
        ({ id, target, isRetired }) =>
          `field:${id}` === key && target === "project" && !isRetired
      );
      return field ? [[key, valueText(field, values[field.id]) || null]] : [];
    })
  );
}

export interface WebhookMessage {
  /** The same one again is the same message. */
  id: string;
  process: { id: string; name: string };
  submitId: string | null;
}

export async function webhookBody(
  action: WebhookAction,
  { id, process, submitId }: WebhookMessage,
  now: Date
): Promise<string> {
  return JSON.stringify({
    id,
    ablauf: process,
    zeitpunkt: now.toISOString(),
    projekt: submitId,
    felder: submitId ? await webhookValues(submitId, action.fields) : {},
  });
}

export async function sendWebhook(
  action: WebhookAction,
  message: WebhookMessage,
  { now = new Date(), post = postPublic } = {}
): Promise<ActionResult> {
  if (!(await isFeatureOn("processWebhooks"))) {
    return failed("„Andere Programme in Abläufen“ ist ausgeschaltet.");
  }
  const secret = mayHaveHooks() ? await outSecret(now) : null;
  if (!secret) {
    return failed("Für andere Programme gibt es noch keinen Schlüssel.");
  }
  const body = await webhookBody(action, message, now);
  try {
    const status = await post(action.url, body, {
      "content-type": "application/json; charset=utf-8",
      "user-agent": "Ablauf/1",
      [HOOK_HEADERS.id]: message.id,
      [HOOK_HEADERS.signature]: signatureFor(secret, body, now),
    });
    if (status >= 200 && status < 300) {
      return done("Das andere Programm ist verständigt.");
    }
    return {
      ok: false,
      text: `Das andere Programm hat mit ${status} geantwortet.`,
      // Its address or our message is wrong: again would be the same.
      ...(status >= 500 || status === 408 || status === 429
        ? { mayRetry: true as const }
        : {}),
    };
  } catch (error) {
    if (error instanceof AddressRefused) {
      return failed(
        "Diese Adresse ist nicht erlaubt: Sie führt in ein internes Netz."
      );
    }
    console.error("PROCESS_WEBHOOK_FAILED", message.id, error);
    return {
      ok: false,
      text: "Das andere Programm ist nicht erreichbar.",
      mayRetry: true,
    };
  }
}
