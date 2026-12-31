/**
 * What Claude can use in a conversation. A tool reads, or it proposes; none
 * changes anything. Server only.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { material } from "../ai/material";
import { TimeLimitError, timeLimit } from "../platform/timeLimit";
import type { AssistantCard } from "./events";
import type { AssistantFile } from "./files";
import { isAllowedDraft, type ProposalDraft } from "./proposals";
import { touchesKeptSwitch } from "./keptSwitches";
import { withoutContactData } from "./redact";

export interface ReadAnswer {
  /**
   * For Claude; an object is written as JSON. It is marked as material, and
   * phone numbers, e-mail addresses, IBAN and UID are taken out.
   */
  data: unknown;
  /** PDFs and images Claude is to look at, loaded with `loadFile`. */
  files?: AssistantFile[];
  /** For the person: a link card, a form. Not stored. */
  cards?: AssistantCard[];
}

interface ToolOf<Input extends z.ZodType, Context, Answer> {
  /** Letters, digits, _ and -: "nachrichten_lesen". */
  name: string;
  /** For Claude: what it does, when to use it, what it cannot do. */
  description: string;
  /** Every call is checked against it before `run`. */
  input: Input;
  /** While it runs, for the person: „Liest Nachrichten …“ */
  status: string;
  /**
   * Claude gets to know this tool only when it opens this area (see
   * `areaTool`). Until then it costs nothing. Missing: always there.
   */
  area?: string;
  /**
   * Checks the rights of the person in `context` like the routes do. Throw a
   * ToolError for what Claude may know („Diese Anfrage gibt es nicht.“).
   */
  run(input: z.output<Input>, context: Context): Promise<Answer>;
}

export type AssistantTool<Context> =
  | (ToolOf<z.ZodType, Context, ReadAnswer> & { kind: "read" })
  | (ToolOf<z.ZodType, Context, ProposalDraft | ProposalDraft[]> & {
      kind: "propose";
    })
  /** Answers the names of tools that are there from now on. */
  | (ToolOf<z.ZodType, Context, string[]> & { kind: "open" });

/** A tool that looks something up. */
export const readTool = <Input extends z.ZodType, Context>(
  tool: ToolOf<Input, Context, ReadAnswer>
): AssistantTool<Context> =>
  ({ ...tool, kind: "read" }) as AssistantTool<Context>;

/** A tool that puts one or more cards in front of the person. */
export const proposeTool = <Input extends z.ZodType, Context>(
  tool: ToolOf<Input, Context, ProposalDraft | ProposalDraft[]>
): AssistantTool<Context> =>
  ({ ...tool, kind: "propose" }) as AssistantTool<Context>;

/** What an area is about, for Claude: „Rechnungen, Zahlungen, Mahnungen“. */
export type AreaNames = Readonly<Record<string, string>>;

/** The tool that opens areas. */
export const AREA_TOOL = "bereich_oeffnen";

/**
 * Opens areas of the dashboard: their tools (`area`) are part of the request
 * all the time, but the API shows them to Claude only from here on (tool
 * search with `tool_reference`). So a question about one area does not pay
 * for the tools of all the others, and what is cached stays valid.
 */
export function areaTool<Context>(
  areas: AreaNames,
  tools: readonly AssistantTool<Context>[]
): AssistantTool<Context> {
  const keys = Object.keys(areas).filter((key) =>
    tools.some(({ area }) => area === key)
  );
  const input = z.object({
    bereiche: z
      .array(z.enum(keys as [string, ...string[]]))
      .min(1)
      .max(4)
      .describe("Alle, die du für diese Frage brauchst, auf einmal"),
  });
  return {
    kind: "open",
    name: AREA_TOOL,
    description: [
      "Lädt die Werkzeuge eines Bereichs. Danach kannst du sie verwenden, auch in späteren Fragen. Öffne den Bereich ohne Rückfrage, sobald die Frage ihn berührt und noch kein Werkzeug dafür da ist. Bereiche:",
      ...keys.map((key) => `- ${key}: ${areas[key]}`),
    ].join("\n"),
    input,
    status: "Sieht nach, was es dafür gibt …",
    run: async (wanted) => {
      const { bereiche } = wanted as z.output<typeof input>;
      return tools
        .filter(({ area }) => !!area && bereiche.includes(area))
        .map(({ name }) => name);
    },
  };
}

