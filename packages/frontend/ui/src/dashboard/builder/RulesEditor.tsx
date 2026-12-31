"use client";

import {
  newRule,
  type Rule,
  RULE_EXAMPLES,
  RULE_LIMITS,
  ruleErrors,
  ruleWords,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { AskFirst } from "../calendar/AskFirst";
import { TextField } from "../orders/Field";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { buttonClasses } from "../shared/page/classes";
import { Switch } from "../shared/page/Switch";
import { ActionsEditor } from "./rules/ActionsEditor";
import { Pick } from "./rules/RuleInputs";
import { RuleSide } from "./rules/RuleSide";
import { type RuleChoices, useRuleNames } from "./rules/useRuleNames";
import { ConditionsEditor, TriggerEditor } from "./rules/WhenEditor";
import { useSetupDraft } from "./useSetupDraft";
import { WithPreview } from "./WithPreview";
import { useT } from "../shared/language/useT";

const Part = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <div role="group" aria-label={title}>
    <p className="mb-2 text-sm font-semibold text-gray-900">{title}</p>
    {children}
  </div>
);

/** Not about one project, so there is nothing to ask about it. */
const isForCompany = (trigger: Rule["trigger"]) =>
  trigger.kind === "weekly" && trigger.each === "company";

const RuleForm = ({
  rule,
  choices,
  errors,
  isStored,
  onChange,
  onRemove,
}: {
  rule: Rule;
  choices: RuleChoices;
  errors: Record<string, string | undefined>;
  isStored: boolean;
  onChange: (change: Partial<Rule>) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  return (
    <WithPreview
      previewTitle={t("Das macht die Regel")}
      preview={<RuleSide rule={rule} choices={choices} isStored={isStored} />}
    >
      <div className="space-y-5">
        <TextField
          label={t("Name")}
          value={rule.name}
          maxLength={RULE_LIMITS.name}
          hint={t(errors.name)}
          onChange={(name) => onChange({ name })}
        />
        <Part title={t("Wenn")}>
          <TriggerEditor
            trigger={rule.trigger}
            onChange={(trigger) =>
              onChange(
                isForCompany(trigger)
                  ? { trigger, conditions: [] }
                  : { trigger }
              )
            }
          />
          {errors.trigger && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {t(errors.trigger)}
            </p>
          )}
        </Part>
        {!isForCompany(rule.trigger) && (
          <Part title={t("Nur wenn (freiwillig, alles muss stimmen)")}>
            <ConditionsEditor
              rule={rule}
              choices={choices}
              errors={errors}
              onChange={(conditions) => onChange({ conditions })}
            />
          </Part>
        )}
        <Part title={t("Dann")}>
          <ActionsEditor
            rule={rule}
            choices={choices}
            errors={errors}
            onChange={(actions) => onChange({ actions })}
          />
        </Part>
        <AskFirst
          className={buttonClasses("flush", "!text-red-700")}
          question={t("Regel löschen?")}
          yes={t("Ja, löschen")}
          onYes={onRemove}
        >
          {t("Regel löschen")}
        </AskFirst>
      </div>
    </WithPreview>
  );
};

/** „Regeln“: when this happens, do that. */
export const RulesEditor = () => {
  const t = useT();
  const draft = useSetupDraft("automations");
  const choices = useRuleNames();
  const [openId, setOpenId] = useState<string | null>(null);
  const { value } = draft;
  if (!value) return <SettingsLoading query={draft.query} />;

  const { rules } = value;
  const change = (id: string, part: Partial<Rule>) =>
    draft.change({
      rules: rules.map((rule) =>
        rule.id === id ? { ...rule, ...part } : rule
      ),
    });
  const add = (index: number) => {
    const id = `regel-${Math.random().toString(36).slice(2, 12)}`;
    draft.change({ rules: [...rules, newRule(id, RULE_EXAMPLES[index])] });
    setOpenId(id);
  };

  return (
    <>
      {draft.errors.rules && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {t(draft.errors.rules)}
        </p>
      )}
      {rules.length === 0 && (
        <p className="mb-4 text-sm text-gray-700">
          {t(
            "Noch keine Regeln. Fangen Sie mit einem Beispiel an. Eine Regel läuft erst, wenn Sie sie einschalten und speichern."
          )}
        </p>
      )}
      <ul className="space-y-3">
        {rules.map((rule) => {
          const isOpen = rule.id === openId;
          const nameId = `rule-${rule.id}`;
          const sent = Object.fromEntries(
            Object.entries(draft.errors).flatMap(([key, text]) =>
              key.startsWith(`${rule.id}.`)
                ? [[key.slice(rule.id.length + 1), text]]
                : []
            )
          );
          // Of a rule that is on, what is missing shows at once.
          const errors = { ...sent, ...(rule.isOn ? ruleErrors(rule) : {}) };
          return (
            <li
              key={rule.id}
              className="rounded-xl border border-gray-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p id={nameId} className="font-medium text-gray-900">
                    {rule.name || t("Ohne Namen")}
                  </p>
                  {!isOpen && (
                    <p className="text-sm text-gray-600">
                      {t(ruleWords(rule, choices.names))}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenId(isOpen ? null : rule.id)}
                    className={buttonClasses("quiet")}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                    {t(isOpen ? "Zuklappen" : "Ändern")}
                  </button>
                  <Switch
                    on={rule.isOn}
                    labelledBy={nameId}
                    onChange={(isOn) => {
                      change(rule.id, { isOn });
                      // What is missing has to be seen.
                      if (isOn && Object.keys(ruleErrors(rule)).length) {
                        setOpenId(rule.id);
                      }
                    }}
                  />
                </div>
              </div>
              {isOpen && (
                <div className="mt-4">
                  <RuleForm
                    rule={rule}
                    choices={choices}
                    errors={errors}
                    isStored={
                      !!draft.stored?.rules.some(({ id }) => id === rule.id)
                    }
                    onChange={(part) => change(rule.id, part)}
                    onRemove={() =>
                      draft.change({
                        rules: rules.filter(({ id }) => id !== rule.id),
                      })
                    }
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rules.length < RULE_LIMITS.rules && (
        <Pick
          label={t("Neue Regel")}
          className="mt-4"
          value={-2}
          empty={t("Neue Regel …")}
          options={[
            [-1, t("Leer beginnen")],
            ...RULE_EXAMPLES.map(
              ({ name }, index) => [index, t(`Beispiel: ${name}`)] as const
            ),
          ]}
          onChange={add}
        />
      )}
      <SaveRow {...draft.row} />
    </>
  );
};

export default RulesEditor;
