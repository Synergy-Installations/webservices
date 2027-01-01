/**
 * Asks Claude what the columns mean that no rule of ours knows. It gets the
 * headings and at most five cells of each of those columns, without phone
 * numbers, e-mail addresses, accounts and UID numbers: never the list. Its
 * answer is a proposal and is checked like one of the page. Server only.
 */
import {
  askClaude,
  type ClaudeDeps,
  material,
  MATERIAL_RULE,
} from "../ai/askClaude";
import { withoutContactData } from "../assistant/redact";
import { isObject } from "../platform/inputs";
import type { Mapping } from "./mapping";
import type { ImportTable } from "./run";
import {
  type FieldKey,
  fieldsFor,
  IMPORT_FIELDS,
  IMPORT_TARGETS,
  type ImportTarget,
  isField,
} from "./targets";

export const MAX_SAMPLES = 5;
const SAMPLE_LENGTH = 60;

const SYSTEM = `Du ordnest die Spalten einer Liste den Feldern eines Programms für Handwerksbetriebe zu. Die Liste kommt aus einem anderen Programm, oft mit eigenen Abkürzungen.

Regeln:
- Ordne nur zu, was sich aus der Überschrift und den Beispielen klar ergibt. Im Zweifel „none“.
- Jedes Feld höchstens einmal.
- In den Beispielen stehen [E-Mail], [Telefon], [IBAN] und [UID] statt der echten Werte.
- Rechne nichts und erfinde nichts.
- ${MATERIAL_RULE}`;

/** Exactly what leaves the house; also shown in the tests. */
export function mappingQuestion(
  table: Pick<ImportTable, "columns" | "samples" | "mapping">,
  fields: readonly FieldKey[]
): string {
  const lines = table.columns.map((heading, index) => {
    const name = withoutContactData(heading).slice(0, 80);
    const field = table.mapping[index];
    if (field) return `${index}: ${name} (schon bekannt)`;
    const samples = (table.samples[index] ?? [])
      .slice(0, MAX_SAMPLES)
      .map((cell) => withoutContactData(cell).slice(0, SAMPLE_LENGTH))
      .join(" | ");
    return `${index}: ${name}${samples ? ` – Beispiele: ${samples}` : ""}`;
  });
  return [
    `Felder:\n${fields
      .map(
        (key) =>
          `${key}: ${IMPORT_FIELDS[key].label} (${IMPORT_TARGETS[IMPORT_FIELDS[key].target].name})`
      )
      .join("\n")}`,
    `Spalten der Liste:\n${material(lines.join("\n"))}`,
  ].join("\n\n");
}

/** The mapping with what Claude adds; what was known already stays. */
export async function askForMapping(
  table: Pick<ImportTable, "columns" | "samples" | "mapping" | "targets">,
  allowed: readonly ImportTarget[],
  deps?: ClaudeDeps
): Promise<{ mapping: Mapping; added: number[] }> {
  const mapping = [...table.mapping];
  const fields = fieldsFor(
    table.targets.length ? table.targets : allowed
  ).filter((key) => !mapping.includes(key));
  const open = mapping.flatMap((field, index) => (field ? [] : [index]));
  const added: number[] = [];
  if (!fields.length || !open.length) return { mapping, added };
  const answer = await askClaude(
    {
      feature: "dataImportReading",
      system: SYSTEM,
      content: mappingQuestion(table, fields),
      schema: {
        type: "object",
        properties: {
          columns: {
            type: "array",
            items: {
              type: "object",
              properties: {
                column: { type: "integer", enum: open },
                field: { type: "string", enum: ["none", ...fields] },
              },
              required: ["column", "field"],
              additionalProperties: false,
            },
          },
        },
        required: ["columns"],
        additionalProperties: false,
      },
      byHand: "die Spalten selbst wählen",
      effort: "low",
      maxTokens: 4_000,
      timeoutMs: 20_000,
    },
    deps
  );
  const said =
    isObject(answer) && Array.isArray(answer.columns) ? answer.columns : [];
  for (const entry of said) {
    if (!isObject(entry)) continue;
    const index = Number(entry.column);
    const { field } = entry;
    if (
      open.includes(index) &&
      isField(field) &&
      fields.includes(field) &&
      !mapping.includes(field) &&
      mapping[index] === null
    ) {
      mapping[index] = field;
      added.push(index);
    }
  }
  return { mapping, added };
}
