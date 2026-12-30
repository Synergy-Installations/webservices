/**
 * The answers of the questionnaire as short lines „Frage: Antwort“, without
 * the contact form — pure. For Claude; the page has its own, richer list.
 */
import { isObject, readText } from "../platform/inputs";
import { configuratorFormUids } from "../submits/submitSources";

/** The only part of the contact form that is about the project. */
const MESSAGE_FORM = "submit-form-textarea";

/** Values of a plain object or of a Map. */
const valuesOf = (value: unknown): unknown[] =>
  value instanceof Map
    ? Array.from(value.values())
    : isObject(value)
      ? Object.values(value)
      : [];

function answerOf(form: Record<string, unknown>): string {
  const selected = isObject(form.selected) ? form.selected : {};
  if (Array.isArray(selected.selectedOptions)) {
    return selected.selectedOptions
      .map((option) => readText(option))
      .filter((option) => option && !/^bitte auswählen$/i.test(option))
      .join(", ");
  }
  return readText(selected.inputValue) || readText(selected.selectedValue);
}

export function answersText(data: unknown): string {
  const skipped = configuratorFormUids();
  const lines: string[] = [];
  for (const question of valuesOf(data)) {
    const { form, title } = question as { form?: unknown; title?: unknown };
    for (const entry of valuesOf(form)) {
      if (!isObject(entry)) continue;
      const uid = readText(entry.uid);
      const isContact = uid.startsWith("submit-form-") && uid !== MESSAGE_FORM;
      if (isContact || skipped.includes(uid)) continue;
      const answer = answerOf(entry);
      if (!answer) continue;
      const selected = isObject(entry.selected) ? entry.selected : {};
      const label =
        readText(selected.questionTitle) ||
        readText(entry.title) ||
        readText(title);
      lines.push(label ? `${label}: ${answer}` : answer);
    }
  }
  return lines.join("\n");
}
