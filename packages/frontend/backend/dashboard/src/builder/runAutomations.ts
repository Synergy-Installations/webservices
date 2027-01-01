/**
 * Runs the rules of the company: right when something happens (a receiver of
 * platform/eventReceivers.ts) and every hour for those that wait
 * (trigger/automations.ts). Server only.
 *
 * Three things keep it from getting out of hand: each rule runs once per
 * occasion (the index of AutomationRun), rules that set each other off stop
 * after the third, and there is a cap per hour for the whole company.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { addDays } from "../orders/stepDue";
import type { PlatformEvent } from "../platform/eventNames";
import { featureConfig, readFeatures } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { openProjectIds, pastEvents } from "./pastEvents";
import { runAction, type ActionResult } from "./ruleActions";
import { loadRuleProject, type RuleProject } from "./ruleFacts";
import { claimRun, finishRun, runsLastHour } from "./ruleRuns";
import { allApply, type Rule, RULE_LIMITS } from "./rules";
import { loadSetup } from "./setupStore";

/** The rules that led to what happens right now, the first one first. */
const chain = new AsyncLocalStorage<readonly string[]>();

const TOO_LONG = `Nicht ausgeführt: Regeln lösen einander höchstens ${RULE_LIMITS.chain}-mal aus.`;
const ITSELF = "Nicht ausgeführt: Die Regel hat sich selbst ausgelöst.";
const TOO_MANY = "Nicht ausgeführt: Die Obergrenze pro Stunde war erreicht.";

/** The same event twice is one occasion. */
function occasionOf(event: PlatformEvent): string {
  const about = (() => {
    switch (event.name) {
      case "submitCreated":
        return event.submitId;
      case "projectClosed":
      case "stepChanged":
        // A project may be closed, or come to a step, more than once.
        return `${event.submitId}:${event.at.getTime()}`;
      case "taskDone":
        return `${event.taskId}:${event.at.getTime()}`;
      case "stepOverdue":
        return `${event.stepId}:${event.dueDate}`;
      case "messageCreated":
        return event.messageId;
      case "fileAdded":
        return event.assetId;
      case "offerSent":
      case "offerAccepted":
      case "offerDeclined":
        return event.offerId;
      case "bookingCreated":
      case "bookingMoved":
      case "bookingCancelled":
        return event.bookingId;
      case "invoiceReleased":
      case "invoicePaid":
        return event.invoiceId;
      case "requestCreated":
        return event.requestId;
      case "requestAnswered":
      case "requestAccepted":
      case "requestOverdue":
      case "requestsComplete":
        // Needed again, it can happen again.
        return `${event.requestId}:${event.at.getTime()}`;
    }
  })();
  return `${event.name}:${about}`;
}

/** One action after the other, each with the project as it is by then. */
async function perform(
  rule: Rule,
  submitId: string | null,
  runId: string
): Promise<void> {
  const before = chain.getStore() ?? [];
  const results: ActionResult[] = [];
  await chain.run([...before, rule.id], async () => {
    for (const action of rule.actions) {
      const project: RuleProject | null = submitId
        ? await loadRuleProject(submitId, [])
        : null;
      results.push(await runAction(action, { rule, project }));
    }
  });
  await finishRun(runId, results);
}

export async function runAutomations(
  event: PlatformEvent,
  now: Date = new Date()
): Promise<void> {
  if (event.viaImport) return;
  const { rules } = await loadSetup("automations");
  const waiting = rules.filter(
    ({ isOn, trigger }) =>
      isOn && trigger.kind === "event" && trigger.event === event.name
  );
  if (!waiting.length) return;
  const project = await loadRuleProject(event.submitId, waiting);
  if (!project) return;
  // Decided for all of them before the first one changes something.
  const matching = waiting.filter((rule) => allApply(rule, project.facts));
  if (!matching.length) return;

  const before = chain.getStore() ?? [];
  const { perHour } = await featureConfig("automations");
  const occasion = occasionOf(event);
  for (const rule of matching) {
    const held = before.includes(rule.id)
      ? ITSELF
      : before.length >= RULE_LIMITS.chain
        ? TOO_LONG
        : (await runsLastHour(now)) >= perHour
          ? TOO_MANY
          : undefined;
    const runId = await claimRun({
      ruleId: rule.id,
      occasion,
      submitId: event.submitId,
      now,
      held,
    });
    if (runId && !held) await perform(rule, event.submitId, runId);
  }
}

/** Hour in Austria. */
const hourInVienna = (now: Date): number =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Vienna",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now)
  );

/** 1 = Monday … 7 = Sunday */
export const weekdayOfDay = (day: string): number =>
  new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** A task that was down for so long still catches up. */
const CATCH_UP_DAYS = 2;

export interface Due {
  occasion: string;
  submitId: string | null;
}

/** What a waiting rule would have to do today. */
async function dueToday(rule: Rule, today: string): Promise<Due[]> {
  const { trigger, since } = rule;
  if (trigger.kind === "weekly") {
    if (weekdayOfDay(today) !== trigger.weekday) return [];
    return trigger.each === "company"
      ? [{ occasion: `weekly:${today}`, submitId: null }]
      : (await openProjectIds()).map((submitId) => ({
          occasion: `weekly:${today}:${submitId}`,
          submitId,
        }));
  }
  if (trigger.kind !== "after") return [];
  const { event, days } = trigger;
  // A day more at both ends: days begin at another time in Austria.
  const events = await pastEvents(event, {
    from: new Date(`${addDays(today, -days - CATCH_UP_DAYS - 1)}T00:00:00Z`),
    to: new Date(`${addDays(today, -days + 1)}T00:00:00Z`),
  });
  const start = since ? todayInVienna(new Date(since)) : today;
  return events.flatMap(({ key, submitId, at }) => {
    const due = addDays(todayInVienna(at), days);
    return due <= today && due > addDays(today, -CATCH_UP_DAYS) && due >= start
      ? [{ occasion: `after:${days}:${key}`, submitId }]
      : [];
  });
}

export interface TimedResult {
  active: boolean;
  ran: number;
  /** The cap was reached: the rest follows in an hour. */
  isCut: boolean;
}

/** Every hour, for one company. */
export async function runTimedRules(
  now: Date = new Date()
): Promise<TimedResult> {
  const { active, config } = (await readFeatures()).automations;
  const { hour, perHour } = config as { hour: number; perHour: number };
  const result: TimedResult = { active, ran: 0, isCut: false };
  if (!active || hourInVienna(now) < hour) return result;
  const today = todayInVienna(now);
  const { rules } = await loadSetup("automations");
  let left = perHour - (await runsLastHour(now));
  for (const rule of rules) {
    if (!rule.isOn || rule.trigger.kind === "event") continue;
    for (const { occasion, submitId } of await dueToday(rule, today)) {
      const project = submitId ? await loadRuleProject(submitId, [rule]) : null;
      if (submitId && (!project || !allApply(rule, project.facts))) continue;
      if (left <= 0) {
        result.isCut = true;
        return result;
      }
      const runId = await claimRun({
        ruleId: rule.id,
        occasion,
        submitId,
        now,
      });
      if (!runId) continue;
      left -= 1;
      result.ran += 1;
      await perform(rule, submitId, runId);
    }
  }
  return result;
}
