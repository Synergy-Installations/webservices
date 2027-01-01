import {
  ACTION_KINDS,
  type ActionKind,
  EMPTY_ACTIONS,
  type Rule,
  RULE_LIMITS,
  RULE_REQUEST_KINDS,
  type RuleAction,
  WITHOUT_PROJECT,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  REQUEST_KINDS,
  REQUEST_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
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
const FROM_WHOM = { customer: "vom Kunden", crew: "vom Montageteam" } as const;

const FOR_RULES =
  "Diese E-Mail geht ohne Rückfrage an Kunden, jedes Mal, wenn die Regel läuft. Bitte vorher ausprobieren, wie oft das wäre.";

/** What goes to customers without anybody in between needs a clear yes. */
export const WithoutAsking = ({
  text = FOR_RULES,
  isConfirmed,
  onConfirm,
}: {
  text?: string;
  isConfirmed: boolean;
  onConfirm: (isConfirmed: boolean) => void;
}) => {
  const t = useT();
  return (
    <div className="rounded-lg bg-amber-50 p-3 text-amber-900">
      <p className="flex gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
        <span>{t(text)}</span>
      </p>
      <label className="mt-1 flex min-h-[44px] cursor-pointer items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={isConfirmed}
          onChange={(event) => onConfirm(event.target.checked)}
          className={checkClasses}
        />
        {t("Ja, das soll so sein")}
      </label>
    </div>
  );
};

export const ActionInputs = ({
  action,
  choices,
  isForCompany,
  placeholders,
  askText,
  onChange,
}: {
  action: RuleAction;
  choices: RuleChoices;
  /** Not about one project. */
  isForCompany: boolean;
  /** Further {{…}}, never for customers. */
  placeholders?: readonly (readonly [string, string])[];
  /** What a clear yes is needed for, if not for a rule. */
  askText?: string;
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
            more={action.to === "customer" ? undefined : placeholders}
            onInsert={(tag) => onChange({ ...action, body: action.body + tag })}
          />
          {action.to === "customer" && (
            <WithoutAsking
              text={askText}
              isConfirmed={action.confirmed}
              onConfirm={(confirmed) => onChange({ ...action, confirmed })}
            />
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
            more={placeholders}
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
    case "request":
      return (
        <div className="w-full space-y-2">
          <div className="flex flex-wrap gap-2">
            <Pick
              label={t("Was?")}
              value={action.what}
              options={t.all(
                RULE_REQUEST_KINDS.map(
                  (kind) => [kind, REQUEST_KINDS[kind]] as const
                )
              )}
              onChange={(what) => onChange({ ...action, what })}
            />
            <Pick
              label={t("Von wem?")}
              value={action.to}
              options={t.all([
                ["customer", FROM_WHOM.customer],
                ["crew", FROM_WHOM.crew],
              ])}
              onChange={(to) => onChange({ ...action, to, confirmed: false })}
            />
          </div>
          <input
            type="text"
            aria-label={t("Was wird gebraucht?")}
            placeholder={t("z. B. Foto vom Zählerkasten")}
            value={action.title}
            maxLength={REQUEST_LIMITS.title}
            onChange={(event) =>
              onChange({ ...action, title: event.target.value })
            }
            className={inputClasses}
          />
          <textarea
            aria-label={t("Hinweis (freiwillig)")}
            placeholder={t("Hinweis (freiwillig)")}
            rows={2}
            value={action.hint}
            maxLength={REQUEST_LIMITS.hint}
            onChange={(event) =>
              onChange({ ...action, hint: event.target.value })
            }
            className={inputClasses}
          />
          <label className="flex min-h-[44px] flex-wrap items-center gap-2">
            {t("Zeit zum Abgeben")}
            <input
              type="number"
              min={0}
              max={RULE_LIMITS.days}
              value={action.days}
              onChange={(event) =>
                onChange({
                  ...action,
                  days: Math.max(
                    0,
                    Math.round(Number(event.target.value) || 0)
                  ),
                })
              }
              className={`${inputClasses} !w-24`}
            />
            {t("Tage (0: ohne Frist)")}
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={action.isRequired}
              onChange={(event) =>
                onChange({ ...action, isRequired: event.target.checked })
              }
              className={checkClasses}
            />
            {t("Muss da sein")}
          </label>
          {action.to === "customer" && (
            <WithoutAsking
              text={askText}
              isConfirmed={action.confirmed}
              onConfirm={(confirmed) => onChange({ ...action, confirmed })}
            />
          )}
        </div>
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
      (kind !== "task" || isOn("stepTasks")) &&
      (kind !== "request" || isOn("customerRequests"))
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
