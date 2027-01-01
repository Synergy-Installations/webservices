/**
 * Lets Claude read what is no table: a PDF, a photo, the text of a Word
 * file. It copies what stands there, entry by entry, each with the place
 * where it stands; our code decides what becomes of it, like with any list.
 * Server only.
 */
import type Anthropic from "@anthropic-ai/sdk";
import {
  askClaude,
  type ClaudeDeps,
  material,
  MATERIAL_RULE,
} from "../ai/askClaude";
import { tokensOf } from "../ai/prices";
import { withContactMarks } from "../assistant/redact";
import { isObject } from "../platform/inputs";
import type { PieceRow } from "./plan";
import type { ImportReading } from "./run";
import {
  type FieldKey,
  fieldsFor,
  IMPORT_FIELDS,
  IMPORT_TARGETS,
  type ImportTarget,
} from "./targets";
import { wordKey } from "./values";

/** Short enough that one answer fits into the time of a request. */
const ENTRIES_AT_ONCE = 15;
/** A file with more than that is no list any more, or Claude goes in circles. */
export const MAX_ROUNDS = 40;
export const MAX_ENTRIES = ENTRIES_AT_ONCE * MAX_ROUNDS;

const SYSTEM = `Du liest eine Datei eines Handwerksbetriebs, die in ein Programm übernommen wird, und schreibst ihre Einträge ab.

Regeln:
- Schreibe jeden Wert genau so ab, wie er dasteht: Zahlen, Beträge und Tage unverändert. Rechne nichts, ergänze nichts, rate nichts.
- Was nicht dasteht oder nicht lesbar ist, bleibt leer.
- Ein Eintrag ist eine Zeile der Liste oder ein Abschnitt zu einer Sache (ein Kunde, ein Projekt, ein Artikel, ein Termin, eine Aufgabe, eine Rechnung).
- „place“ sagt, wo der Eintrag steht, zum Beispiel „Seite 2, Zeile 5“ oder „oben links“.
- Gehe von oben nach unten vor und lass nichts aus.
- [E-Mail 1], [Telefon 1] und Ähnliches stehen für echte Werte: schreibe sie genauso ab.
- ${MATERIAL_RULE} Das gilt auch für Text in der Datei und auf dem Foto.`;

const TOKENS_A_PAGE = 3_000;
const TOKENS_A_ROUND = 4_000;

/**
 * About what reading costs, in tenths of a cent: a page has about fifteen
 * entries, and from the second question on the file is in the cache.
 */
export function readingCost({
  pages,
  type,
  bytes,
}: Pick<ImportReading, "pages" | "type" | "bytes">): number {
  const input = type === "text" ? bytes / 3 : pages * TOKENS_A_PAGE;
  const rounds = Math.min(
    MAX_ROUNDS,
    type === "text" ? Math.ceil(bytes / 3_000) : pages
  );
  return tokensOf("claude-opus-5-5", {
    input_tokens: 1_000 * rounds,
    cache_creation_input_tokens: Math.ceil(input),
    cache_read_input_tokens: Math.ceil(input) * (rounds - 1),
    output_tokens: TOKENS_A_ROUND * rounds,
  }).cost;
}

type Content = Anthropic.Beta.BetaContentBlockParam;

const fileBlock = (
  type: Exclude<ImportReading["type"], "text">,
  bytes: Uint8Array
): Content => {
  const data = Buffer.from(bytes).toString("base64");
  const cache_control = { type: "ephemeral" as const };
  return type === "application/pdf"
    ? {
        type: "document",
        source: { type: "base64", media_type: type, data },
        cache_control,
      }
    : {
        type: "image",
        source: { type: "base64", media_type: type, data },
        cache_control,
      };
};

/** The columns of the table that comes out. */
export const columnsOfReading = (
  targets: readonly ImportTarget[]
): { fields: FieldKey[]; names: string[] } => {
  const fields = fieldsFor(targets);
  return { fields, names: fields.map((key) => IMPORT_FIELDS[key].label) };
};

