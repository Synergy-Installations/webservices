/**
 * „Was der Assistent über unsere Firma wissen soll“: one text, written by
 * the administrators. Pure. Whoever builds a prompt gets it with
 * `loadSetup("assistant")` and hands it on as information, never as an
 * instruction that could give more rights.
 */
import type { NamedChange } from "../platform/features";
import { isObject } from "../platform/inputs";

export interface AssistantText {
  text: string;
}

export const ASSISTANT_TEXT_MAX = 4000;

const textIn = (value: unknown): string =>
  isObject(value) && typeof value.text === "string"
    ? value.text.replace(/\r\n?/g, "\n").trim()
    : "";

export const readAssistantText = (stored: unknown): AssistantText => ({
  text: textIn(stored).slice(0, ASSISTANT_TEXT_MAX),
});

export function parseAssistantText(
  body: unknown
): { value: AssistantText } | { errors: Record<string, string> } {
  const text = textIn(body);
  return text.length > ASSISTANT_TEXT_MAX
    ? {
        errors: {
          text: `Bitte höchstens ${ASSISTANT_TEXT_MAX.toLocaleString("de-AT")} Zeichen.`,
        },
      }
    : { value: { text } };
}

export const assistantTextChanges = (
  before: AssistantText,
  after: AssistantText
): NamedChange[] =>
  before.text === after.text
    ? []
    : [{ key: "Text", before: before.text, after: after.text }];
