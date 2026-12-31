/**
 * The texts of a page as a visitor reads them, taken from the translation
 * files. Pure.
 */

/** Not text for reading: addresses, pictures, buttons, layout. */
const SKIPPED = new Set([
  "backgroundImage",
  "button",
  "buttonIcon",
  "chartTitle",
  "height",
  "href",
  "icon",
  "image",
  "imageIcon",
  "imageNote",
  "link",
  "mapCredit",
  "mw",
  "number",
  "objectPosition",
  "photos",
  "pins",
  "src",
  "type",
  "width",
]);
const isSkipped = (key: string): boolean =>
  SKIPPED.has(key) || /^alt$|Alt$/.test(key);

/** Without the marks our texts carry: <br></br>, <highlight>, soft hyphens. */
const readable = (text: string): string =>
  text
    .replace(/<(?:br|lineBreak)\s*\/?>/gi, " ")
    .replace(/<\/?[a-z]+\s*\/?>/gi, "")
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** A sentence with a gap ("{from} bis {to}") says nothing by itself. */
const hasGap = (text: string): boolean => /\{\w+\}/.test(text);

/** The entries of a list; also of { itemOne: "…", itemTwo: "…" }. */
function entriesOf(node: unknown): unknown[] | null {
  if (Array.isArray(node)) return node;
  if (typeof node !== "object" || node === null) return null;
  const keys = Object.keys(node);
  return keys.length > 0 && keys.every((key) => /^item[A-Z0-9]/.test(key))
    ? Object.values(node)
    : null;
}

/** Lists that have no heading of their own in the translation file. */
const HEADINGS: Record<string, string> = {
  partners: "Partner",
  missing: "Fehlt noch",
};
/** Where a step of a project stands. */
const STATES: Record<string, string> = {
  done: "erledigt",
  now: "läuft gerade",
  next: "geplant",
};

/** Names and other short entries of a list stand in one line. */
const isShortEntry = (line: string): boolean =>
  line.length < 90 && !/[.?!]$/.test(line);

/** The lines below a text, a list or a group of the translation file. */
function linesOf(node: unknown, key = ""): string[] {
  if (typeof node === "number") return [`${node} ${key}`];
  if (typeof node === "string") {
    const text = key === "status" ? (STATES[node] ?? node) : readable(node);
    return text && !hasGap(text) ? [text] : [];
  }
  const entries = entriesOf(node);
  if (entries) {
    const parts = entries.map((entry) => linesOf(entry));
    const lines = parts.flat();
    if (!lines.length) return [];
    const isOneLine = parts.every(
      (part) => part.length <= 1 && part.every(isShortEntry)
    );
    const list = isOneLine ? [lines.join("; ")] : lines;
    return HEADINGS[key]
      ? [`${HEADINGS[key]}: ${list[0]}`, ...list.slice(1)]
      : list;
  }
  if (typeof node !== "object" || node === null) return [];
  const parts = Object.entries(node)
    .filter(([name]) => !isSkipped(name))
    .map(([name, value]) => ({ value, lines: linesOf(value, name) }));
  const lines = parts.flatMap((part) => part.lines);
  // „Strom: Solarenergie für Schulen …“, a question with its answer
  const belongTogether =
    lines.length <= 3 &&
    parts.every(({ value }) => typeof value !== "object" || entriesOf(value));
  return belongTogether && lines.length
    ? [
        lines.reduce(
          (text, line) => `${text}${/[.?!:]$/.test(text) ? "" : ":"} ${line}`
        ),
      ]
    : lines;
}

/** What stands at "Shared.Faq.items" in the translation file. */
export const textAt = (messages: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      messages
    );

/** The parts of a page, each as lines. */
export const visibleText = (
  messages: unknown,
  parts: readonly string[]
): string =>
  parts
    .map((part) => linesOf(textAt(messages, part), part).join("\n"))
    .filter(Boolean)
    .join("\n\n");
