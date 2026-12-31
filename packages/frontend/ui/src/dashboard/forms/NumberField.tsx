import { useEffect, useState } from "react";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { TextField } from "../offers/fields";

const written = (value: number | null): string =>
  value === null ? "" : String(value).replace(".", ",");

/** Keeps what is typed („7,“) and hands on the number; empty is null. */
export const NumberField = ({
  label,
  help,
  unit,
  value,
  onChange,
}: {
  label: string;
  help?: string;
  unit?: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) => {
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
      value={typed}
      error={typed.trim() && read === null ? "Bitte eine Zahl." : undefined}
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
