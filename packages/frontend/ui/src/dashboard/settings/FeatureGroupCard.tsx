"use client";

import { useId, useState } from "react";
import {
  featureDefinition,
  FeatureKey,
  FeatureStates,
  parseFeatureGroup,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { useSaveFeatureSettingsMutation } from "@com.synergy/frontend-backend-dashboard/api/settings";
import { Card } from "../shared/page/Card";
import { inputClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { Switch } from "../shared/page/Switch";
import {
  DraftFeature,
  draftOf,
  FeatureDraft,
  FeatureGroup,
  featureNotes,
  sameDraft,
} from "./featureDraft";
import { NumberInput } from "./NumberInput";
import { SaveRow } from "./SaveRow";
import {
  FIELDS_WRONG,
  SettingsProblem,
  settingsProblem,
} from "./settingsProblem";

/** One group of functions with their switches; saved together. */
export const FeatureGroupCard = ({
  group,
  states,
}: {
  group: FeatureGroup;
  states: FeatureStates;
}) => {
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
    <Card title={group.name}>
      <ul className="divide-y divide-gray-100">
        {(group.features as readonly FeatureKey[]).map((key) => (
          <FeatureRow
            key={key}
            feature={key}
            value={draft[key]!}
            storedOn={states[key].on}
            draft={draft}
            errors={problem?.fields ?? {}}
            onChange={(next) => change(key, next)}
          />
        ))}
      </ul>
      <SaveRow
        isDirty={!sameDraft(draft, stored)}
        isSaving={isLoading}
        isSaved={isSaved}
        problem={problem?.message ?? null}
        onSave={submit}
        onDiscard={() => {
          setDraft(stored);
          setProblem(null);
        }}
      />
    </Card>
  );
};

const FeatureRow = ({
  feature,
  value,
  storedOn,
  draft,
  errors,
  onChange,
}: {
  feature: FeatureKey;
  value: DraftFeature;
  storedOn: boolean;
  draft: FeatureDraft;
  errors: SettingsProblem["fields"];
  onChange: (next: DraftFeature) => void;
}) => {
  const id = useId();
  const definition = featureDefinition(feature);
  const { effects, needs } = featureNotes(feature, storedOn, draft);
  const isTurningOn = value.on && !storedOn;
  const setField = (name: string, next: string | boolean) =>
    onChange({ ...value, config: { ...value.config, [name]: next } });

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 pt-2.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span id={`${id}-name`} className="font-medium text-gray-900">
              {definition.name}
            </span>
            {definition.inProgress && <StatusBadge>Noch in Arbeit</StatusBadge>}
          </p>
          <div id={`${id}-text`} className="mt-0.5 max-w-prose text-sm">
            <p className="text-gray-600">{definition.description}</p>
            {effects.length > 0 && !isTurningOn && (
              <p className="mt-0.5 text-gray-600">{effects.join(" ")}</p>
            )}
          </div>
        </div>
        <Switch
          on={value.on}
          onChange={(on) => onChange({ ...value, on })}
          labelledBy={`${id}-name`}
          describedBy={`${id}-text`}
        />
      </div>

      {isTurningOn && (effects.length > 0 || definition.inProgress) && (
        <p
          role="status"
          className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {definition.inProgress &&
            "Daran wird noch gearbeitet, es kann unfertig aussehen. "}
          {effects.length > 0 && `Nach dem Speichern: ${effects.join(" ")}`}
        </p>
      )}
      {value.on && needs && (
        <p className="mt-2 text-sm text-amber-900">
          Wirkt erst, wenn auch „{needs}“ eingeschaltet ist.
        </p>
      )}
      {errors[feature] && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {errors[feature]}
        </p>
      )}

      {value.on && definition.fields && (
        <div className="mt-3 flex flex-col gap-3 rounded-lg bg-gray-50 p-3">
          {Object.entries(definition.fields).map(([name, field]) => {
            const error = errors[`${feature}.${name}`];
            const current = value.config[name];
            if (field.type === "number") {
              return (
                <NumberInput
                  key={name}
                  label={field.label}
                  unit={field.unit}
                  help={field.help}
                  value={String(current)}
                  error={error}
                  onChange={(next) => setField(name, next)}
                />
              );
            }
            return (
              <label key={name} className="block text-sm text-gray-900">
                {field.type === "yesNo" ? (
                  <span className="flex min-h-[44px] items-center gap-2">
                    <input
                      type="checkbox"
                      checked={current === true}
                      onChange={(event) => setField(name, event.target.checked)}
                      className="h-5 w-5 rounded border-gray-400 text-cyan-700 focus:ring-cyan-700"
                    />
                    {field.label}
                  </span>
                ) : (
                  <>
                    <span className="mb-1 block">{field.label}</span>
                    {field.type === "choice" ? (
                      <select
                        value={String(current)}
                        onChange={(event) => setField(name, event.target.value)}
                        className={inputClasses}
                      >
                        {field.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        maxLength={field.maxLength}
                        value={String(current)}
                        onChange={(event) => setField(name, event.target.value)}
                        className={inputClasses}
                      />
                    )}
                  </>
                )}
                {(error || field.help) && (
                  <span
                    className={`mt-1 block ${error ? "text-red-700" : "text-gray-600"}`}
                  >
                    {error || field.help}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
    </li>
  );
};

export default FeatureGroupCard;
