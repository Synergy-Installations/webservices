/**
 * Claude reads „[Telefon]“ where a number stands. Sent back in a text it
 * changed, that would overwrite the number. So unchanged texts get their
 * number back, and everything else with such a place in it is refused. Pure.
 */
import { isObject } from "../../platform/inputs";
import { withoutContactData } from "../redact";

const MASK = /\[(?:E-Mail|IBAN|UID|Telefon)\]/;

function eachText(value: unknown, note: (text: string) => void): void {
  if (typeof value === "string") note(value);
  else if (Array.isArray(value)) value.forEach((part) => eachText(part, note));
  else if (isObject(value)) {
    Object.values(value).forEach((part) => eachText(part, note));
  }
}

/** Null: a text with a number in it was changed. */
export function unmasked<T>(value: T, stored: unknown): { value: T } | null {
  const known = new Map<string, string>();
  eachText(stored, (text) => {
    const shown = withoutContactData(text);
    if (shown !== text) known.set(shown.trim(), text);
  });
  let isLost = false;
  const back = (part: unknown): unknown => {
    if (typeof part === "string") {
      const original = known.get(part.trim());
      if (original === undefined && MASK.test(part)) isLost = true;
      return original ?? part;
    }
    if (Array.isArray(part)) return part.map(back);
    return isObject(part)
      ? Object.fromEntries(
          Object.entries(part).map(([key, inner]) => [key, back(inner)])
        )
      : part;
  };
  const restored = back(value) as T;
  return isLost ? null : { value: restored };
}
