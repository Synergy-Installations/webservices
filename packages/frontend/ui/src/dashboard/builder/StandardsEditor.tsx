"use client";

import { useState } from "react";
import {
  COMPANY_KIND_KEYS,
  type FeatureStandard,
  type KindStandards,
  standardKeys,
  startingStates,
} from "@com.synergy/frontend-backend-dashboard/builder/featureStandards";
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  FEATURE_GROUPS,
  featureDefinition,
  type FeatureKey,
  type FeatureStates,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { AskFirst } from "../calendar/AskFirst";
import { type DraftFeature, draftOfFeature } from "../settings/featureDraft";
import { FeatureRow } from "../settings/FeatureRow";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { Card } from "../shared/page/Card";
import { buttonClasses } from "../shared/page/classes";
import { ChoiceBar } from "./ChoiceBar";
import { checkClasses } from "./formClasses";
import { StarterCard } from "./StarterCard";
import { useSetupDraft } from "./useSetupDraft";
import { WithPreview } from "./WithPreview";
import { useT } from "../shared/language/useT";

const KINDS = COMPANY_KIND_KEYS.map((key) => ({
  key,
  name: NEW_COMPANY_KINDS[key],
}));

/** „Standards“ of the operator: what other companies start with. */
export const StandardsEditor = () => {
  const t = useT();
  const draft = useSetupDraft("standards");
  const [kind, setKind] = useState<NewCompanyKind>("subcontractor");
  const { value } = draft;
  if (!value) return <SettingsLoading query={draft.query} />;

  const states = startingStates(value, kind);
  // Numbers stay as they are typed until they are saved.
  const typed = value[kind] as KindStandards;
  const open = Object.fromEntries(
    standardKeys().map((key) => [
      key,
      {
        ...draftOfFeature(states[key]),
        ...(typed[key]
          ? { config: draftOfFeature({ ...states[key], ...typed[key] }).config }
          : {}),
      },
    ])
  ) as Record<FeatureKey, DraftFeature>;
  // The rows are not locked for the operator itself.
  const unlocked = Object.fromEntries(
    Object.entries(states).map(([key, state]) => [
      key,
      { ...state, blocked: undefined },
    ])
  ) as FeatureStates;

  const setKindStandards = (next: KindStandards) =>
    draft.change({ ...value, [kind]: next });
  const change = (key: FeatureKey, next: Partial<FeatureStandard>) => {
    const { on, config } = open[key];
    setKindStandards({
      ...typed,
      [key]: {
        on,
        config,
        locked: !!typed[key]?.locked,
        ...next,
      } as FeatureStandard,
    });
  };

  return (
    <>
      <ChoiceBar
        label={t("Art der Firma")}
        choices={KINDS.map((entry) => ({ ...entry, name: t(entry.name) }))}
        value={kind}
        onChange={setKind}
      />
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        {t(
          "Gilt für jede Firma dieser Art, solange sie selbst nichts anderes wählt. Was Sie festlegen, kann sie nicht ändern."
        )}
      </p>
      <WithPreview
        previewTitle={t(`Neue Firma: ${NEW_COMPANY_KINDS[kind]}`)}
        preview={<StartPreview states={states} />}
      >
        <div className="flex flex-col gap-4">
          {FEATURE_GROUPS.map(({ key: group, name, features }) => {
            const here = (features as readonly FeatureKey[]).filter((key) =>
              standardKeys().includes(key)
            );
            return (
              here.length > 0 && (
                <Card key={group} title={t(name)}>
                  <ul className="divide-y divide-gray-100">
                    {here.map((key) => (
                      <FeatureRow
                        key={key}
                        feature={key}
                        value={open[key]}
                        states={unlocked}
                        draft={open}
                        errors={Object.fromEntries(
                          Object.entries(draft.errors).map(([field, text]) => [
                            field.replace(`${kind}.`, ""),
                            text,
                          ])
                        )}
                        onChange={({ on, config }) =>
                          change(key, {
                            on,
                            config: config as FeatureStandard["config"],
                          })
                        }
                      >
                        {null}
                      </FeatureRow>
                    ))}
                  </ul>
                  <LockList
                    keys={here}
                    standards={typed}
                    onChange={(key, locked) => change(key, { locked })}
                  />
                </Card>
              )
            );
          })}
        </div>
      </WithPreview>
      <SaveRow {...draft.row}>
        {Object.keys(typed).length > 0 && (
          <AskFirst
            className={buttonClasses("quiet")}
            question={t(
              `Alles für „${NEW_COMPANY_KINDS[kind]}“ wie im Programm?`
            )}
            yes={t("Ja, zurücksetzen")}
            onYes={() => setKindStandards({})}
          >
            {t("Auf Standard zurücksetzen")}
          </AskFirst>
        )}
      </SaveRow>
      <StarterCard kind={kind} />
    </>
  );
};

/** Which functions of a group the companies cannot change. */
const LockList = ({
  keys,
  standards,
  onChange,
}: {
  keys: readonly FeatureKey[];
  standards: KindStandards;
  onChange: (key: FeatureKey, locked: boolean) => void;
}) => {
  const t = useT();
  return (
    <fieldset className="mt-3 border-t border-gray-100 pt-3">
      <legend className="sr-only">{t("Festlegen")}</legend>
      <p className="text-sm font-medium text-gray-900">
        {t("Fest vorgegeben, die Firma kann es nicht ändern:")}
      </p>
      <div className="flex flex-wrap gap-x-5">
        {keys.map((key) => (
          <label
            key={key}
            className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
          >
            <input
              type="checkbox"
              checked={!!standards[key]?.locked}
              onChange={(event) => onChange(key, event.target.checked)}
              className={checkClasses}
            />
            {t(featureDefinition(key).name)}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

const StartPreview = ({ states }: { states: FeatureStates }) => {
  const t = useT();
  const keys = standardKeys();
  const lists = [
    {
      title: t("Eingeschaltet"),
      found: keys.filter((key) => states[key].active),
    },
    {
      title: t("Gesperrt"),
      found: keys.filter((key) => states[key].blocked && !states[key].on),
    },
  ];
  return (
    <div className="flex flex-col gap-4 text-sm text-gray-900">
      {lists.map(({ title, found }) => (
        <div key={title}>
          <p className="font-medium">{t(title)}</p>
          {found.length ? (
            <ul className="ml-5 mt-1 list-disc text-gray-700">
              {found.map((key) => (
                <li key={key}>
                  {t(featureDefinition(key).name)}
                  {states[key].blocked && states[key].on && t(" (fest)")}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-gray-600">{t("Nichts")}</p>
          )}
        </div>
      ))}
    </div>
  );
};

export default StandardsEditor;
