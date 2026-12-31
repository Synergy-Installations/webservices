import type { CustomField } from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import {
  amountInput,
  CONDITION_KINDS,
  type ConditionKind,
  EMPTY_CONDITIONS,
  LATER_EVENTS,
  readTrigger,
  RULE_EVENTS,
  type Rule,
  RULE_LIMITS,
  type RuleCondition,
  type RuleTrigger,
  TRIGGER_KINDS,
  type Weekday,
  WEEKDAYS,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  EVENT_LABELS,
  type EventName,
} from "@com.synergy/frontend-backend-dashboard/platform/eventNames";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { parseEuro } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  SUBMIT_SOURCE_LABELS,
  type SubmitSource,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import { X } from "lucide-react";
import { focusRing, inputClasses } from "../../shared/page/classes";
import { checkClasses } from "../formClasses";
import { FieldValuePick, NumberInput, Pick } from "./RuleInputs";
import type { RuleChoices } from "./useRuleNames";

const entries = <K extends string>(labels: Record<K, string>) =>
  Object.entries(labels) as [K, string][];
const eventOptions = (events: readonly EventName[]) =>
  events.map((event) => [event, EVENT_LABELS[event]] as const);
const SIZE = [
  ["min", "mindestens"],
  ["max", "höchstens"],
] as const;

/** „Wenn …“ */
export const TriggerEditor = ({
  trigger,
  onChange,
}: {
  trigger: RuleTrigger;
  onChange: (trigger: RuleTrigger) => void;
}) => (
  <div className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
    <Pick
      label="Wann"
      value={trigger.kind}
      options={entries(TRIGGER_KINDS)}
      onChange={(kind) =>
        onChange(
          readTrigger({
            days: 5,
            weekday: 1,
            ...trigger,
            kind,
          })
        )
      }
    />
    {trigger.kind === "event" && (
      <Pick
        label="Was passiert"
        value={trigger.event}
        options={eventOptions(RULE_EVENTS)}
        onChange={(event) => onChange({ ...trigger, event })}
      />
    )}
    {trigger.kind === "after" && (
      <>
        <NumberInput
          label="Tage"
          text={String(trigger.days || "")}
          unit="Tage nach"
          read={(text) => {
            const days = readNumber(text);
            return days === null ? null : Math.round(days);
          }}
          onChange={(days) => onChange({ ...trigger, days })}
        />
        <Pick
          label="Was passiert"
          value={trigger.event}
          options={eventOptions(LATER_EVENTS)}
          onChange={(event) => onChange({ ...trigger, event })}
        />
      </>
    )}
    {trigger.kind === "weekly" && (
      <>
        <Pick
          label="Wochentag"
          value={trigger.weekday}
          options={(
            Object.entries(WEEKDAYS) as unknown as [string, string][]
          ).map(([day, name]) => [Number(day) as Weekday, `am ${name}`])}
          onChange={(weekday) => onChange({ ...trigger, weekday })}
        />
        <Pick
          label="Wofür"
          value={trigger.each}
          options={[
            ["project", "für jedes offene Projekt"],
            ["company", "einmal für das Büro"],
          ]}
          onChange={(each) => onChange({ ...trigger, each })}
        />
      </>
    )}
  </div>
);

const IS = [
  ["is", "ist"],
  ["isNot", "ist nicht"],
] as const;
const THERE = [
  ["filled", "ist ausgefüllt"],
  ["empty", "ist leer"],
] as const;

/** What one can ask about a field of this type. */
function fieldQuestions({ type }: CustomField) {
  switch (type) {
    case "number":
      return [["is", "ist genau"], ...SIZE, ...THERE] as const;
    case "date":
      return [
        ["min", "ab"],
        ["max", "bis"],
        ["is", "ist genau am"],
        ...THERE,
      ] as const;
    case "yesNo":
      return [["is", "ist"], ...THERE] as const;
    case "file":
      return THERE;
    default:
      return [...IS, ...THERE] as const;
  }
}

