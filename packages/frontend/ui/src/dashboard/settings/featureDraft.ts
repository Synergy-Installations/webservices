/** The switches of one group while they are being changed — pure. */
import {
  FEATURE_GROUPS,
  featureDefinition,
  FeatureKey,
  FeatureState,
  FeatureStates,
  isFeatureOf,
  isFeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import type { FeatureEffect } from "@com.synergy/frontend-backend-dashboard/platform/features/definition";

export interface FeatureGroup {
  key: (typeof FEATURE_GROUPS)[number]["key"];
  name: string;
  features: readonly FeatureKey[];
}

/** The groups with what this company can switch itself. */
export const featureGroupsOf = (companyId: string): FeatureGroup[] =>
  FEATURE_GROUPS.map(({ key, name, features }) => ({
    key,
    name,
    features: (features as readonly FeatureKey[]).filter((feature) =>
      isFeatureOf(feature, companyId)
    ),
  })).filter(({ features }) => features.length);

export interface DraftFeature {
  on: boolean;
  /** Numbers as they are typed. */
  config: Record<string, string | boolean>;
  hiddenFor?: string[];
}
export type FeatureDraft = Partial<Record<FeatureKey, DraftFeature>>;

/** What is stored, as the form shows it. */
export function draftOf(
  group: FeatureGroup,
  states: FeatureStates
): FeatureDraft {
  return Object.fromEntries(
    group.features.map((key) => [key, draftOfFeature(states[key])])
  );
}

export const draftOfFeature = ({
  on,
  config,
  hiddenFor,
}: FeatureState): DraftFeature => ({
  on,
  config: Object.fromEntries(
    Object.entries(config).map(([name, value]) => [
      name,
      typeof value === "number" ? String(value).replace(".", ",") : value,
    ])
  ),
  ...(hiddenFor?.length ? { hiddenFor } : {}),
});

export const sameDraft = (a: FeatureDraft, b: FeatureDraft): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const EFFECTS: Record<FeatureEffect, string> = {
  customers: "Das sehen auch Kunden.",
  mails: "Es gehen E-Mails hinaus.",
  claude: "Texte gehen an Claude (Anthropic, USA). Jeder Aufruf kostet etwas.",
};

/**
 * What to know before switching it on; empty once it is on. `needs` names
 * the function that has to be on as well, as long as it is not: in the same
 * group as it is being changed, in another one as it is stored.
 */
export function featureNotes(
  key: FeatureKey,
  states: FeatureStates,
  draft: FeatureDraft
): { effects: string[]; needs: string | null } {
  const definition = featureDefinition(key);
  const required = definition.requires;
  const isOn = (needed: FeatureKey) => (draft[needed] ?? states[needed]).on;
  return {
    effects: states[key].on
      ? []
      : (definition.effects ?? []).map((effect) => EFFECTS[effect]),
    needs:
      required && isFeatureKey(required) && !isOn(required)
        ? featureDefinition(required).name
        : null,
  };
}
