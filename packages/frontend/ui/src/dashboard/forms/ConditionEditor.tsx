import { Plus, X } from "lucide-react";
import {
  asksNothing,
  type PlainValue,
  type ValueTest,
} from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import {
  canBeAsked,
  firstTest,
  testsFor,
} from "@com.synergy/frontend-backend-dashboard/forms/conditionChoices";
import {
  type AnswerTest,
  type ConditionGroup,
  type FormCondition,
  isGroup,
  MAX_CONDITION_DEPTH,
} from "@com.synergy/frontend-backend-dashboard/forms/conditions";
import type { FormQuestion } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { hasOptions } from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import { questionName } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { Pick } from "../builder/rules/RuleInputs";
import { ActionButton } from "../offers/fields";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const JOINS = [
  ["all", "Alles davon muss zutreffen"],
  ["any", "Eines davon genügt"],
] as const;

/** The answer a test compares with, in the field that fits the question. */
export const TestValue = ({
  question,
  value,
  onChange,
}: {
  question: FormQuestion;
  value: PlainValue;
  onChange: (value: PlainValue) => void;
}) => {
  const t = useT();
  const label = t(`Antwort auf „${questionName(question, t)}“`);
  if (question.kind === "yesNo") {
    return (
      <Pick
        label={label}
        value={value === null ? "" : String(value)}
        empty={t("Bitte wählen")}
        options={[
          ["true", t("Ja")],
          ["false", t("Nein")],
        ]}
        onChange={(next) => onChange(next === "true")}
      />
    );
  }
  if (hasOptions(question.kind)) {
    return (
      <Pick
        label={label}
        value={String(value ?? "")}
        empty={t(value ? "Gibt es nicht mehr" : "Bitte wählen")}
        options={question.options.map(
          ({ key, label: name }) =>
            [key, name.trim() || t("(noch leer)")] as const
        )}
        onChange={onChange}
      />
    );
  }
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <input
        type={question.kind === "date" ? "date" : "text"}
        inputMode={question.kind === "number" ? "decimal" : undefined}
        aria-label={label}
        value={String(value ?? "")}
        maxLength={300}
        onChange={(event) => onChange(event.target.value || null)}
        className={`${inputClasses} !w-auto min-w-0`}
      />
      {question.unit && <span className="text-gray-700">{question.unit}</span>}
    </span>
  );
};

/** „Dach ist Flachdach“: a question, how to compare, an answer. */
export const TestFields = ({
  questions,
  chosen,
  test,
  onChange,
}: {
  questions: readonly FormQuestion[];
  /** Key of the question, "" as long as none is chosen. */
  chosen: string;
  test: ValueTest;
  onChange: (question: FormQuestion, test: ValueTest) => void;
}) => {
  const t = useT();
  const question = questions.find(({ key }) => key === chosen);
  return (
    <>
      <Pick
        label={t("Frage")}
        value={chosen}
        empty={t(chosen ? "Gibt es hier nicht" : "Frage wählen")}
        options={questions
          .filter(({ kind }) => canBeAsked(kind))
          .map((entry) => [entry.key, questionName(entry, t)] as const)}
        onChange={(key) => {
          const next = questions.find((entry) => entry.key === key);
          if (next) onChange(next, firstTest(next));
        }}
      />
      {question && (
        <Pick
          label={t("Vergleich")}
          value={test.op}
          options={t.all(testsFor(question))}
          onChange={(op) =>
            onChange(question, {
              op,
              value: asksNothing(op) ? null : test.value,
            })
          }
        />
      )}
      {question && !asksNothing(test.op) && (
        <TestValue
          question={question}
          value={test.value}
          onChange={(value) => onChange(question, { op: test.op, value })}
        />
      )}
    </>
  );
};

