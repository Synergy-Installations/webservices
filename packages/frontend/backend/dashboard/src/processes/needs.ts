/**
 * Which functions a block only works with. Pure. The page says so at the
 * block; switched off, the action itself says what is missing and the run
 * stands still (ruleActions.ts, officeTasks.ts, webhookOut.ts).
 */
import { featureDefinition, type FeatureKey } from "../platform/features";
import type {
  Block,
  PathConditionKind,
  ProcessActionKind,
  WaitUntil,
} from "./blocks";
import type { ProcessTrigger } from "./process";

const ACTION_NEEDS: Partial<Record<ProcessActionKind, FeatureKey>> = {
  task: "stepTasks",
  setField: "ownFields",
  request: "customerRequests",
  requestMissing: "customerRequests",
  askDay: "customerRequests",
  offerDraft: "offers",
  taskFor: "allTasks",
  webhook: "processWebhooks",
};
const CONDITION_NEEDS: Partial<Record<PathConditionKind, FeatureKey>> = {
  field: "ownFields",
  service: "services",
  missing: "customerRequests",
};

const waitNeeds = (until: WaitUntil): FeatureKey[] =>
  until.kind === "requests"
    ? ["customerRequests"]
    : until.kind === "date" && until.of === "field"
      ? ["ownFields"]
      : [];

/** Of this block itself, not of those inside it. */
export function blockNeeds(block: Block): FeatureKey[] {
  switch (block.kind) {
    case "action": {
      const needed = ACTION_NEEDS[block.action.kind];
      return needed ? [needed] : [];
    }
    case "wait":
      return waitNeeds(block.until);
    case "branch":
      return Array.from(
        new Set(
          block.paths.flatMap(({ conditions }) =>
            conditions.flatMap(({ kind }) => CONDITION_NEEDS[kind] ?? [])
          )
        )
      );
    case "assistant":
      return ["processAssistant"];
    default:
      return [];
  }
}

export const triggerNeeds = (trigger: ProcessTrigger): FeatureKey[] =>
  trigger.kind === "webhook" ? ["processWebhooks"] : [];

/** Names of those that are switched off. */
export const switchedOff = (
  needed: readonly FeatureKey[],
  isOn: (feature: FeatureKey) => boolean
): string[] =>
  needed.filter((key) => !isOn(key)).map((key) => featureDefinition(key).name);
