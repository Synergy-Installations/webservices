/**
 * HTML for PDFs out of values that may contain anything: `markup` escapes every
 * value, so nobody can write markup into an offer by its name. Pure.
 *
 * The tag is not called `html`, because prettier would then rewrite the
 * spaces inside of it.
 */
import { escapeHtml } from "../helper/api/email/invitationMail";

/** Markup that is already safe; only `markup` and `lines` make it. */
export class Html {
  constructor(readonly source: string) {}
  toString(): string {
    return this.source;
  }
}

export type HtmlValue =
  | Html
  | string
  | number
  | null
  | undefined
  | false
  | readonly HtmlValue[];

function sourceOf(value: HtmlValue): string {
  if (value instanceof Html) return value.source;
  if (value === null || value === undefined || value === false) return "";
  if (typeof value === "string" || typeof value === "number") {
    return escapeHtml(String(value));
  }
  return value.map(sourceOf).join("");
}

/** markup`<p>${name}</p>`: the text is HTML, the values are not. */
export const markup = (
  parts: TemplateStringsArray,
  ...values: HtmlValue[]
): Html =>
  new Html(
    parts.reduce(
      (source, part, index) => source + sourceOf(values[index - 1]) + part
    )
  );

/** Text someone typed, with its line breaks. */
export const lines = (text: string): Html =>
  new Html(escapeHtml(text.trim()).replace(/\r?\n/g, "<br>"));
