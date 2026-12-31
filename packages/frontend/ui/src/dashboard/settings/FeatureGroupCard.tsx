"use client";

import { useState } from "react";
import {
  FeatureKey,
  FeatureStates,
  parseFeatureGroup,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { useSaveFeatureSettingsMutation } from "@com.synergy/frontend-backend-dashboard/api/settings";
import { Card } from "../shared/page/Card";
import {
  DraftFeature,
  draftOf,
  FeatureDraft,
  FeatureGroup,
  sameDraft,
} from "./featureDraft";
import { FeatureRow } from "./FeatureRow";
import { HiddenFor } from "./HiddenFor";
import { SaveRow } from "./SaveRow";
import {
  FIELDS_WRONG,
  SettingsProblem,
  settingsProblem,
} from "./settingsProblem";
import { useT } from "../shared/language/useT";

/** One group of functions with their switches; saved together. */
export const FeatureGroupCard = ({
  group,
  states,
  only,
}: {
  group: FeatureGroup;
  states: FeatureStates;
  /** Shows just this one; the others stay as they are. */
  only?: FeatureKey;
}) => {
  const t = useT();
  const [save, { isLoading }] = useSaveFeatureSettingsMutation();
  const stored = draftOf(group, states);
  const [draft, setDraft] = useState<FeatureDraft>(stored);
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<SettingsProblem | null>(null);

  const change = (key: FeatureKey, next: DraftFeature) => {
    setDraft((current) => ({ ...current, [key]: next }));
    setIsSaved(false);
  };

  const submit = async () => {
    const body = { group: group.key, features: draft as any };
    // The same check as on the server, for an answer without waiting.
    const parsed = parseFeatureGroup(body);
    if ("errors" in parsed) {
      setProblem({ message: FIELDS_WRONG, fields: parsed.errors });
      return;
    }
    setProblem(null);
    const result = await save(body);
    if ("error" in result) {
      setProblem(settingsProblem(result.error));
      return;
    }
    setDraft(draftOf(group, result.data!.data));
    setIsSaved(true);
  };

  return (
    <Card title={t(only ? "Fristen und Spesen" : group.name)}>
      <ul className="divide-y divide-gray-100">
        {(only ? [only] : group.features).map((key) => (
          <FeatureRow
            key={key}
            feature={key}
            value={draft[key]!}
            states={states}
            draft={draft}
            errors={problem?.fields ?? {}}
            onChange={(next) => change(key, next)}
          >
            <HiddenFor
              feature={key}
              value={draft[key]!.hiddenFor ?? []}
              onChange={(hiddenFor) =>
                change(key, {
                  ...draft[key]!,
                  hiddenFor: hiddenFor.length ? hiddenFor : undefined,
                })
              }
            />
          </FeatureRow>
        ))}
      </ul>
      <SaveRow
        isDirty={!sameDraft(draft, stored)}
        isSaving={isLoading}
        isSaved={isSaved}
        problem={t(problem?.message ?? null)}
        onSave={submit}
        onDiscard={() => {
          setDraft(stored);
          setProblem(null);
        }}
      />
    </Card>
  );
};

export default FeatureGroupCard;