const ConditionInputs = ({
  condition,
  choices,
  listId,
  onChange,
}: {
  condition: RuleCondition;
  choices: RuleChoices;
  listId: string;
  onChange: (condition: RuleCondition) => void;
}) => {
  switch (condition.kind) {
    case "source":
      return (
        <span className="flex flex-wrap gap-x-4">
          {(Object.keys(SUBMIT_SOURCE_LABELS) as SubmitSource[]).map(
            (source) => (
              <label
                key={source}
                className="flex min-h-[44px] cursor-pointer items-center gap-2"
              >
                <input
                  type="checkbox"
                  checked={condition.sources.includes(source)}
                  onChange={(event) =>
                    onChange({
                      ...condition,
                      sources: event.target.checked
                        ? [...condition.sources, source]
                        : condition.sources.filter((other) => other !== source),
                    })
                  }
                  className={checkClasses}
                />
                {SUBMIT_SOURCE_LABELS[source]}
              </label>
            )
          )}
        </span>
      );
    case "step":
      return (
        <>
          <Pick
            label="Vergleich"
            value={condition.is ? "is" : "isNot"}
            options={IS}
            onChange={(is) => onChange({ ...condition, is: is === "is" })}
          />
          <input
            type="text"
            aria-label="Schritt"
            list={listId}
            value={condition.title}
            maxLength={300}
            onChange={(event) =>
              onChange({ ...condition, title: event.target.value })
            }
            className={`${inputClasses} !w-auto min-w-0 flex-1`}
          />
          <datalist id={listId}>
            {choices.stepTitles.map((title) => (
              <option key={title} value={title} />
            ))}
          </datalist>
        </>
      );
    case "power":
      return (
        <>
          <Pick
            label="Vergleich"
            value={condition.op}
            options={SIZE}
            onChange={(op) => onChange({ ...condition, op })}
          />
          <NumberInput
            label="Leistung"
            text={
              condition.value ? String(condition.value).replace(".", ",") : ""
            }
            unit="kWp"
            read={readNumber}
            onChange={(value) => onChange({ ...condition, value })}
          />
        </>
      );
    case "amount":
      return (
        <>
          <Pick
            label="Vergleich"
            value={condition.op}
            options={SIZE}
            onChange={(op) => onChange({ ...condition, op })}
          />
          <NumberInput
            label="Betrag"
            text={amountInput(condition.cents)}
            unit="€ mit USt."
            read={parseEuro}
            onChange={(cents) => onChange({ ...condition, cents })}
          />
        </>
      );
    case "offerAnswered":
      return (
        <Pick
          label="Antwort"
          value={condition.is ? "yes" : "no"}
          options={[
            ["no", "fehlt noch"],
            ["yes", "ist da"],
          ]}
          onChange={(is) => onChange({ ...condition, is: is === "yes" })}
        />
      );
    case "person":
      return (
        <>
          <Pick
            label="Person"
            value={condition.personId}
            empty="Person wählen"
            options={choices.people.map(({ id, name }) => [id, name] as const)}
            onChange={(personId) => onChange({ ...condition, personId })}
          />
          <Pick
            label="Vergleich"
            value={condition.is ? "yes" : "no"}
            options={[
              ["yes", "ist dabei"],
              ["no", "ist nicht dabei"],
            ]}
            onChange={(is) => onChange({ ...condition, is: is === "yes" })}
          />
        </>
      );
    case "field": {
      const field = choices.fields.find(({ id }) => id === condition.fieldId);
      return (
        <>
          <Pick
            label="Feld"
            value={condition.fieldId}
            empty={condition.fieldId ? "Gibt es nicht mehr" : "Feld wählen"}
            options={choices.fields.map(
              ({ id, label }) => [id, label] as const
            )}
            onChange={(fieldId) => {
              const next = choices.fields.find(({ id }) => id === fieldId);
              onChange({
                kind: "field",
                fieldId,
                op: next ? fieldQuestions(next)[0][0] : "is",
                value: null,
              });
            }}
          />
          {field && (
            <Pick
              label="Vergleich"
              value={condition.op}
              options={fieldQuestions(field)}
              onChange={(op) => onChange({ ...condition, op })}
            />
          )}
          {field && !["filled", "empty"].includes(condition.op) && (
            <FieldValuePick
              field={field}
              value={condition.value}
              onChange={(value) => onChange({ ...condition, value })}
            />
          )}
        </>
      );
    }
  }
};

/** One line of a list, with a button to take it out. */
export const RuleLine = ({
  title,
  error,
  onRemove,
  children,
}: {
  title: string;
  error?: string;
  onRemove: () => void;
  children?: React.ReactNode;
}) => (
  <li className="rounded-lg border border-gray-200 bg-white p-3">
    <div className="flex items-start justify-between gap-2">
      <p className="py-2 text-sm font-medium text-gray-900">{title}</p>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`„${title}“ entfernen`}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
    </div>
    <div className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
      {children}
    </div>
    {error && (
      <p role="alert" className="mt-2 text-sm text-red-700">
        {error}
      </p>
    )}
  </li>
);

/** „… und nur wenn …“ */
export const ConditionsEditor = ({
  rule,
  choices,
  errors,
  onChange,
}: {
  rule: Rule;
  choices: RuleChoices;
  errors: Record<string, string | undefined>;
  onChange: (conditions: RuleCondition[]) => void;
}) => {
  const { conditions, id } = rule;
  const kinds = entries(CONDITION_KINDS).filter(
    ([kind]) => kind !== "field" || choices.fields.length > 0
  );
  return (
    <>
      <ul className="space-y-2">
        {conditions.map((condition, index) => (
          <RuleLine
            // The order never changes, only the end does.
            key={`${index}-${conditions.length}`}
            title={CONDITION_KINDS[condition.kind]}
            error={errors[`conditions.${index}`]}
            onRemove={() =>
              onChange(conditions.filter((_, other) => other !== index))
            }
          >
            <ConditionInputs
              condition={condition}
              choices={choices}
              listId={`${id}-steps-${index}`}
              onChange={(next) =>
                onChange(
                  conditions.map((old, other) => (other === index ? next : old))
                )
              }
            />
          </RuleLine>
        ))}
      </ul>
      {conditions.length < RULE_LIMITS.conditions && (
        <Pick
          label="Bedingung hinzufügen"
          className="mt-2"
          value={"" as ConditionKind}
          empty={conditions.length ? "Noch eine …" : "Bedingung hinzufügen …"}
          options={kinds}
          onChange={(kind) => onChange([...conditions, EMPTY_CONDITIONS[kind]])}
        />
      )}
    </>
  );
};
