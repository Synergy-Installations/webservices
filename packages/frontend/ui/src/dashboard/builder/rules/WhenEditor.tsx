import {
  amountInput,
  CONDITION_KINDS,
  type ConditionKind,
  EMPTY_CONDITIONS,
  LATER_EVENTS,
  readTrigger,
  RULE_EVENTS,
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
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { parseEuro } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  SUBMIT_SOURCE_LABELS,
  type SubmitSource,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import { X } from "lucide-react";
import { focusRing, inputClasses } from "../../shared/page/classes";
import { checkClasses } from "../formClasses";
import { FieldTest, IS, SIZE } from "./FieldTest";
import { NumberInput, Pick } from "./RuleInputs";
import type { RuleChoices } from "./useRuleNames";
import { useT } from "../../shared/language/useT";

const entries = <K extends string>(labels: Record<K, string>) =>
  Object.entries(labels) as [K, string][];
const eventOptions = (events: readonly EventName[]) =>
  events.map((event) => [event, EVENT_LABELS[event]] as const);
/** „Wenn …“ */
export const TriggerEditor = ({
  trigger,
  onChange,
}: {
  trigger: RuleTrigger;
  onChange: (trigger: RuleTrigger) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
      <Pick
        label={t("Wann")}
        value={trigger.kind}
        options={t.all(entries(TRIGGER_KINDS))}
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
          label={t("Was passiert")}
          value={trigger.event}
          options={t.all(eventOptions(RULE_EVENTS))}
          onChange={(event) => onChange({ ...trigger, event })}
        />
      )}
      {trigger.kind === "after" && (
        <>
          <NumberInput
            label={t("Tage", "Feld")}
            text={String(trigger.days || "")}
            unit={t("Tage nach")}
            read={(text) => {
              const days = readNumber(text);
              return days === null ? null : Math.round(days);
            }}
            onChange={(days) => onChange({ ...trigger, days })}
          />
          <Pick
            label={t("Was passiert")}
            value={trigger.event}
            options={t.all(eventOptions(LATER_EVENTS))}
            onChange={(event) => onChange({ ...trigger, event })}
          />
        </>
      )}
      {trigger.kind === "weekly" && (
        <>
          <Pick
            label={t("Wochentag")}
            value={trigger.weekday}
            options={(
              Object.entries(WEEKDAYS) as unknown as [string, string][]
            ).map(([day, name]) => [Number(day) as Weekday, t(`am ${name}`)])}
            onChange={(weekday) => onChange({ ...trigger, weekday })}
          />
          <Pick
            label={t("Wofür")}
            value={trigger.each}
            options={[
              ["project", t("für jedes offene Projekt")],
              ["company", t("einmal für das Büro")],
            ]}
            onChange={(each) => onChange({ ...trigger, each })}
          />
          {trigger.each === "project" && isOn("dataImport") && (
            <p className="w-full text-sm text-gray-600">
              {t("Projekte aus einem Import sind nicht dabei.")}
            </p>
          )}
        </>
      )}
    </div>
  );
};

export const ConditionInputs = ({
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
  const t = useT();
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
                {t(SUBMIT_SOURCE_LABELS[source])}
              </label>
            )
          )}
        </span>
      );
    case "step":
      return (
        <>
          <Pick
            label={t("Vergleich")}
            value={condition.is ? "is" : "isNot"}
            options={t.all(IS)}
            onChange={(is) => onChange({ ...condition, is: is === "is" })}
          />
          <input
            type="text"
            aria-label={t("Schritt")}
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
    case "service":
      return (
        <>
          <Pick
            label={t("Vergleich")}
            value={condition.is ? "is" : "isNot"}
            options={t.all(IS)}
            onChange={(is) => onChange({ ...condition, is: is === "is" })}
          />
          <Pick
            label={t("Leistung des Projekts")}
            value={condition.service}
            empty={t("Leistung wählen")}
            options={choices.services.map(
              ({ key, name }) => [key, name] as const
            )}
            onChange={(service) => onChange({ ...condition, service })}
          />
        </>
      );
    case "power":
      return (
        <>
          <Pick
            label={t("Vergleich")}
            value={condition.op}
            options={t.all(SIZE)}
            onChange={(op) => onChange({ ...condition, op })}
          />
          <NumberInput
            label={t("Leistung")}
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
            label={t("Vergleich")}
            value={condition.op}
            options={t.all(SIZE)}
            onChange={(op) => onChange({ ...condition, op })}
          />
          <NumberInput
            label={t("Betrag")}
            text={amountInput(condition.cents)}
            unit={t("€ mit USt.")}
            read={parseEuro}
            onChange={(cents) => onChange({ ...condition, cents })}
          />
        </>
      );
    case "offerAnswered":
      return (
        <Pick
          label={t("Antwort")}
          value={condition.is ? "yes" : "no"}
          options={[
            ["no", t("fehlt noch")],
            ["yes", t("ist da")],
          ]}
          onChange={(is) => onChange({ ...condition, is: is === "yes" })}
        />
      );
    case "person":
      return (
        <>
          <Pick
            label={t("Person")}
            value={condition.personId}
            empty={t("Person wählen")}
            options={choices.people.map(({ id, name }) => [id, name] as const)}
            onChange={(personId) => onChange({ ...condition, personId })}
          />
          <Pick
            label={t("Vergleich")}
            value={condition.is ? "yes" : "no"}
            options={[
              ["yes", t("ist dabei")],
              ["no", t("ist nicht dabei")],
            ]}
            onChange={(is) => onChange({ ...condition, is: is === "yes" })}
          />
        </>
      );
    case "field":
      return (
        <FieldTest
          fields={choices.fields}
          test={condition}
          onChange={(test) => onChange({ kind: "field", ...test })}
        />
      );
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
}) => {
  const t = useT();
  return (
    <li className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="py-2 text-sm font-medium text-gray-900">{title}</p>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t(`„${title}“ entfernen`)}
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
};

/** „… und nur wenn …“ */
export const ConditionsEditor = ({
  rule,
  choices,
  errors,
  onChange,
}: {
  rule: { id: string; conditions: RuleCondition[] };
  choices: RuleChoices;
  errors: Record<string, string | undefined>;
  onChange: (conditions: RuleCondition[]) => void;
}) => {
  const t = useT();
  const { conditions, id } = rule;
  const kinds = entries(CONDITION_KINDS).filter(
    ([kind]) =>
      (kind !== "field" || choices.fields.length > 0) &&
      (kind !== "service" || choices.services.length > 0)
  );
  return (
    <>
      <ul className="space-y-2">
        {conditions.map((condition, index) => (
          <RuleLine
            // The order never changes, only the end does.
            key={`${index}-${conditions.length}`}
            title={t(CONDITION_KINDS[condition.kind])}
            error={t(errors[`conditions.${index}`])}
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
          label={t("Bedingung hinzufügen")}
          className="mt-2"
          value={"" as ConditionKind}
          empty={t(
            conditions.length ? "Noch eine …" : "Bedingung hinzufügen …"
          )}
          options={t.all(kinds)}
          onChange={(kind) => onChange([...conditions, EMPTY_CONDITIONS[kind]])}
        />
      )}
    </>
  );
};
