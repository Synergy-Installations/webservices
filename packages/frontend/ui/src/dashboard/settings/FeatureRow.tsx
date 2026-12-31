"use client";

import { useId } from "react";
import {
  featureDefinition,
  FeatureKey,
  FeatureStates,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { inputClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { Switch } from "../shared/page/Switch";
import { DraftFeature, FeatureDraft, featureNotes } from "./featureDraft";
import { NumberInput } from "./NumberInput";
import type { SettingsProblem } from "./settingsProblem";
import { useT } from "../shared/language/useT";

/** One function: its name, what it does, the switch and its values. */
export const FeatureRow = ({
  feature,
  value,
  states,
  draft,
  errors,
  onChange,
  children,
}: {
  feature: FeatureKey;
  value: DraftFeature;
  states: FeatureStates;
  draft: FeatureDraft;
  errors: SettingsProblem["fields"];
  onChange: (next: DraftFeature) => void;
  /** Below its values, while it is on. */
  children?: React.ReactNode;
}) => {
  const t = useT();
  const id = useId();
  const definition = featureDefinition(feature);
  const { effects, needs } = featureNotes(feature, states, draft);
  const isTurningOn = value.on && !states[feature].on;
  const { blocked } = states[feature];
  const sentences = effects.map((effect) => t(effect)).join(" ");
  const setField = (name: string, next: string | boolean) =>
    onChange({ ...value, config: { ...value.config, [name]: next } });

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 pt-2.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span id={`${id}-name`} className="font-medium text-gray-900">
              {t(definition.name)}
            </span>
            {definition.inProgress && (
              <StatusBadge>{t("Noch in Arbeit")}</StatusBadge>
            )}
            {blocked && (
              <StatusBadge tone={value.on ? "info" : "neutral"}>
                {t(
                  blocked === "plan"
                    ? "Nicht im Abo"
                    : value.on
                      ? "Immer eingeschaltet"
                      : "Vom Betreiber gesperrt"
                )}
              </StatusBadge>
            )}
          </p>
          <div id={`${id}-text`} className="mt-0.5 max-w-prose text-sm">
            <p className="text-gray-600">{t(definition.description)}</p>
            {effects.length > 0 && !isTurningOn && (
              <p className="mt-0.5 text-gray-600">{sentences}</p>
            )}
          </div>
        </div>
        <Switch
          on={value.on && blocked !== "plan"}
          disabled={!!blocked}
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
            t("Daran wird noch gearbeitet, es kann unfertig aussehen. ")}
          {effects.length > 0 && t(`Nach dem Speichern: ${sentences}`)}
        </p>
      )}
      {value.on && !blocked && needs && (
        <p className="mt-2 text-sm text-amber-900">
          {t(`Wirkt erst, wenn auch „${needs}“ eingeschaltet ist.`)}
        </p>
      )}
      {errors[feature] && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(errors[feature])}
        </p>
      )}

      {value.on && !blocked && definition.fields && (
        <div className="mt-3 flex flex-col gap-3 rounded-lg bg-gray-50 p-3">
          {Object.entries(definition.fields).map(([name, field]) => {
            const error = errors[`${feature}.${name}`];
            const current = value.config[name];
            if (field.type === "number") {
              return (
                <NumberInput
                  key={name}
                  label={t(field.label)}
                  unit={t(field.unit)}
                  help={t(field.help)}
                  value={String(current)}
                  error={t(error)}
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
                    {t(field.label)}
                  </span>
                ) : (
                  <>
                    <span className="mb-1 block">{t(field.label)}</span>
                    {field.type === "choice" ? (
                      <select
                        value={String(current)}
                        onChange={(event) => setField(name, event.target.value)}
                        className={inputClasses}
                      >
                        {field.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {t(option.label)}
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
                    {t(error || field.help)}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
      {value.on && !blocked && children}
    </li>
  );
};

export default FeatureRow;
