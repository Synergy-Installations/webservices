import type { CustomField } from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import {
  asksNothing,
  type ValueTest,
} from "@com.synergy/frontend-backend-dashboard/builder/valueConditions";
import { FieldValuePick, Pick } from "./RuleInputs";
import { useT } from "../../shared/language/useT";

export const SIZE = [
  ["min", "mindestens"],
  ["max", "höchstens"],
] as const;

export const IS = [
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

/** „Dach ist Flachdach“: a field, a question, a value. */
export const FieldTest = ({
  fields,
  test,
  onChange,
}: {
  fields: readonly CustomField[];
  test: ValueTest & { fieldId: string };
  onChange: (test: ValueTest & { fieldId: string }) => void;
}) => {
  const t = useT();
  const { fieldId, op, value } = test;
  const field = fields.find(({ id }) => id === fieldId);
  return (
    <>
      <Pick
        label={t("Feld")}
        value={fieldId}
        empty={t(fieldId ? "Gibt es nicht mehr" : "Feld wählen")}
        options={fields.map(({ id, label }) => [id, label] as const)}
        onChange={(next) => {
          const chosen = fields.find(({ id }) => id === next);
          onChange({
            fieldId: next,
            op: chosen ? fieldQuestions(chosen)[0][0] : "is",
            value: null,
          });
        }}
      />
      {field && (
        <Pick
          label={t("Vergleich")}
          value={op}
          options={t.all(fieldQuestions(field))}
          onChange={(next) => onChange({ fieldId, op: next, value })}
        />
      )}
      {field && !asksNothing(op) && (
        <FieldValuePick
          field={field}
          value={value}
          onChange={(next) => onChange({ fieldId, op, value: next })}
        />
      )}
    </>
  );
};
