/**
 * What an „Ablauf“ does besides the actions of „Regeln“, used by its blocks,
 * by its assistant and by the cards of the office. Server only.
 */
import {
  type ActionContext,
  type ActionResult,
  done,
  failed,
  NO_PROJECT,
} from "../builder/ruleActions";
import { companyValues } from "../builder/ownText";
import { announce } from "../daily/notify";
import { FREE_TASK_LIMITS } from "../daily/tasks";
import { createTask } from "../daily/taskStore";
import OfferModel from "../db/models/offer";
import { addDays } from "../orders/stepDue";
import { newOfferContent, submitForOffer } from "../offers/newDraft";
import { offerName } from "../offers/offer";
import { createOffer } from "../offers/offerStore";
import { startCalculation } from "../offers/startCalculation";
import { recordChanges } from "../platform/auditStore";
import { isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import {
  proposedDeadline,
  readRequest,
  REQUEST_LIMITS,
  type RequestInput,
} from "../requests/request";
import { missingFor } from "../requests/missing";
import { tellAsked } from "../requests/requestNotices";
import { createRequests } from "../requests/requestStore";
import { fillLine } from "../builder/textFormat";
import { valuesOf } from "../builder/ruleActions";
import { mayTakePart } from "./people";

const NO_REQUESTS = failed("„Fehlendes anfordern“ ist ausgeschaltet.");

/** Asks and tells them once for everything. */
async function ask(
  submitId: string,
  wanted: readonly RequestInput[],
  byUserId: string | null
): Promise<ActionResult> {
  const made = await createRequests(submitId, wanted, byUserId);
  if (!made.length) return done("Das war schon angefordert.");
  const { people } = await tellAsked(made, "asked");
  const what =
    made.length === 1
      ? "1 Sache angefordert."
      : `${made.length} Sachen angefordert.`;
  return done(
    people ? what : `${what} Es gibt aber niemanden, der es gleich erfährt.`,
    { kind: "requests", ids: made.map(({ _id }) => _id) }
  );
}

/** All that is missing, or only `keys` of it. */
export async function requestMissing(
  {
    to,
    days,
    keys,
  }: { to?: "customer" | "crew"; days: number; keys?: string[] },
  { project, origin }: ActionContext,
  byUserId: string | null = null
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  if (!(await isFeatureOn("customerRequests"))) return NO_REQUESTS;
  const missing = ((await missingFor(project.submitId)) ?? []).filter(
    ({ key, request, known }) =>
      // What the questionnaire brought along nobody has to send again.
      !known && (!to || request.to === to) && (!keys || keys.includes(key))
  );
  if (!missing.length) return done("Es fehlt nichts.");
  const dueDate = proposedDeadline(todayInVienna(), days);
  return ask(
    project.submitId,
    missing
      .slice(0, REQUEST_LIMITS.atOnce)
      .map(({ request }) =>
        readRequest({ ...request, dueDate, origin: origin.asks ?? "process" })
      ),
    byUserId
  );
}

/** One thing in the words of whoever asks. */
export async function requestThis(
  input: Partial<Omit<RequestInput, "dueDate" | "origin" | "originKey">> & {
    title: string;
  },
  days: number,
  { project, origin }: ActionContext,
  byUserId: string | null = null
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  if (!(await isFeatureOn("customerRequests"))) return NO_REQUESTS;
  return ask(
    project.submitId,
    [
      readRequest({
        ...input,
        dueDate: proposedDeadline(todayInVienna(), days),
        origin: origin.asks ?? "process",
        originKey: `${origin.key}:${input.title}`,
      }),
    ],
    byUserId
  );
}

export async function makeTask(
  {
    title,
    note,
    personId,
    days,
  }: { title: string; note: string; personId: string; days: number },
  { project, origin, values }: ActionContext,
  id: string
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  if (!(await isFeatureOn("allTasks"))) {
    return failed("„Alle Aufgaben“ ist ausgeschaltet.");
  }
  const { submitId } = project;
  if (personId && !(await mayTakePart(personId, submitId))) {
    return failed("Die Person kann dieses Projekt nicht öffnen.");
  }
  const all = {
    ...values,
    ...(await companyValues()),
    ...valuesOf(project),
  };
  const input = {
    title: fillLine(title, all).slice(0, FREE_TASK_LIMITS.title),
    note: fillText(note, all).slice(0, FREE_TASK_LIMITS.note),
    submitId,
    assigneeId: personId || null,
    dueDate: days > 0 ? addDays(todayInVienna(), days) : null,
    repeat: null,
  };
  const taskId = await createTask(input, origin.actor.dbUserId, {}, id);
  if (personId && personId !== origin.actor.dbUserId) {
    await announce({
      to: [personId],
      notices: [
        {
          occasion: "taskAssigned",
          text: `Für Sie: ${input.title}`,
          path: `/dashboard/aufgaben?aufgabe=${taskId}`,
          submitId,
          key: `task:${taskId}`,
        },
      ],
    }).catch((error) => console.error("TASK_NOT_TOLD", error));
  }
  return done("Aufgabe angelegt.", { kind: "task", taskId });
}

/** Line by line, so that a note keeps its paragraphs. */
const fillText = (text: string, values: Record<string, unknown>): string =>
  text
    .split("\n")
    .map((line) => fillLine(line, values as never))
    .join("\n");

/** A draft from the calculation; nobody but a person releases it. */
export async function makeOfferDraft(
  { project, origin }: ActionContext,
  id: string
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  if (!(await isFeatureOn("offers"))) {
    return failed("Angebote sind ausgeschaltet.");
  }
  const { submitId } = project;
  const isThere = await OfferModel.exists({
    submitId,
    "release.state": "draft",
  });
  if (isThere) return done("Einen Entwurf für das Angebot gibt es schon.");
  const submit = await submitForOffer(submitId);
  if (!submit) return NO_PROJECT;
  const offer = await createOffer(
    submitId,
    await newOfferContent(submit, await startCalculation(submit)),
    { kind: "service", name: origin.words },
    id
  );
  await recordChanges(
    origin.actor,
    { entityType: "offer", entityId: offer._id, submitId },
    "create",
    "value",
    [{ key: "Angebot", before: null, after: "Entwurf angelegt" }],
    offerName(offer)
  );
  return done("Entwurf für das Angebot angelegt.");
}
