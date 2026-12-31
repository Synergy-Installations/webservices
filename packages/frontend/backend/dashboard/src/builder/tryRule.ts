/**
 * „Ausprobieren“: how often a rule would have run in the last 30 days. Reads
 * only. The conditions are checked against the projects as they are today,
 * because nobody wrote down how they were then. Server only.
 */
import { addDays } from "../orders/stepDue";
import { todayInVienna } from "../platform/inputs";
import { openProjectIds, pastEvents } from "./pastEvents";
import { loadRuleProject, type RuleProject } from "./ruleFacts";
import { allApply, type Rule } from "./rules";
import { weekdayOfDay } from "./runAutomations";

export const TRY_DAYS = 30;
const MAX_EXAMPLES = 5;
/** Looking at more projects would take too long for a click. */
const MAX_PROJECTS = 300;

export interface TryResult {
  count: number;
  days: number;
  /** There were more than could be looked at. */
  isCut: boolean;
  examples: { submitId: string | null; project: string; day: string }[];
}

interface Occasion {
  submitId: string | null;
  day: string;
}

async function occasionsOf(
  { trigger }: Pick<Rule, "trigger">,
  today: string
): Promise<Occasion[]> {
  const first = addDays(today, -TRY_DAYS);
  if (trigger.kind === "weekly") {
    const days = Array.from({ length: TRY_DAYS }, (_, index) =>
      addDays(first, index + 1)
    ).filter((day) => weekdayOfDay(day) === trigger.weekday);
    const projects: (string | null)[] =
      trigger.each === "company" ? [null] : await openProjectIds();
    return days.flatMap((day) =>
      projects.map((submitId) => ({ submitId, day }))
    );
  }
  const later = trigger.kind === "after" ? trigger.days : 0;
  const events = await pastEvents(trigger.event, {
    from: new Date(`${addDays(first, -later)}T00:00:00Z`),
    to: new Date(`${addDays(today, -later + 1)}T00:00:00Z`),
  });
  return events
    .map(({ submitId, at }) => ({
      submitId,
      day: addDays(todayInVienna(at), later),
    }))
    .filter(({ day }) => day > first && day <= today);
}

export async function tryRule(
  rule: Pick<Rule, "trigger" | "conditions">,
  now: Date = new Date()
): Promise<TryResult> {
  const occasions = await occasionsOf(rule, todayInVienna(now));
  const projects = new Map<string, RuleProject | null>();
  const result: TryResult = {
    count: 0,
    days: TRY_DAYS,
    isCut: false,
    examples: [],
  };
  const hits: TryResult["examples"] = [];
  for (const { submitId, day } of occasions) {
    if (submitId && !projects.has(submitId)) {
      if (projects.size >= MAX_PROJECTS) {
        result.isCut = true;
        continue;
      }
      projects.set(submitId, await loadRuleProject(submitId, [rule]));
    }
    const project = submitId ? projects.get(submitId) : null;
    if (submitId && (!project || !allApply(rule, project.facts))) continue;
    result.count += 1;
    hits.push({ submitId, day, project: project?.heading ?? "" });
  }
  result.examples = hits.slice(-MAX_EXAMPLES).reverse();
  return result;
}
