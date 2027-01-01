import { z } from "zod";
import { readable } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { unmasked } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/unmask";
import type {
  ProposalDraft,
  ProposalMeaning,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  type AssistantTool,
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { readRoute, type ToolContext } from "../_context";
import { id } from "../_tools/_inputs";

/**
 * How a new area of the dashboard gets its tools: one that reads, with a line
 * for each route, and one or a few that propose. The routes check the rights,
 * the company and what the subscription includes; nothing of that stands here.
 */

type Handler = Parameters<typeof readRoute>[1];
type Call = Parameters<typeof readRoute>[2];

export interface ReadingInput {
  was: string;
  kennung?: string;
  firma?: string;
  anfrage?: string;
  suche?: string;
  seite?: string;
  von?: string;
  bis?: string;
  leistung?: string;
}

export interface Reading {
  /** For Claude: what is in it, and what of the input it needs. */
  text: string;
  route: Handler;
  at: (input: ReadingInput, context: ToolContext) => Call;
  /** Only this of the answer, before it is made readable. */
  pick?: (data: any, input: ReadingInput, context: ToolContext) => unknown;
  /**
   * As it is stored, because Claude sends it back changed: `pick` leaves out
   * what is not for Claude. Numbers and addresses in texts are taken out
   * anyway, see `unmasked`.
   */
  isRaw?: true;
}

const INPUTS = {
  kennung: id("Kennung des einen Eintrags").optional(),
  firma: z
    .string()
    .regex(/^[A-Za-z0-9]{1,64}$/)
    .describe("Kennung der Firma")
    .optional(),
  anfrage: id("Kennung der Anfrage. Ohne Angabe: die offene.").optional(),
  suche: z.string().max(100).describe("Suchwort").optional(),
  seite: z
    .string()
    .max(200)
    .describe("`weiter` aus der letzten Antwort, für den Rest der Liste")
    .optional(),
  von: z.string().max(10).describe("Erster Tag, JJJJ-MM-TT").optional(),
  bis: z.string().max(10).describe("Letzter Tag, JJJJ-MM-TT").optional(),
  leistung: z
    .string()
    .max(80)
    .describe("Nur Projekte mit dieser Leistung, zum Beispiel „Wärmepumpe“")
    .optional(),
};

const NOTHING = "Dazu gibt es noch nichts.";
const isEmpty = (data: unknown): boolean =>
  !data || (typeof data === "object" && !Object.keys(data).length);

/** The tool that reads everything of an area. */
export function readingTool({
  name,
  text,
  status,
  uses = [],
  readings,
}: {
  name: string;
  /** For Claude, one or two sentences. */
  text: string;
  status: string;
  /** What it can be asked with beside `was`. */
  uses?: (keyof typeof INPUTS)[];
  readings: Record<string, Reading>;
}): AssistantTool<ToolContext> {
  const keys = Object.keys(readings) as [string, ...string[]];
  const input = z.object({
    was: z.enum(keys),
    ...Object.fromEntries(uses.map((key) => [key, INPUTS[key]])),
  });
  return readTool({
    name,
    description: [
      text,
      ...keys.map((key) => `- ${key}: ${readings[key].text}`),
    ].join("\n"),
    input,
    status,
    async run(asked, context: ToolContext) {
      const wanted = asked as ReadingInput;
      const { route, at, pick, isRaw } = readings[wanted.was];
      const answer = await readRoute(context, route, at(wanted, context));
      const data = pick ? await pick(answer, wanted, context) : answer;
      const shown = isRaw ? data : readable(data);
      return { data: isEmpty(shown) ? NOTHING : shown };
    },
  });
}

/** For what a tool cannot do without. */
export function needed<T>(value: T | null | undefined, sentence: string): T {
  if (value === null || value === undefined || value === "") {
    throw new ToolError(sentence);
  }
  return value;
}

/** What a check of our forms says, for Claude: the errors of all fields. */
export function valid<T>(
  result:
    | { value: T }
    | { error: string }
    | { errors: Partial<Record<string, unknown>> }
): T {
  if ("value" in result) return result.value;
  const said =
    "error" in result
      ? [result.error]
      : Object.entries(result.errors).map(([key, error]) =>
          typeof error === "string" ? `${key}: ${error}` : key
        );
  throw new ToolError(`Das passt noch nicht. ${said.join(" ")}`);
}

/** Texts Claude sends back, with the numbers it never saw. */
export function kept<T>(value: T, stored: unknown, page: string): T {
  const back = unmasked(value, stored);
  if (!back) {
    throw new ToolError(
      `In dem Text steht eine Telefonnummer oder Adresse, die du nicht siehst. Lass solche Texte unverändert, oder schick die Person auf die Seite ${page}.`
    );
  }
  return back.value;
}

/** What our own logs call a change, as lines of a card. */
export const changeLines = (
  changes: readonly { key: string; before: unknown; after: unknown }[]
) =>
  changes.map(({ key, before, after }) => {
    const [old, next] = [plainWords(before), plainWords(after)];
    return {
      label: say(key).slice(0, 120),
      value: !old
        ? next || say("Leer")
        : !next
          ? say(`Entfällt. Bisher: ${old}`)
          : say(`${next}\nBisher: ${old}`),
    };
  });

/** Settings in a few words, for a card. */
export function plainWords(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(plainWords).filter(Boolean).join("\n");
  }
  if (isObject(value)) {
    return Object.entries(value)
      .filter(([key]) => !/^(id|key|_id)$/.test(key))
      .map(([, part]) => plainWords(part).replace(/\n/g, ", "))
      .filter(Boolean)
      .join(" · ");
  }
  if (typeof value === "boolean") return say(value ? "ja" : "nein");
  return value === null || value === undefined ? "" : String(value);
}

/** A card that weighs more: with what it means, and its own button. */
export const weighty = (
  card: Omit<ProposalDraft, "meaning"> & {
    verb: string;
    meaning: ProposalMeaning;
  }
): ProposalDraft => card;

/** For a page the assistant leads to instead. */
export const onlyOnPage = (sentence: string, page: string): never => {
  throw new ToolError(`${sentence} Das geht nur auf der Seite ${page}.`);
};