const Test = ({
  test,
  questions,
  onChange,
  onRemove,
}: {
  test: AnswerTest;
  questions: readonly FormQuestion[];
  onChange: (test: AnswerTest) => void;
  onRemove: () => void;
}) => {
  const t = useT();
  return (
    <div className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
        <TestFields
          questions={questions}
          chosen={test.question}
          test={test}
          onChange={(question, next) =>
            onChange({ ...next, question: question.key })
          }
        />
      </div>
      <button
        type="button"
        onClick={onRemove}
        className={buttonClasses("quiet", "px-2.5")}
      >
        <X className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{t("Bedingung entfernen")}</span>
      </button>
    </div>
  );
};

const newTest = (questions: readonly FormQuestion[]): AnswerTest | null => {
  // Usually it depends on the question right before.
  const question = questions.filter(({ kind }) => canBeAsked(kind)).at(-1);
  return question ? { ...firstTest(question), question: question.key } : null;
};

const Group = ({
  group,
  depth,
  questions,
  onChange,
}: {
  group: ConditionGroup;
  depth: number;
  questions: readonly FormQuestion[];
  /** Null: nothing is left in it. */
  onChange: (group: ConditionGroup | null) => void;
}) => {
  const t = useT();
  const put = (of: FormCondition[]) =>
    onChange(of.length ? { ...group, of } : null);
  const add = (part: FormCondition | null) => part && put([...group.of, part]);
  return (
    <div
      role="group"
      aria-label={t(depth === 1 ? "Bedingungen" : "Gruppe von Bedingungen")}
      className={`flex flex-col gap-2 ${
        depth > 1 ? "rounded-lg border-l-4 border-cyan-700/40 pl-3" : ""
      }`}
    >
      {group.of.length > 1 && (
        <Pick
          label={t("Wie viele davon zutreffen müssen")}
          value={group.join}
          options={t.all(JOINS)}
          onChange={(join) => onChange({ ...group, join })}
        />
      )}
      {group.of.map((part, index) => {
        const replace = (next: FormCondition | null) =>
          put(
            group.of.flatMap((entry, at) =>
              at === index ? (next ? [next] : []) : [entry]
            )
          );
        // Conditions have no key of their own; their place is one.
        const key = `${depth}-${index}`;
        return isGroup(part) ? (
          <Group
            key={key}
            group={part}
            depth={depth + 1}
            questions={questions}
            onChange={replace}
          />
        ) : (
          <Test
            key={key}
            test={part}
            questions={questions}
            onChange={replace}
            onRemove={() => replace(null)}
          />
        );
      })}
      <div className="flex flex-wrap gap-2">
        <ActionButton
          variant="flush"
          icon={Plus}
          onClick={() => add(newTest(questions))}
        >
          {t("Noch eine Bedingung")}
        </ActionButton>
        {depth < MAX_CONDITION_DEPTH && group.of.length > 1 && (
          <ActionButton
            variant="quiet"
            icon={Plus}
            onClick={() => {
              const test = newTest(questions);
              // The other way round: that is what a group is for.
              const join = group.join === "all" ? "any" : "all";
              add(test && { join, of: [test, test] });
            }}
          >
            {t("Gruppe")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

/** „Nur zeigen, wenn …“ and „weiter zu …, wenn …“. */
export const ConditionEditor = ({
  value,
  questions,
  add,
  onChange,
}: {
  value: FormCondition | null;
  /** What one can ask about at this place. */
  questions: readonly FormQuestion[];
  /** Label of the button for the first one. */
  add: string;
  onChange: (value: FormCondition | null) => void;
}) => {
  const t = useT();
  if (!value) {
    return newTest(questions) ? (
      <ActionButton icon={Plus} onClick={() => onChange(newTest(questions))}>
        {add}
      </ActionButton>
    ) : (
      <p className="text-sm text-gray-600">
        {t("Davor gibt es noch keine Frage, von der es abhängen könnte.")}
      </p>
    );
  }
  return (
    <Group
      group={isGroup(value) ? value : { join: "all", of: [value] }}
      depth={1}
      questions={questions}
      onChange={(group) =>
        onChange(group?.of.length === 1 ? group.of[0] : group)
      }
    />
  );
};

export default ConditionEditor;
