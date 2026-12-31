import { useEffect, useState } from "react";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { TextField } from "../offers/fields";
import { useT } from "../shared/language/useT";

const written = (value: number | null): string =>
  value === null ? "" : String(value).replace(".", ",");

/** Keeps what is typed („7,“) and hands on the number; empty is null. */
export const NumberField = ({
  label,
  help,
  unit,
  value,
  error,
  autoFocus,
  className,
  onChange,
}: {
  label: string;
  help?: string;
  unit?: string;
  value: number | null;
  error?: string;
  autoFocus?: boolean;
  className?: string;
  onChange: (value: number | null) => void;
}) => {
  const t = useT();
  const [typed, setTyped] = useState(written(value));
  const read = readNumber(typed);
  // Somebody else changed it, not this field.
  useEffect(() => {
    setTyped((before) =>
      readNumber(before) === value ? before : written(value)
    );
  }, [value]);
  return (
    <TextField
      label={label}
      help={help}
      unit={unit}
      numeric
      autoFocus={autoFocus}
      className={className}
      value={typed}
      error={typed.trim() && read === null ? t("Bitte eine Zahl.") : error}
      onChange={(text) => {
        setTyped(text);
        const next = readNumber(text);
        // „abc“ leaves the last number, empty takes it away.
        if (next !== null || !text.trim()) onChange(next);
      }}
    />
  );
};

export default NumberField;
