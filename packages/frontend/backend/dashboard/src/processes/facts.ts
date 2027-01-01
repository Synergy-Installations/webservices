/** What a run has to know about its project, as it is right now. Server only. */
import { loadValues } from "../builder/customValueStore";
import { pastEvents } from "../builder/pastEvents";
import { loadRuleProject } from "../builder/ruleFacts";
import { allApply, type RuleCondition } from "../builder/rules";
import { loadSetup } from "../builder/setupStore";
import { readValue } from "../builder/customFields";
import Booking from "../db/models/booking";
import ProjectClosing from "../db/models/projectClosing";
import Submit from "../db/models/submit";
import type { EventName } from "../platform/eventNames";
import { isDayKey } from "../platform/inputs";
import { isComplete, isOpen } from "../requests/request";
import { isSomethingMissing } from "../requests/missing";
import { requestsOf } from "../requests/requestStore";
import { activeBookings } from "../scheduling/bookingState";
import type { WaitUntil } from "./blocks";
import { isExtraCondition, type PathCondition } from "./blocks";
import type { RunFacts } from "./run";

/** Null: the project is gone. */
export async function projectState(
  submitId: string
): Promise<{ isClosed: boolean; isSample: boolean } | null> {
  const [submit, closing] = await Promise.all([
    Submit.findById(submitId, "isSample").lean<{ isSample?: boolean }>(),
    ProjectClosing.exists({ submitId, closedAt: { $ne: null } }),
  ]);
  return submit && { isClosed: !!closing, isSample: !!submit.isSample };
}

const sameText = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export async function conditionsApply(
  conditions: readonly PathCondition[],
  submitId: string | null,
  facts: Pick<RunFacts, "results" | "event" | "inputs">
): Promise<boolean> {
  const ofRules = conditions.filter(
    (condition): condition is RuleCondition => !isExtraCondition(condition)
  );
  if (ofRules.length) {
    const project = submitId
      ? await loadRuleProject(submitId, [{ conditions: ofRules }])
      : null;
    if (!project || !allApply({ conditions: ofRules }, project.facts)) {
      return false;
    }
  }
  for (const condition of conditions) {
    if (!isExtraCondition(condition)) continue;
    const applies = await (async () => {
      switch (condition.kind) {
        case "result":
          return facts.results[condition.blockId] === condition.option;
        case "happened":
          return facts.event === condition.event;
        case "missing":
          return submitId ? isSomethingMissing(submitId) : false;
        case "input":
          return sameText(facts.inputs[condition.key] ?? "", condition.text);
      }
    })();
    if (applies !== condition.is) return false;
  }
  return true;
}

/** Nothing required is open any more, also if nothing was asked for. */
export const isAllThere = async (submitId: string): Promise<boolean> =>
  !(await requestsOf(submitId)).some(
    ({ state, isRequired }) => isRequired && isOpen(state)
  );

/** The first of these that happened in the project since then. */
export async function happenedSince(
  events: readonly EventName[],
  submitId: string,
  since: Date,
  now: Date
): Promise<EventName | null> {
  // A little more: what happens right now counts, too.
  const span = { from: since, to: new Date(now.getTime() + 60_000) };
  const found = await Promise.all(
    events.map(async (name) => {
      if (name === "requestsComplete") {
        // That it was the last one is noted nowhere; it shows.
        const requests = await requestsOf(submitId);
        const at = Math.max(
          0,
          ...requests.flatMap(({ history }) =>
            history.map((entry) => new Date(entry.at).getTime())
          )
        );
        return isComplete(requests) && at >= since.getTime()
          ? { name, at }
          : null;
      }
      const first = (await pastEvents(name, span)).find(
        (event) => event.submitId === submitId
      );
      return first ? { name, at: first.at.getTime() } : null;
    })
  );
  return (
    found.flatMap((entry) => entry ?? []).sort((a, b) => a.at - b.at)[0]
      ?.name ?? null
  );
}

/** The day a „Warten“ counts from; null: nobody knows it yet. */
export async function dayOf(
  until: WaitUntil,
  submitId: string | null
): Promise<string | null> {
  if (until.kind !== "date" || until.of === "day" || !submitId) return null;
  if (until.of === "booking") {
    const booking = await Booking.findOne(
      { inquiryId: submitId, ...activeBookings() },
      "startDate endDate"
    ).lean<{ startDate: string; endDate?: string }>();
    // „3 Tage nach dem Montagetermin“: after its last day.
    return (
      (until.offset > 0 ? booking?.endDate : booking?.startDate) ??
      booking?.startDate ??
      null
    );
  }
  const [{ fields }, values] = await Promise.all([
    loadSetup("customFields"),
    loadValues("project", submitId),
  ]);
  const field = fields.find(({ id }) => id === until.fieldId);
  const value = field && readValue(field, values[field.id]);
  return isDayKey(value) ? value : null;
}
