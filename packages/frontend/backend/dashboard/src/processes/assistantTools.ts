/**
 * What Claude can do in an „Ablauf“. Every tool only says what it wants:
 * whether it happens, becomes a card for the office or is refused, is
 * decided in one place (`want` of the session), by the rights of the block.
 * Server only.
 */
import { z } from "zod";
import { readTool, ToolError } from "../assistant/tool";
import type { AssistantTool, ReadAnswer } from "../assistant/tool";
import { parseValues, valueText } from "../builder/customFields";
import { RULE_LIMITS } from "../builder/rules";
import { REQUEST_LIMITS } from "../requests/request";
import type { Act } from "./acts";
import { type AssistantBlock, PROCESS_LIMITS } from "./blocks";
import type { ProjectBrief } from "./brief";
import { showsMore } from "./folders";
import type { TooFar } from "./rights";

export interface AssistantSession {
  block: AssistantBlock;
  brief: ProjectBrief;
  /** The only way to do anything. Answers a sentence for Claude. */
  want(act: Act, why: string, tooFar?: TooFar | null): Promise<string>;
  /** The result of the block. */
  end(result: string, why: string): void;
  /** Opens a file of this project for Claude. */
  open(assetId: string): Promise<ReadAnswer>;
}

const why = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .describe("In einem kurzen Satz, warum. Steht so im Protokoll.");
const days = z
  .number()
  .int()
  .min(0)
  .max(PROCESS_LIMITS.days)
  .optional()
  .describe("Frist in Tagen ab heute. Ohne Angabe 7.");
const WEEK = 7;

const tool = <Input extends z.ZodType>(
  name: string,
  description: string,
  input: Input,
  run: (
    input: z.output<Input>,
    session: AssistantSession
  ) => Promise<string | ReadAnswer>
): AssistantTool<AssistantSession> =>
  readTool({
    name,
    description,
    input,
    status: "Arbeitet …",
    run: async (wanted, session: AssistantSession) => {
      const answer = await run(wanted, session);
      return typeof answer === "string" ? { data: answer } : answer;
    },
  });

const none = (what: string): never => {
  throw new ToolError(`${what} gibt es in diesem Projekt nicht.`);
};

