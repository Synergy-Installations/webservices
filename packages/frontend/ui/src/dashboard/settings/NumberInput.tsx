import { useId } from "react";
import { inputClasses } from "../shared/page/classes";

/** „Erinnern [2] Tage vorher“: a short number between its words. */
export const NumberInput = ({
  label,
  unit,
  help,
  value,
  error,
  onChange,
}: {
  label: string;
  unit: string;
  help?: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) => {
  const id = useId();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-900">
        <label htmlFor={id}>{label}</label>
        <span className="flex items-center gap-2">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={!!error}
            aria-describedby={error || help ? `${id}-text` : undefined}
            className={`${inputClasses} !w-24 text-right ${error ? "!border-red-600" : ""}`}
          />
          <span>{unit}</span>
        </span>
      </div>
      {(error || help) && (
        <p
          id={`${id}-text`}
          className={`mt-1 text-sm ${error ? "text-red-700" : "text-gray-600"}`}
        >
          {error || help}
        </p>
      )}
    </div>
  );
};

export default NumberInput;
