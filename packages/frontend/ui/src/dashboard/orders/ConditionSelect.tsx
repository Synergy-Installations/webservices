import { conditionWords } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import type { ValueTest } from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import {
  type StepCondition,
  TEMPLATE_CONDITIONS,
  type TemplateCondition,
} from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import { FieldTest } from "../builder/rules/FieldTest";
import { useProjectFields } from "../builder/rules/useProjectFields";
import { inputClasses } from "../shared/page/classes";

const OWN_FIELD = "field";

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
  const { fields, ...names } = useProjectFields();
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
        value={test ? OWN_FIELD : ((value as string | null) ?? "")}
        onChange={(event) =>
          event.target.value === OWN_FIELD
            ? change({ fieldId: "", op: "is", value: null })
            : onChange((event.target.value || null) as TemplateCondition | null)
        }
        className={inputClasses}
      >
        <option value="">immer</option>
        {(Object.keys(TEMPLATE_CONDITIONS) as TemplateCondition[]).map(
          (key) => (
            <option key={key} value={key}>
              {TEMPLATE_CONDITIONS[key].label}
            </option>
          )
        )}
        {(fields.length > 0 || test) && (
          <option value={OWN_FIELD}>
            {test?.from === "answer"
              ? `wenn gilt: ${test.words}`
              : "wenn ein eigenes Feld passt …"}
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
    </div>
  );
};

export default ConditionSelect;