export const PROCESS_TOOLS: readonly AssistantTool<AssistantSession>[] = [
  tool(
    "datei_ansehen",
    "Zeigt dir eine Datei des Projekts (Bild oder PDF). `datei` steht in `dateien`.",
    z.object({ datei: z.string().max(40) }),
    ({ datei }, session) => session.open(datei)
  ),
  tool(
    "aufgabe_anlegen",
    "Eine Aufgabe zum Projekt, für eine Person aus `personen` oder, ohne `person`, für das Büro.",
    z.object({
      titel: z.string().trim().min(3).max(200),
      notiz: z.string().trim().max(PROCESS_LIMITS.note).optional(),
      person: z.string().max(40).optional(),
      tage: days,
      warum: why,
    }),
    async ({ titel, notiz, person, tage, warum }, session) => {
      if (
        person &&
        !session.brief.people.some(({ userId }) => userId === person)
      ) {
        none("Diese Person");
      }
      return session.want(
        {
          kind: "task",
          title: titel,
          note: notiz ?? "",
          personId: person ?? "",
          days: tage ?? WEEK,
        },
        warum
      );
    }
  ),
  tool(
    "fehlendes_anfordern",
    "Fordert an, was in `fehlt` steht. Gib alles auf einmal an, mit den Werten aus `eintrag`.",
    z.object({
      eintraege: z.array(z.string().max(120)).min(1).max(REQUEST_LIMITS.atOnce),
      tage: days,
      warum: why,
    }),
    async ({ eintraege, tage, warum }, session) => {
      const found = session.brief.missing.filter(({ key }) =>
        eintraege.includes(key)
      );
      if (found.length < new Set(eintraege).size) {
        throw new ToolError(
          "Das steht nicht in `fehlt`. Für anderes gibt es etwas_anfordern."
        );
      }
      return session.want(
        {
          kind: "missing",
          keys: found.map(({ key }) => key),
          titles: found.map(({ request }) => request.title),
          days: tage ?? WEEK,
        },
        warum
      );
    }
  ),
  tool(
    "feld_ausfuellen",
    "Trägt einen Wert in ein Feld aus `felder` ein. Zahlen mit Punkt, Datum als JJJJ-MM-TT, ja/nein als true oder false, bei einer Auswahl der `wert`. Nur was aus dem Material klar hervorgeht.",
    z.object({
      feld: z.string().max(40),
      wert: z.union([
        z.string().max(2000),
        z.number(),
        z.boolean(),
        z.array(z.string().max(40)).max(20),
      ]),
      warum: why,
    }),
    async ({ feld, wert, warum }, { brief, want }) => {
      const field = brief.fields.find(({ id }) => id === feld);
      if (!field) return none("Dieses Feld");
      const value =
        field.type === "choices" && typeof wert === "string" ? [wert] : wert;
      const parsed = parseValues([field], "admin", { [field.id]: value });
      const read = "values" in parsed ? parsed.values[field.id] : null;
      if (read === null) {
        throw new ToolError("Der Wert passt nicht zu diesem Feld.");
      }
      return want(
        {
          kind: "field",
          fieldId: field.id,
          label: field.label,
          value: read,
          shown: valueText(field, read),
        },
        warum,
        valueText(field, brief.values[field.id]) ? "overwrites" : null
      );
    }
  ),
  tool(
    "dateien_einsortieren",
    "Legt Dateien aus `dateien` in einen anderen Ordner aus `ordner`. Gib alle auf einmal an. Dateien mit `fest` bleiben, wo sie sind. Internes kommt nie in einen Ordner, den alle im Projekt sehen.",
    z.object({
      dateien: z
        .array(
          z.object({ datei: z.string().max(40), ordner: z.string().max(40) })
        )
        .min(1)
        .max(20),
      warum: why,
    }),
    async ({ dateien, warum }, { brief, want }) => {
      let isWider = false;
      const moves = dateien.map(({ datei, ordner }) => {
        const file = brief.files.find(({ assetId }) => assetId === datei);
        const to = brief.folders.find(({ id }) => id === ordner);
        const from = brief.folders.find(({ id }) => id === file?.vaultId);
        if (!file || !to || !from)
          return none("Diese Datei oder diesen Ordner");
        if (file.isFixed) {
          throw new ToolError(`„${file.name}“ bleibt, wo es liegt.`);
        }
        isWider ||= showsMore(from, to, brief.submitMembers);
        return {
          assetId: file.assetId,
          name: file.name,
          vaultId: to.id,
          folder: to.title,
        };
      });
      return want(
        { kind: "files", moves },
        warum,
        isWider ? "showsMore" : null
      );
    }
  ),
  tool(
    "nachricht_senden",
    "Sendet eine der vorbereiteten Nachrichten, genau so, wie sie dasteht. Wer sie bekommt, steht fest.",
    z.object({ nachricht: z.string().max(40), warum: why }),
    async ({ nachricht, warum }, { block, want }) => {
      const message = block.messages.find(({ id }) => id === nachricht);
      if (!message) return none("Diese vorbereitete Nachricht");
      const { id, to, subject, body } = message;
      return want({ kind: "message", messageId: id, to, subject, body }, warum);
    }
  ),
  tool(
    "zusammenfassung_schreiben",
    "Hält für das Büro fest, was wichtig ist. Nur das Büro liest sie.",
    z.object({
      text: z.string().trim().min(3).max(PROCESS_LIMITS.result),
      warum: why,
    }),
    ({ text, warum }, { want }) => want({ kind: "summary", text }, warum)
  ),
  tool(
    "etwas_anfordern",
    "Schlägt dem Büro vor, etwas anderes vom Kunden oder vom Montageteam anzufordern. Das Büro entscheidet.",
    z.object({
      von: z.enum(["kunde", "team"]),
      art: z.enum(["photo", "document", "text", "number"]),
      titel: z.string().trim().min(3).max(REQUEST_LIMITS.title),
      hinweis: z.string().trim().max(REQUEST_LIMITS.hint).optional(),
      tage: days,
      warum: why,
    }),
    ({ von, art, titel, hinweis, tage, warum }, { want }) =>
      want(
        {
          kind: "ask",
          to: von === "team" ? "crew" : "customer",
          what: art,
          title: titel,
          hint: hinweis ?? "",
          days: tage ?? WEEK,
        },
        warum
      )
  ),
  tool(
    "kunde_anschreiben",
    "Schlägt dem Büro eine E-Mail an den Kunden vor, in deinen Worten, in Sie-Form und ohne etwas zuzusagen. Das Büro entscheidet.",
    z.object({
      betreff: z.string().trim().min(3).max(RULE_LIMITS.subject),
      text: z.string().trim().min(10).max(RULE_LIMITS.body),
      warum: why,
    }),
    ({ betreff, text, warum }, { want }) =>
      want({ kind: "write", subject: betreff, body: text }, warum)
  ),
  tool(
    "schritt_weiter",
    "Schlägt dem Büro vor, das Projekt einen Schritt weiter zu setzen.",
    z.object({ warum: why }),
    ({ warum }, { want }) => want({ kind: "nextStep" }, warum)
  ),
  tool(
    "angebot_vorbereiten",
    "Schlägt dem Büro vor, einen Entwurf für das Angebot anzulegen.",
    z.object({ warum: why }),
    ({ warum }, { want }) => want({ kind: "offerDraft" }, warum)
  ),
  tool(
    "fertig",
    "Beendet deine Arbeit. Ruf es genau einmal auf, zuletzt und allein.",
    z.object({
      ergebnis: z
        .string()
        .trim()
        .min(1)
        .max(PROCESS_LIMITS.result)
        .describe(
          "Das Verlangte: ein kurzer Text, oder genau eine der Antworten zur Auswahl"
        ),
      warum: why,
    }),
    async ({ ergebnis, warum }, session) => {
      const { result, options } = session.block;
      const chosen = options.find(
        (option) => option.toLowerCase() === ergebnis.toLowerCase()
      );
      if (result === "choice" && !chosen) {
        throw new ToolError(
          `Nur eine dieser Antworten: ${options.map((o) => `„${o}“`).join(", ")}`
        );
      }
      session.end(result === "choice" ? (chosen ?? "") : ergebnis, warum);
      return "Danke, das war alles.";
    }
  ),
];
