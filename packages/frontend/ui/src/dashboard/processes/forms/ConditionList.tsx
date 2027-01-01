import {
  CONDITION_KINDS,
  EMPTY_CONDITIONS,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  type AssistantBlock,
  EMPTY_EXTRA_CONDITIONS,
  EXTRA_CONDITION_KINDS,
  type ExtraCondition,
  isExtraCondition,
  PROCESS_LIMITS,
  type PathCondition,
  type PathConditionKind,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import type { ProcessInput } from "@com.synergy/frontend-backend-dashboard/processes/process";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Pick } from "../../builder/rules/RuleInputs";
import { ConditionInputs, RuleLine } from "../../builder/rules/WhenEditor";
import { inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";
import type { ProcessChoices } from "../useProcessChoices";
import { useEventOptions } from "./fields";

const IS = [
  ["is", "ist"],
  ["isNot", "ist nicht"],
] as const;

const MISSING = [
  ["yes", "es fehlt noch etwas"],
  ["no", "es ist alles da"],
] as const;

const ExtraInputs = ({
  condition,
  before,
  inputs,
  onChange,
}: {
  condition: ExtraCondition;
  before: readonly AssistantBlock[];
  inputs: readonly ProcessInput[];
  onChange: (condition: ExtraCondition) => void;
}) => {
  const t = useT();
  const events = useEventOptions();
  const { is } = condition;
  const isPick = (
    <Pick
      label={t("Vergleich")}
      value={is ? "is" : "isNot"}
      options={t.all(IS)}
      onChange={(next) => onChange({ ...condition, is: next === "is" })}
    />
  );
  switch (condition.kind) {
    case "result": {
      const answers = before
        .filter(({ result }) => result === "choice")
        .flatMap(({ id, options }) =>
          options.map((option) => [`${id}/${option}`, option] as const)
        );
      return (
        <>
          {isPick}
          <Pick
            label={t("Antwort")}
            value={`${condition.blockId}/${condition.option}`}
            empty={t("Antwort wählen")}
            options={answers}
            onChange={(chosen) => {
              const at = chosen.indexOf("/");
              onChange({
                ...condition,
                blockId: chosen.slice(0, at),
                option: chosen.slice(at + 1),
              });
            }}
          />
        </>
      );
    }
    case "happened":
      return (
        <>
          {isPick}
          <Pick
            label={t("Was passiert")}
            value={condition.event}
            options={events}
            onChange={(event) => onChange({ ...condition, event })}
          />
        </>
      );
    case "missing":
      return (
        <Pick
          label={t("Fehlt noch etwas?")}
          value={is ? "yes" : "no"}
          options={t.all(MISSING)}
          onChange={(next) => onChange({ ...condition, is: next === "yes" })}
        />
      );
    case "input":
      return (
        <>
          <Pick
            label={t("Angabe")}
            value={condition.key}
            empty={t("Angabe wählen")}
            options={inputs.map(({ key, name }) => [key, name || key] as const)}
            onChange={(key) => onChange({ ...condition, key })}
          />
          {isPick}
          <input
            type="text"
            aria-label={t("Wert")}
            value={condition.text}
            maxLength={PROCESS_LIMITS.text}
            onChange={(event) =>
              onChange({ ...condition, text: event.target.value })
            }
            className={`${inputClasses} !w-auto min-w-0 flex-1`}
          />
        </>
      );
  }
};

/** „Dieser Weg gilt, wenn …“: everything a rule can ask and some more. */
export const ConditionList = ({
  id,
  conditions,
  choices,
  before,
  inputs,
  hasProject,
  onChange,
}: {
  id: string;
  conditions: readonly PathCondition[];
  choices: ProcessChoices;
  /** Assistants whose answer is there by then. */
  before: readonly AssistantBlock[];
  inputs: readonly ProcessInput[];
  hasProject: boolean;
  onChange: (conditions: PathCondition[]) => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const labels: Record<PathConditionKind, string> = {
    ...EXTRA_CONDITION_KINDS,
    ...CONDITION_KINDS,
  };
  const isThere = (kind: PathConditionKind): boolean => {
    switch (kind) {
      case "result":
        return before.some(({ result }) => result === "choice");
      case "input":
        return inputs.length > 0;
      case "missing":
        return hasProject && isOn("customerRequests");
      case "field":
        return hasProject && choices.fields.length > 0;
      case "service":
        return hasProject && choices.services.length > 0;
      default:
        return hasProject;
    }
  };
  const change = (index: number, next: PathCondition) =>
    onChange(conditions.map((old, at) => (at === index ? next : old)));
  return (
    <>
      <ul className="space-y-2">
        {conditions.map((condition, index) => (
          <RuleLine
            key={`${index}-${conditions.length}`}
            title={t(labels[condition.kind])}
            onRemove={() =>
              onChange(conditions.filter((_, at) => at !== index))
            }
          >
            {isExtraCondition(condition) ? (
              <ExtraInputs
                condition={condition}
                before={before}
                inputs={inputs}
                onChange={(next) => change(index, next)}
              />
            ) : (
              <ConditionInputs
                condition={condition}
                choices={choices}
                listId={`${id}-steps-${index}`}
                onChange={(next) => change(index, next)}
              />
            )}
          </RuleLine>
        ))}
      </ul>
      {conditions.length < PROCESS_LIMITS.conditions && (
        <Pick
          label={t("Bedingung hinzufügen")}
          className="mt-2"
          value={"" as PathConditionKind}
          empty={t(
            conditions.length ? "Noch eine …" : "Bedingung hinzufügen …"
          )}
          options={(Object.keys(labels) as PathConditionKind[])
            .filter(isThere)
            .map((kind) => [kind, t(labels[kind])] as const)}
          onChange={(kind) =>
            onChange([
              ...conditions,
              { ...EMPTY_CONDITIONS, ...EMPTY_EXTRA_CONDITIONS }[kind],
            ])
          }
        />
      )}
    </>
  );
};
