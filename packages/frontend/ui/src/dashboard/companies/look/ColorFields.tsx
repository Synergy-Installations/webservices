"use client";

import { useId } from "react";
import {
  COLOR_FIELDS,
  type ColorField,
  colorProblem,
  type CompanyColors,
  readColor,
} from "@com.synergy/frontend-backend-dashboard/companies/look";
import { ActionButton } from "../../offers/fields";
import { inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/**
 * Main and accent colour, with a check whether people can read what stands
 * on them. Holds nothing itself: `value` is what was typed so far.
 */
export const ColorFields = ({
  value,
  onChange,
  errors = {},
}: {
  value: CompanyColors;
  onChange: (value: CompanyColors) => void;
  /** Sentences of the server. */
  errors?: Partial<Record<string, string>>;
}) => {
  const t = useT();
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {(Object.keys(COLOR_FIELDS) as ColorField[]).map((field) => (
        <Field
          key={field}
          field={field}
          value={value[field]}
          error={t(errors[field])}
          onChange={(next) => onChange({ ...value, [field]: next })}
        />
      ))}
    </div>
  );
};

const Field = ({
  field,
  value,
  error,
  onChange,
}: {
  field: ColorField;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) => {
  const t = useT();
  const id = useId();
  const { label, help, standard } = COLOR_FIELDS[field];
  const problem = colorProblem(field, value);
  const sentence = problem?.message ?? error;
  return (
    <div className="min-w-0 text-sm text-gray-900">
      <label htmlFor={id} className="mb-1 block">
        {t(label)}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={t(`${label} auswählen`)}
          value={readColor(value) ?? standard}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-gray-400 bg-white p-1"
        />
        <input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={7}
          placeholder={t("Standard")}
          value={value}
          aria-invalid={!!sentence}
          aria-describedby={`${id}-text`}
          onChange={(event) => onChange(event.target.value)}
          className={`${inputClasses} ${sentence ? "!border-red-600" : ""}`}
        />
      </div>
      <p
        id={`${id}-text`}
        className={`mt-1 ${sentence ? "text-red-700" : "text-gray-600"}`}
      >
        {t(sentence) ?? help}
      </p>
      <div className="mt-1 flex flex-wrap gap-2 empty:hidden">
        {problem?.suggestion && (
          <ActionButton onClick={() => onChange(problem.suggestion!)}>
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded border border-gray-300"
              style={{ backgroundColor: problem.suggestion }}
            />
            {t("Etwas dunkler nehmen")}
          </ActionButton>
        )}
        {value && (
          <ActionButton variant="quiet" onClick={() => onChange("")}>
            {t("Standard verwenden")}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

export default ColorFields;
