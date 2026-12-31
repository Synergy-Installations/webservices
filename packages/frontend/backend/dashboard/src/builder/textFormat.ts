/**
 * Texts a company wrote itself, with placeholders like {{kunde.name}}: filled
 * in, and as HTML. Pure.
 *
 * What it knows: paragraphs (an empty line between them), line breaks,
 * **bold** and lists („- “ at the start of each line). Everything else is
 * text and gets escaped, also what the placeholders bring along: nobody can
 * write HTML or formatting by their name.
 */
import { escapeHtml } from "../helper/api/email/escapeHtml";

export type TextValues = Readonly<Record<string, string | null | undefined>>;

/** A text for mails and papers. */
export interface Formatted {
  text: string;
  html: string;
}

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Every placeholder in a text, each once. */
export const placeholdersIn = (text: string): string[] =>
  Array.from(new Set(Array.from(text.matchAll(PLACEHOLDER), ([, key]) => key)));

/** Curly brackets that are no placeholder, e.g. „{{kunde name}}“. */
export const brokenPlaceholders = (text: string): string[] =>
  text.replace(PLACEHOLDER, "").match(/\{\{[^\n]{0,40}|\}\}/g) ?? [];

const valueOf = (values: TextValues, key: string): string =>
  (values[key] ?? "").trim();

/** Puts the values in; without one, the space in front of it goes too. */
function fill(
  template: string,
  values: TextValues,
  show: (value: string) => string = (value) => value
): string {
  let result = "";
  let end = 0;
  for (const match of Array.from(template.matchAll(PLACEHOLDER))) {
    const before = template.slice(end, match.index);
    const value = valueOf(values, match[1]);
    result += (value ? before : before.replace(/ +$/, "")) + show(value);
    end = match.index + match[0].length;
  }
  return result + template.slice(end);
}

/** A subject or another single line. */
export const fillLine = (template: string, values: TextValues): string =>
  fill(template, values).replace(/\s+/g, " ").trim();

/** Only placeholders, and none of them has anything to say. */
const saysNothing = (line: string, values: TextValues): boolean => {
  const keys = placeholdersIn(line);
  return (
    keys.length > 0 &&
    !line.replace(PLACEHOLDER, "").trim() &&
    keys.every((key) => !valueOf(values, key))
  );
};

const LIST_ITEM = /^\s*[-•]\s+/;

const withBreaks = (value: string) =>
  escapeHtml(value).replace(/\r?\n/g, "<br>");

/** Bold parts of the template; the values stay as they are. */
function inlineHtml(template: string, values: TextValues): string {
  const parts = template.split("**");
  // An odd one out is two stars somebody meant as such.
  const isOpen = parts.length % 2 === 0;
  return parts
    .map((part, index) => {
      const html = fillEscaped(part, values);
      const isLast = index === parts.length - 1;
      if (isOpen && isLast) return `**${html}`;
      return index % 2 ? `<strong>${html}</strong>` : html;
    })
    .join("");
}

function fillEscaped(template: string, values: TextValues): string {
  // Escaping never touches curly brackets, so the placeholders survive it.
  return fill(escapeHtml(template), values, withBreaks);
}

/** The paragraphs of a text, those without anything in them left out. */
export function formatText(template: string, values: TextValues): Formatted[] {
  return template
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .flatMap((block): Formatted[] => {
      const lines = block
        .split("\n")
        .filter((line) => line.trim() && !saysNothing(line, values));
      if (!lines.length) return [];
      const text = lines
        .map((line) => fill(line.split("**").join(""), values).trim())
        .join("\n");
      const isList = lines.every((line) => LIST_ITEM.test(line));
      const html = isList
        ? `<ul>${lines
            .map(
              (line) =>
                `<li>${inlineHtml(line.replace(LIST_ITEM, ""), values)}</li>`
            )
            .join("")}</ul>`
        : lines.map((line) => inlineHtml(line.trim(), values)).join("<br>");
      return [{ text, html }];
    });
}

/** The same as plain text, for texts the office goes on writing. */
export const plainText = (template: string, values: TextValues): string =>
  formatText(template, values)
    .map(({ text }) => text)
    .join("\n\n");
