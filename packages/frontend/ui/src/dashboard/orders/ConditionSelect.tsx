import { conditionWords } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import type { ValueTest } from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import {
  type StepCondition,
  TEMPLATE_CONDITIONS,
  type TemplateCondition,
} from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import { FieldTest, IS } from "../builder/rules/FieldTest";
import { Pick } from "../builder/rules/RuleInputs";
import { useProjectFields } from "../builder/rules/useProjectFields";
import { AnswerCondition, useFormQuestions } from "../forms/AnswerCondition";
import { useServices } from "../services/useServices";
import { inputClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const OWN_FIELD = "field";
const ANSWER = "answer";
const SERVICE = "service";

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
  onlyValues = false,
  onChange,
}: {
  value: StepCondition | null;
  label: string;
  /** Inside a service: only own fields and answers. */
  onlyValues?: boolean;
  onChange: (value: StepCondition | null) => void;
}) => {
  const t = useT();
  const { fields, ...names } = useProjectFields();
  const forms = useFormQuestions();
  const services = useServices();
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
  const changeService = (isIt: boolean, service: string) =>
    onChange({
      from: "service",
      key: "service",
      op: isIt ? "is" : "isNot",
      value: service || null,
      words: service
        ? conditionWords(
            { kind: "service", is: isIt, service },
            { service: (key) => services.find((own) => own.key === key)?.name }
          )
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
              : target.value === SERVICE
                ? changeService(true, "")
                : onChange((target.value || null) as TemplateCondition | null)
        }
        className={inputClasses}
      >
        <option value="">{t("immer")}</option>
        {!onlyValues &&
          (Object.keys(TEMPLATE_CONDITIONS) as TemplateCondition[]).map(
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
        {((services.length > 0 && !onlyValues) || test?.from === "service") && (
          <option value={SERVICE}>{t("wenn die Leistung passt …")}</option>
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
      {test?.from === "service" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-normal">
          <Pick
            label={t("Vergleich")}
            value={test.op === "isNot" ? "isNot" : "is"}
            options={t.all(IS)}
            onChange={(op) =>
              changeService(op === "is", String(test.value ?? ""))
            }
          />
          <Pick
            label={t("Leistung des Projekts")}
            value={String(test.value ?? "")}
            empty={t("Leistung wählen")}
            options={services.map(({ key, name }) => [key, name] as const)}
            onChange={(key) => changeService(test.op !== "isNot", key)}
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
