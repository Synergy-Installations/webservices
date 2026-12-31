import type {
  CustomField,
  FileValue,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { inputClasses } from "../../shared/page/classes";
import { checkClasses } from "../formClasses";
import { FieldFiles, type FieldUpload } from "./FieldFiles";
import { useT } from "../../shared/language/useT";

/** One own field to fill in. */
export const FieldInput = ({
  field,
  value,
  error,
  upload,
  onChange,
}: {
  field: CustomField;
  value: unknown;
  error?: string;
  /** Null: only to look at, as in the preview. */
  upload: FieldUpload | null;
  onChange: (value: unknown) => void;
}) => {
  const t = useT();
  const id = `own-field-${field.id}`;
  const hintId = `${id}-hint`;
  const text = typeof value === "string" ? value : "";
  const options = field.options.filter(
    (option) =>
      !option.isRetired ||
      value === option.id ||
      (Array.isArray(value) && value.includes(option.id))
  );
  const shared = {
    id,
    "aria-invalid": !!error,
    "aria-describedby": error || field.help ? hintId : undefined,
  };
  const isGroup = ["yesNo", "choices", "file"].includes(field.type);
  const label = (
    <>
      {field.label || t("Ohne Namen")}
      {field.required && (
        <span className="font-normal text-gray-600"> {t("(Pflicht)")}</span>
      )}
    </>
  );
  return (
    <div>
      {isGroup ? (
        <p id={`${id}-label`} className="text-sm font-medium text-gray-900">
          {label}
        </p>
      ) : (
        <label
          htmlFor={id}
          className="mb-1 block text-sm font-medium text-gray-900"
        >
          {label}
        </label>
      )}
      {field.type === "longText" ? (
        <textarea
          {...shared}
          rows={4}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          className={inputClasses}
        />
      ) : field.type === "choice" ? (
        <select
          {...shared}
          value={text}
          onChange={(event) => onChange(event.target.value || null)}
          className={inputClasses}
        >
          <option value="">{t("Bitte wählen")}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      ) : field.type === "yesNo" ? (
        <div
          role="radiogroup"
          aria-labelledby={`${id}-label`}
          className="flex flex-wrap gap-x-5"
        >
          {(
            [
              [true, t("Ja")],
              [false, t("Nein")],
              ...(field.required ? [] : [[null, t("Offen")]]),
            ] as [boolean | null, string][]
          ).map(([answer, name]) => (
            <label
              key={name}
              className="flex min-h-[44px] cursor-pointer items-center gap-2 text-gray-900"
            >
              <input
                type="radio"
                name={id}
                checked={(value ?? null) === answer}
                onChange={() => onChange(answer)}
                className="h-5 w-5 border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
              />
              {t(name)}
            </label>
          ))}
        </div>
      ) : field.type === "choices" ? (
        <div
          role="group"
          aria-labelledby={`${id}-label`}
          className="flex flex-wrap gap-x-5"
        >
          {options.map((option) => {
            const chosen = Array.isArray(value) ? (value as string[]) : [];
            return (
              <label
                key={option.id}
                className="flex min-h-[44px] cursor-pointer items-center gap-2 text-gray-900"
              >
                <input
                  type="checkbox"
                  checked={chosen.includes(option.id)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...chosen, option.id]
                        : chosen.filter((other) => other !== option.id)
                    )
                  }
                  className={checkClasses}
                />
                {option.label}
              </label>
            );
          })}
        </div>
      ) : field.type === "file" ? (
        <FieldFiles
          field={field}
          files={(value as FileValue[] | null) ?? []}
          upload={upload}
          onChange={(files) => onChange(files.length ? files : null)}
        />
      ) : (
        <span className="flex items-center gap-2">
          <input
            {...shared}
            type={field.type === "date" ? "date" : "text"}
            inputMode={
              field.type === "number"
                ? "decimal"
                : field.type === "link"
                  ? "url"
                  : undefined
            }
            value={text}
            onChange={(event) => onChange(event.target.value)}
            className={inputClasses}
          />
          {field.unit && (
            <span className="shrink-0 text-gray-700">{field.unit}</span>
          )}
        </span>
      )}
      {(error || field.help) && (
        <p
          id={hintId}
          className={`mt-1 text-sm ${error ? "text-red-700" : "text-gray-600"}`}
        >
          {error || field.help}
        </p>
      )}
    </div>
  );
};

export default FieldInput;
