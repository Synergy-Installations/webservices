import { conditionWords } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import type { ValueTest } from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import {
  type StepCondition,
  TEMPLATE_CONDITIONS,
  type TemplateCondition,
} from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import { FieldTest } from "../builder/rules/FieldTest";
import { useProjectFields } from "../builder/rules/useProjectFields";
import { AnswerCondition, useFormQuestions } from "../forms/AnswerCondition";
import { inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const OWN_FIELD = "field";
const ANSWER = "answer";

const NO_ANSWER_YET: StepCondition = {
  from: "answer",
  key: "",
  op: "is",
  value: null,
  words: "",
};

/** When a step or a task of a Vorlage is proposed. */
export const ConditionSelect = ({
  value,
  label,
  onChange,
}: {
  value: StepCondition | null;
  label: string;
  onChange: (value: StepCondition | null) => void;
}) => {
  const t = useT();
  const { fields, ...names } = useProjectFields();
  const forms = useFormQuestions();
  const test = value && typeof value !== "string" ? value : null;
  const change = (next: ValueTest & { fieldId: string }) =>
    onChange({
      from: "field",
      key: next.fieldId,
      op: next.op,
      value: next.value,
      words: next.fieldId
        ? conditionWords({ kind: "field", ...next }, names)
        : "",
    });
  return (
    <div className="min-w-0">
      <select
        aria-label={label}
        value={test ? test.from : ((value as string | null) ?? "")}
        onChange={({ target }) =>
          target.value === OWN_FIELD
            ? change({ fieldId: "", op: "is", value: null })
            : target.value === ANSWER
              ? onChange(NO_ANSWER_YET)
              : onChange((target.value || null) as TemplateCondition | null)
        }
        className={inputClasses}
      >
        <option value="">{t("immer")}</option>
        {(Object.keys(TEMPLATE_CONDITIONS) as TemplateCondition[]).map(
          (key) => (
            <option key={key} value={key}>
              {t(TEMPLATE_CONDITIONS[key].label)}
            </option>
          )
        )}
        {(fields.length > 0 || test?.from === "field") && (
          <option value={OWN_FIELD}>
            {t("wenn ein eigenes Feld passt …")}
          </option>
        )}
        {(forms.length > 0 || test?.from === "answer") && (
          <option value={ANSWER}>
            {t(
              forms.length || !test?.words
                ? "wenn eine Antwort im Fragebogen passt …"
                : `wenn gilt: ${test.words}`
            )}
          </option>
        )}
      </select>
      {test?.from === "field" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-normal">
          <FieldTest
            fields={fields}
            test={{ fieldId: test.key, op: test.op, value: test.value }}
            onChange={change}
          />
        </div>
      )}
      {test?.from === "answer" && forms.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-normal">
          <AnswerCondition
            forms={forms}
            chosen={test.key}
            test={test}
            onChange={(key, { op, value: answer }, words) =>
              onChange({ from: "answer", key, op, value: answer, words })
            }
          />
        </div>
      )}
    </div>
  );
};

export default ConditionSelect;