/** A sentence for Claude, who may try something else or explain it. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

/**
 * The tools as Claude gets them. Always in the same order, so that the part
 * of the request that stays the same is paid only once.
 */
export const toolDefinitions = <Context>(
  tools: readonly AssistantTool<Context>[]
): Anthropic.Beta.BetaTool[] =>
  [...tools]
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map(({ name, description, input, area }) => {
      const { $schema: _, ...schema } = z.toJSONSchema(input, { io: "input" });
      return {
        name,
        description,
        input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
        ...(area ? { defer_loading: true } : {}),
      };
    });

/** Longer answers of a tool are cut off, with a note for Claude. */
export const MAX_RESULT_CHARS = 40_000;

export interface ToolOutcome {
  /** What Claude reads. */
  text: string;
  /** Names of tools Claude has from now on; stands alone. */
  opened?: string[];
  isError: boolean;
  drafts: ProposalDraft[];
  files: AssistantFile[];
  cards: AssistantCard[];
}

/** A tool that brought nothing; Claude reads why. */
export const noResult = (text: string): ToolOutcome => ({
  text,
  isError: true,
  drafts: [],
  files: [],
  cards: [],
});

const asText = (data: unknown): string =>
  typeof data === "string" ? data : (JSON.stringify(data) ?? "");

/**
 * Checks the input and runs the tool. Never throws: what goes wrong becomes
 * a sentence for Claude, and the details go into our log only.
 */
export async function runTool<Context>(
  tool: AssistantTool<Context> | undefined,
  input: unknown,
  context: Context,
  { ms, hideContactData }: { ms: number; hideContactData: boolean }
): Promise<ToolOutcome> {
  if (!tool) return noResult("Dieses Werkzeug gibt es nicht.");
  const checked = tool.input.safeParse(input);
  if (!checked.success) {
    return noResult(
      `Die Angaben passen nicht:\n${z.prettifyError(checked.error)}`
    );
  }
  try {
    const within = timeLimit(ms);
    if (tool.kind === "propose") {
      const answer = await within(() => tool.run(checked.data, context));
      const drafts = Array.isArray(answer) ? answer : [answer];
      if (
        !drafts.every(isAllowedDraft) ||
        drafts.some(({ action }) => touchesKeptSwitch(action))
      ) {
        throw new Error(`${tool.name} proposed a call that is not on the list`);
      }
      return { ...noResult(""), isError: false, drafts };
    }
    if (tool.kind === "open") {
      const opened = await within(() => tool.run(checked.data, context));
      return opened.length
        ? { ...noResult(""), isError: false, opened }
        : noResult("Dafür gibt es hier keine Werkzeuge.");
    }
    const answer = await within(() => tool.run(checked.data, context));
    const full = asText(answer.data);
    const safe = hideContactData ? withoutContactData(full) : full;
    const cut = safe.length > MAX_RESULT_CHARS;
    return {
      text:
        material(safe.slice(0, MAX_RESULT_CHARS)) +
        (cut ? "\nHier ist gekürzt. Frag bei Bedarf genauer nach." : ""),
      isError: false,
      drafts: [],
      files: answer.files ?? [],
      cards: answer.cards ?? [],
    };
  } catch (error) {
    if (error instanceof ToolError) return noResult(error.message);
    if (error instanceof TimeLimitError) {
      return noResult("Das hat zu lange gedauert.");
    }
    console.error("ASSISTANT_TOOL_FAILED", tool.name, error);
    return noResult("Das hat gerade nicht geklappt.");
  }
}
