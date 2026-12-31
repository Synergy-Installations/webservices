/**
 * What the operator prescribes for each kind of company: what its functions
 * start with, and which of them it cannot change. Pure. The layers are put
 * together in platform/features.ts (`resolveFeatures`).
 */
import {
  type CompanyKind,
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "../platform/companyRules";
import {
  FEATURE_GROUPS,
  FEATURE_KEYS,
  featureChanges,
  featureDefinition,
  type FeatureKey,
  type FeatureStates,
  type NamedChange,
  parseFeatureGroup,
  resolveFeatures,
  type StoredFeature,
} from "../platform/features";
import { isObject } from "../platform/inputs";

export interface FeatureStandard extends StoredFeature {
  /** The companies cannot change it. */
  locked: boolean;
}

export type KindStandards = Partial<Record<FeatureKey, FeatureStandard>>;
export type FeatureStandards = Record<NewCompanyKind, KindStandards>;

export const COMPANY_KIND_KEYS = Object.keys(
  NEW_COMPANY_KINDS
) as NewCompanyKind[];

/** Functions a company can have; the rest belongs to the operator. */
export const standardKeys = (): FeatureKey[] =>
  FEATURE_KEYS.filter((key) => !featureDefinition(key).operatorOnly);

export function readFeatureStandards(stored: unknown): FeatureStandards {
  const value = isObject(stored) ? stored : {};
  return Object.fromEntries(
    COMPANY_KIND_KEYS.map((kind) => {
      const given = isObject(value[kind]) ? value[kind] : {};
      const states = resolveFeatures(given);
      return [
        kind,
        Object.fromEntries(
          standardKeys()
            .filter((key) => isObject(given[key]))
            .map((key) => [
              key,
              {
                on: states[key].on,
                config: states[key].config,
                locked: (given[key] as Record<string, unknown>).locked === true,
              },
            ])
        ),
      ];
    })
  ) as FeatureStandards;
}

/** The standards of one kind; null for the operator, who has none. */
export const standardsOf = (
  standards: FeatureStandards,
  kind: CompanyKind
): KindStandards | null => (kind === "operator" ? null : standards[kind]);

/** What a new company of this kind starts with. */
export const startingStates = (
  standards: FeatureStandards,
  kind: NewCompanyKind
): FeatureStates => resolveFeatures(null, { standards: standards[kind] });

export function parseFeatureStandards(
  body: unknown
): { value: FeatureStandards } | { errors: Record<string, string> } {
  if (!isObject(body)) {
    return { errors: { standards: "Bitte die Eingaben prüfen." } };
  }
  const errors: Record<string, string> = {};
  const value = {} as FeatureStandards;
  for (const kind of COMPANY_KIND_KEYS) {
    const sent = isObject(body[kind]) ? body[kind] : {};
    const allowed: readonly string[] = standardKeys();
    const standards: KindStandards = {};
    for (const key of Object.keys(sent)) {
      if (!allowed.includes(key)) {
        errors[`${kind}.${key}`] = "Diese Funktion gibt es hier nicht.";
      }
    }
    for (const { key: group, features } of FEATURE_GROUPS) {
      const here = (features as readonly FeatureKey[]).filter(
        (key) => key in sent && allowed.includes(key)
      );
      if (!here.length) continue;
      const parsed = parseFeatureGroup({
        group,
        features: Object.fromEntries(here.map((key) => [key, sent[key]])),
      });
      if ("errors" in parsed) {
        for (const [field, text] of Object.entries(parsed.errors)) {
          errors[`${kind}.${field}`] = text;
        }
        continue;
      }
      for (const key of here) {
        const { on, config } = parsed.values[key]!;
        standards[key] = {
          on,
          config,
          locked: (sent[key] as Record<string, unknown>).locked === true,
        };
      }
    }
    value[kind] = standards;
  }
  return Object.keys(errors).length ? { errors } : { value };
}

export const featureStandardChanges = (
  before: FeatureStandards,
  after: FeatureStandards
): NamedChange[] =>
  COMPANY_KIND_KEYS.flatMap((kind) => {
    const name = NEW_COMPANY_KINDS[kind];
    const next = startingStates(after, kind);
    const { changes } = featureChanges(startingStates(before, kind), next);
    const locks = standardKeys().flatMap((key) => {
      const [old, now] = [before, after].map(
        (standards) => !!standards[kind][key]?.locked
      );
      return old === now
        ? []
        : [
            {
              key: `${featureDefinition(key).name}: Gesperrt`,
              before: old,
              after: now,
            },
          ];
    });
    return [...changes, ...locks].map((change) => ({
      ...change,
      key: `${name} – ${change.key}`,
    }));
  });