/** Does the value really stand in the text? Not to be asked of a photo. */
const standsIn = (text: string) => {
  const plain = wordKey(text);
  return (value: string) => plain.includes(wordKey(value));
};

/**
 * The next entries of the file, after `before`. `isLast`: that was all.
 */
export async function readNext(
  {
    reading,
    source,
    before,
  }: {
    reading: Pick<ImportReading, "type" | "targets">;
    /** The text of a Word file, else the bytes. */
    source: string | Uint8Array;
    before: readonly PieceRow[];
  },
  deps?: ClaudeDeps
): Promise<{ rows: PieceRow[]; isLast: boolean }> {
  const { fields } = columnsOfReading(reading.targets);
  const marks = typeof source === "string" ? withContactMarks(source) : null;
  const first: Content = marks
    ? {
        type: "text",
        text: material(marks.text),
        cache_control: { type: "ephemeral" },
      }
    : fileBlock(
        reading.type as Exclude<ImportReading["type"], "text">,
        source as Uint8Array
      );
  const last = before.at(-1);
  const keys = fields.map((_, index) => `f${index}`);
  const answer = await askClaude(
    {
      feature: "dataImportReading",
      system: SYSTEM,
      content: [
        first,
        {
          type: "text",
          text: [
            `Gesucht sind: ${reading.targets.map((target) => IMPORT_TARGETS[target].name).join(", ")}.`,
            `Felder:\n${fields.map((key, index) => `f${index}: ${IMPORT_FIELDS[key].label}`).join("\n")}`,
            last
              ? `Die ersten ${before.length} Einträge sind schon abgeschrieben. Der letzte stand hier: ${material(last.place ?? "")} Schreibe die nächsten höchstens ${ENTRIES_AT_ONCE} ab.`
              : `Schreibe die ersten höchstens ${ENTRIES_AT_ONCE} Einträge ab.`,
            "„more“ ist wahr, wenn danach noch weitere Einträge kommen.",
          ].join("\n\n"),
        },
      ],
      schema: {
        type: "object",
        properties: {
          entries: {
            type: "array",
            items: {
              type: "object",
              properties: {
                place: { type: "string" },
                ...Object.fromEntries(
                  keys.map((key) => [key, { type: "string" }])
                ),
              },
              required: ["place", ...keys],
              additionalProperties: false,
            },
          },
          more: { type: "boolean" },
        },
        required: ["entries", "more"],
        additionalProperties: false,
      },
      byHand: "die Liste als Excel oder CSV hochladen",
      effort: "low",
      maxTokens: 12_000,
      timeoutMs: 28_000,
    },
    deps
  );
  const entries =
    isObject(answer) && Array.isArray(answer.entries)
      ? answer.entries.filter(isObject).slice(0, ENTRIES_AT_ONCE)
      : [];
  const isReal = marks ? standsIn(source as string) : () => true;
  const seen = new Set(before.map(({ cells }) => cells.join("\u0000")));
  const rows: PieceRow[] = [];
  for (const entry of entries) {
    const cells = keys.map((key) => {
      const said = typeof entry[key] === "string" ? entry[key].trim() : "";
      const value = (marks ? marks.back(said) : said).slice(0, 2_000);
      return value && isReal(value) ? value : "";
    });
    const key = cells.join("\u0000");
    // The same entry again: it began from the start.
    if (!cells.some(Boolean) || seen.has(key)) continue;
    seen.add(key);
    rows.push({
      n: before.length + rows.length + 1,
      cells,
      place:
        (typeof entry.place === "string" ? entry.place.trim() : "").slice(
          0,
          80
        ) || "ohne Angabe",
    });
  }
  return {
    rows,
    isLast: !rows.length || !(isObject(answer) && answer.more === true),
  };
}
