/**
 * Asks Claude for the text sections of a paper. Server only.
 *
 * Claude gets what the project knows, without name, address, phone number or
 * e-mail address of the customer: the program puts those on the paper. The
 * answer is a draft for the office, never released by itself, and what is
 * missing comes back as questions instead of guesses.
 */
import {
  askClaude,
  ClaudeDeps,
  material,
  MATERIAL_RULE,
} from "../ai/askClaude";
import { isObject, readText } from "../platform/inputs";
import { contactFree } from "./contactFree";
import {
  CONTACT_FIELDS,
  paperDefinition,
  PaperField,
  paperFields,
  PaperKind,
} from "./paperKinds";
import { paperServices } from "./prefill";
import { isWithoutPlant, type PaperService } from "./serviceSheets";
import { PAPER_LIMITS, parseQuestions } from "./papers";
import type { ProjectKnowledge } from "./projectFactStore";

const SYSTEM_PROMPT = `Du hilfst dem Büro einer Firma für Photovoltaik-Montagen in Österreich. Du schreibst Entwürfe für einzelne Textfelder einer Unterlage für die Baustelle. Das Büro prüft alles, bevor es jemand liest.

Regeln:
- Verwende nur, was im Material steht. Erfinde nichts: keine Maße, Mengen, Orte, Produkte, Termine oder Vorgaben, die dort nicht stehen.
- Steht zu einem Feld nichts im Material, bleibt es leer ("").
- Fehlt etwas, das das Montageteam auf der Baustelle braucht, oder widerspricht sich etwas, schreib eine kurze Rückfrage, zum Beispiel „Dachtyp prüfen: im Material steht nur die Neigung.“ Höchstens acht Rückfragen, die wichtigsten zuerst.
- Angaben mit dem Zusatz „laut Anfrage“ hat der Kunde geschätzt. Gib sie nie als geprüft aus.
- Rechne nichts aus und fasse keine Zahlen zusammen.
- Schreib keine Namen, Adressen, Telefonnummern oder E-Mail-Adressen und keine Preise. Platzhalter wie [Kunde] oder [Adresse] übernimmst du nicht.
- Schreib auf Deutsch, kurz und sachlich, in ganzen, einfachen Sätzen oder kurzen Zeilen. Keine Überschriften, keine Sternchen, keine Aufzählungszeichen.
- ${MATERIAL_RULE}

Felder:
- work: welche Arbeiten das Team macht, in der Reihenfolge der Ausführung.
- special: worauf das Team auf dieser Baustelle achten muss, zum Beispiel Zugang, Dach, Kabelweg, Sicherheit, Wünsche des Kunden.
- cable: wo das Kabel vom Dach zum Wechselrichter und zum Zählerkasten läuft.
- wishes: was dem Kunden wichtig ist.
- summary: was auf der Baustelle gemacht wurde, nur aus erledigten Aufgaben, Zusatzleistungen und Notizen.
- remarks: was auffällig war oder noch offen ist.`;

export interface PaperDraft {
  values: Record<string, string>;
  questions: string[];
}

export const draftedFields = (kind: PaperKind): PaperField[] =>
  paperFields(kind).filter((field) => field.drafted);

const schemaFor = (fields: readonly PaperField[]) => ({
  type: "object" as const,
  properties: {
    ...Object.fromEntries(
      fields.map(({ key }) => [key, { type: "string" as const }])
    ),
    questions: { type: "array", items: { type: "string" } },
  },
  required: [...fields.map(({ key }) => key), "questions"],
  additionalProperties: false,
});

/** Said in front of the material where it is not about Photovoltaik alone. */
const aboutServices = (services: readonly PaperService[] | undefined) =>
  services
    ? `Leistungen dieses Projekts: ${services.map(({ name }) => name).join(", ")}.${
        isWithoutPlant(services)
          ? " Es geht nicht um Photovoltaik: `cable` ist der Weg der Leitungen dieser Arbeiten."
          : ""
      }\n`
    : "";

/** Everything Claude gets to read about the project. */
export function draftMaterial(
  kind: PaperKind,
  values: Record<string, string>,
  { facts, answers }: ProjectKnowledge
): string {
  const block = (title: string, lines: readonly string[]) =>
    lines.filter(Boolean).length
      ? `${title}:\n${lines.filter(Boolean).join("\n")}`
      : "";
  const text = [
    block(
      "Schon auf der Unterlage",
      paperFields(kind, paperServices(facts))
        .filter(({ key }) => !CONTACT_FIELDS.includes(key) && values[key])
        .map(({ key, label }) => `${label}: ${values[key]}`)
    ),
    block("Angaben aus der Anfrage", [answers]),
    block(
      "Aufgaben",
      facts.tasks.map(
        ({ title, done }) => `${done ? "erledigt" : "offen"}: ${title}`
      )
    ),
    block(
      "Zusatzleistungen",
      facts.services
        .filter((service) => service.state !== "returned")
        .map(({ what, material: used }) =>
          used ? `${what} (Material: ${used})` : what
        )
    ),
    block(
      "Notizen zu den Arbeitstagen",
      facts.times.map((time) => time.note)
    ),
    block(
      "Material",
      facts.material.map(({ name, note }) => (note ? `${name}: ${note}` : name))
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
  return contactFree(text, facts).slice(0, 40_000);
}

/** Only the fields asked for, as plain text. */
export function cleanPaperDraft(
  fields: readonly PaperField[],
  answer: unknown
): PaperDraft {
  const input = isObject(answer) ? answer : {};
  return {
    values: Object.fromEntries(
      fields.map(({ key }) => [
        key,
        // A placeholder means that Claude copied what we had taken out.
        readText(input[key])
          .replace(/\[(Kunde|Adresse|Telefon|E-Mail)\]/g, "")
          .replace(/[ \t]{2,}/g, " ")
          .trim()
          .slice(0, PAPER_LIMITS.text),
      ])
    ),
    questions: parseQuestions(input.questions),
  };
}

/** Texts for `fields` of a paper, or a ClaudeError with a German text. */
export async function draftPaper(
  input: {
    kind: PaperKind;
    /** Fields that may be filled in. */
    fields: readonly PaperField[];
    values: Record<string, string>;
    project: ProjectKnowledge;
  },
  deps?: ClaudeDeps
): Promise<PaperDraft> {
  const { kind, fields, values, project } = input;
  const answer = await askClaude(
    {
      feature: "workDocumentAiDraft",
      system: SYSTEM_PROMPT,
      content: `Unterlage: ${paperDefinition(kind).label}\n${aboutServices(paperServices(project.facts))}Felder: ${fields
        .map(({ key }) => key)
        .join(", ")}\n\n${material(draftMaterial(kind, values, project))}`,
      schema: schemaFor(fields),
      byHand: "die Texte von Hand schreiben",
      effort: "medium",
      maxTokens: 8_000,
    },
    deps
  );
  return cleanPaperDraft(fields, answer);
}
