import {
  ACTION_KINDS,
  type ActionKind,
  EMPTY_ACTIONS,
  type Rule,
  RULE_LIMITS,
  type RuleAction,
  WITHOUT_PROJECT,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { TriangleAlert } from "lucide-react";
import { inputClasses } from "../../shared/page/classes";
import { checkClasses } from "../formClasses";
import { FieldValuePick, Pick, PlaceholderButtons } from "./RuleInputs";
import type { RuleChoices } from "./useRuleNames";
import { RuleLine } from "./WhenEditor";
import { useT } from "../../shared/language/useT";

const RECEIVERS = {
  office: "ans Büro",
  person: "an eine Person",
  customer: "an den Kunden",
} as const;

const ActionInputs = ({
  action,
  choices,
  isForCompany,
  onChange,
}: {
  action: RuleAction;
  choices: RuleChoices;
  /** Not about one project. */
  isForCompany: boolean;
  onChange: (action: RuleAction) => void;
}) => {
  const t = useT();
  const people = choices.people.map(({ id, name }) => [id, name] as const);
  const person = (personId: string, pick: (id: string) => void) => (
    <Pick
      label={t("Person")}
      value={personId}
      empty={t("Person wählen")}
      options={people}
      onChange={pick}
    />
  );
  switch (action.kind) {
    case "mail":
      return (
        <div className="w-full space-y-2">
          <div className="flex flex-wrap gap-2">
            <Pick
              label={t("An wen")}
              value={action.to}
              options={t.all(
                (["office", "person", "customer"] as const)
                  .filter((to) => to !== "customer" || !isForCompany)
                  .map((to) => [to, RECEIVERS[to]] as const)
              )}
              onChange={(to) => onChange({ ...action, to, confirmed: false })}
            />
            {action.to === "person" &&
              person(action.personId, (personId) =>
                onChange({ ...action, personId })
              )}
          </div>
          <input
            type="text"
            aria-label={t("Betreff")}
            placeholder={t("Betreff")}
            value={action.subject}
            maxLength={RULE_LIMITS.subject}
            onChange={(event) =>
              onChange({ ...action, subject: event.target.value })
            }
            className={inputClasses}
          />
          <textarea
            aria-label={t("Text")}
            placeholder={t("Text")}
            rows={6}
            value={action.body}
            maxLength={RULE_LIMITS.body}
            onChange={(event) =>
              onChange({ ...action, body: event.target.value })
            }
            className={inputClasses}
          />
          <PlaceholderButtons
            onInsert={(tag) => onChange({ ...action, body: action.body + tag })}
          />
          {action.to === "customer" && (
            <div className="rounded-lg bg-amber-50 p-3 text-amber-900">
              <p className="flex gap-2">
                <TriangleAlert
                  className="mt-0.5 h-4 w-4 flex-none"
                  aria-hidden
                />
                <span>
                  {t(
                    "Diese E-Mail geht ohne Rückfrage an Kunden, jedes Mal, wenn die Regel läuft. Bitte vorher ausprobieren, wie oft das wäre."
                  )}
                </span>
              </p>
              <label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={action.confirmed}
                  onChange={(event) =>
                    onChange({ ...action, confirmed: event.target.checked })
                  }
                  className={checkClasses}
                />
                {t("Ja, das soll so sein")}
              </label>
            </div>
          )}
        </div>
      );
    case "notify":
      return (
        <div className="w-full space-y-2">
          <div className="flex flex-wrap gap-2">
            <Pick
              label={t("An wen")}
              value={action.to}
              options={t.all([
                ["office", RECEIVERS.office],
                ["person", RECEIVERS.person],
              ])}
              onChange={(to) => onChange({ ...action, to })}
            />
            {action.to === "person" &&
              person(action.personId, (personId) =>
                onChange({ ...action, personId })
              )}
          </div>
          <input
            type="text"
            aria-label={t("Text der Mitteilung")}
            placeholder={t("Text")}
            value={action.text}
            maxLength={RULE_LIMITS.text}
            onChange={(event) =>
              onChange({ ...action, text: event.target.value })
            }
            className={inputClasses}
          />
          <PlaceholderButtons
            onInsert={(tag) => onChange({ ...action, text: action.text + tag })}
          />
        </div>
      );
    case "task":
      return (
        <div className="w-full">
          <input
            type="text"
            aria-label={t("Aufgabe")}
            placeholder={t("Was ist zu tun?")}
            value={action.title}
            maxLength={RULE_LIMITS.text}
            onChange={(event) =>
              onChange({ ...action, title: event.target.value })
            }
            className={inputClasses}
          />
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={action.needsPhoto}
              onChange={(event) =>
                onChange({ ...action, needsPhoto: event.target.checked })
              }
              className={checkClasses}
            />
            {t("Nur mit Foto fertig")}
          </label>
          <p className="text-gray-600">
            {t("Kommt in den aktuellen Schritt.")}
          </p>
        </div>
      );
    case "addPerson":
      return (
        <>
          {person(action.personId, (personId) =>
            onChange({ ...action, personId })
          )}
          <span className="text-gray-600">
            {t("darf lesen und schreiben.")}
          </span>
        </>
      );
    case "nextStep":
      return (
        <span className="text-gray-600">
          {t("Der Kunde bekommt davon keine E-Mail.")}
        </span>
      );
    case "setField": {
      const field = choices.fields.find(({ id }) => id === action.fieldId);
      return (
        <>
          <Pick
            label={t("Feld")}
            value={action.fieldId}
            empty={t(action.fieldId ? "Gibt es nicht mehr" : "Feld wählen")}
            options={choices.fields
              .filter(({ type }) => type !== "file")
              .map(({ id, label }) => [id, label] as const)}
            onChange={(fieldId) =>
              onChange({ kind: "setField", fieldId, value: null })
            }
          />
          {field && (
            <>
              <span>{t("auf")}</span>
              <FieldValuePick
                field={field}
                value={action.value}
                onChange={(value) => onChange({ ...action, value })}
              />
              <span className="text-gray-600">
                {t("Leer: Das Feld wird leer.")}
              </span>
            </>
          )}
        </>
      );
    }
    case "template":
      return (
        <Pick
          label={t("Vorlage")}
          value={action.templateKey}
          empty={t("Vorlage wählen")}
          options={choices.templates.map(
            ({ key, name }) => [key, name] as const
          )}
          onChange={(templateKey) => onChange({ ...action, templateKey })}
        />
      );
  }
};

/** „… dann …“ */
export const ActionsEditor = ({
  rule,
  choices,
  errors,
  onChange,
}: {
  rule: Rule;
  choices: RuleChoices;
  errors: Record<string, string | undefined>;
  onChange: (actions: RuleAction[]) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const { actions, trigger } = rule;
  const isForCompany = trigger.kind === "weekly" && trigger.each === "company";
  const kinds = (Object.entries(ACTION_KINDS) as [ActionKind, string][]).filter(
    ([kind]) =>
      (!isForCompany || WITHOUT_PROJECT.includes(kind)) &&
      (kind !== "setField" || choices.fields.length > 0) &&
      (kind !== "task" || isOn("stepTasks"))
  );
  return (
    <>
      <ol className="space-y-2">
        {actions.map((action, index) => (
          <RuleLine
            key={`${index}-${actions.length}`}
            title={t(ACTION_KINDS[action.kind])}
            error={t(errors[`actions.${index}`])}
            onRemove={() =>
              onChange(actions.filter((_, other) => other !== index))
            }
          >
            <ActionInputs
              action={action}
              choices={choices}
              isForCompany={isForCompany}
              onChange={(next) =>
                onChange(
                  actions.map((old, other) => (other === index ? next : old))
                )
              }
            />
          </RuleLine>
        ))}
      </ol>
      {errors.actions && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(errors.actions)}
        </p>
      )}
      {actions.length < RULE_LIMITS.actions && (
        <Pick
          label={t("Was die Regel tun soll")}
          className="mt-2"
          value={"" as ActionKind}
          empty={t(actions.length ? "Und dann noch …" : "Bitte wählen …")}
          options={t.all(kinds)}
          onChange={(kind) => onChange([...actions, EMPTY_ACTIONS[kind]])}
        />
      )}
    </>
  );
};
