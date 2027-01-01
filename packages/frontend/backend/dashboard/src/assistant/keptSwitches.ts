/**
 * Switches the assistant keeps its hands off, whoever asks: protections, what
 * only the operator decides, and what could lock people out. Those are for
 * the page. Pure, server only.
 */
import { FEATURE_KEYS, featureDefinition } from "../platform/features";
import { isObject } from "../platform/inputs";
import type { ProposalAction } from "./proposalRoutes";

export const KEPT_SWITCHES: readonly string[] = FEATURE_KEYS.filter((key) => {
  const { operatorOnly, inEveryPlan } = featureDefinition(key);
  return (
    operatorOnly ||
    // In every subscription, because nobody should be without them.
    inEveryPlan ||
    key === "singleSignOn" ||
    // May count as monitoring: the page says so, a card would not.
    key === "assistantOfficeReads" ||
    key === "settingsHistory"
  );
});

/** Guards every card, also if a tool forgot to ask. */
export const touchesKeptSwitch = ({
  path,
  body,
}: Pick<ProposalAction, "path" | "body">): boolean =>
  path.endsWith("/settings/features") &&
  (!isObject(body.features) ||
    Object.keys(body.features).some((key) => KEPT_SWITCHES.includes(key)));
