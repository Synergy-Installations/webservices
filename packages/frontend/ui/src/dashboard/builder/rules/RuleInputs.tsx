import type { CustomField } from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { RULE_PLACEHOLDERS } from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { useState } from "react";
import { focusRing, inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** A choice in the sentence of a rule. */
export const Pick = <K extends string | number>({
  label,
  value,
  options,
  empty,
  onChange,
  className = "",
}: {
  label: string;
  value: K;
  options: readonly (readonly [K, string])[];
  /** Shown while nothing is chosen. */
  empty?: string;
  onChange: (value: K) => void;
  className?: string;
}) => (
  <select
    aria-label={label}
    value={value}
    onChange={(event) => {
      const chosen = options.find(
        ([key]) => String(key) === event.target.value
      );
      if (chosen) onChange(chosen[0]);
    }}
    className={`${inputClasses} !w-auto min-w-0 max-w-full ${className}`}
  >
    {empty !== undefined && !options.some(([key]) => key === value) && (
      <option value={value}>{empty}</option>
    )}
    {options.map(([key, name]) => (
      <option key={key} value={key}>
        {name}
      </option>
    ))}
  </select>
);

/** Keeps what is typed („9,“), hands on the number. */
export const NumberInput = ({
  label,
  text,
  unit,
  read,
  onChange,
}: {
  label: string;
  /** What stands there at first. */
  text: string;
  unit: string;
  read: (text: string) => number | null;
  onChange: (value: number) => void;
}) => {
  const [typed, setTyped] = useState(text);
  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          onChange(read(event.target.value) ?? 0);
        }}
        className={`${inputClasses} !w-28`}
      />
      <span className="text-gray-700">{unit}</span>
    </span>
  );
};

/** The value of an own field, for „ist …“ and „auf … setzen“. */
export const FieldValuePick = ({
  field,
  value,
  onChange,
}: {
  field: CustomField;
  value: string | number | boolean | null;
  onChange: (value: string | number | boolean | null) => void;
}) => {
  const t = useT();
  if (field.type === "yesNo") {
    return (
      <Pick
        label={field.label}
        value={value === null ? "" : String(value)}
        empty={t("Bitte wählen")}
        options={[
          ["true", t("Ja")],
          ["false", t("Nein")],
        ]}
        onChange={(answer) => onChange(answer === "true")}
      />
    );
  }
  if (field.type === "choice" || field.type === "choices") {
    return (
      <Pick
        label={field.label}
        value={String(value ?? "")}
        empty={t("Bitte wählen")}
        options={field.options
          .filter(({ isRetired }) => !isRetired)
          .map(({ id, label }) => [id, label] as const)}
        onChange={onChange}
      />
    );
  }
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <input
        type={field.type === "date" ? "date" : "text"}
        inputMode={field.type === "number" ? "decimal" : undefined}
        aria-label={field.label}
        value={String(value ?? "")}
        maxLength={300}
        onChange={(event) => onChange(event.target.value || null)}
        className={`${inputClasses} !w-auto min-w-0`}
      />
      {field.unit && <span className="text-gray-700">{field.unit}</span>}
    </span>
  );
};

/** Puts {{…}} at the end of a text. */
export const PlaceholderButtons = ({
  more = [],
  onInsert,
}: {
  /** Besides the usual ones: name and what it is called, translated. */
  more?: readonly (readonly [string, string])[];
  onInsert: (tag: string) => void;
}) => {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-gray-600">{t("Einfügen:")}</span>
      {[
        ...Object.entries(RULE_PLACEHOLDERS).map(
          ([name, { label }]) => [name, t(label)] as const
        ),
        ...more,
      ].map(([name, label]) => (
        <button
          key={name}
          type="button"
          onClick={() => onInsert(`{{${name}}}`)}
          className={`min-h-[36px] rounded-full border border-gray-300 bg-white px-3 text-gray-800 hover:border-gray-400 ${focusRing}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
};
