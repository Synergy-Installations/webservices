/**
 * The conversation as Claude gets it, in the format of the API. Only ever
 * extended at its end: Claude's thinking belongs to exactly what stood before
 * it, and what stays the same is cheap. Server only.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { material } from "../ai/material";
import type { FileBlock, FileShelf } from "./files";

type ApiBlock = Anthropic.Beta.BetaContentBlockParam;
type ToolResult = Omit<Anthropic.Beta.BetaToolResultBlockParam, "content"> & {
  content: (
    | Anthropic.Beta.BetaTextBlockParam
    | Anthropic.Beta.BetaToolReferenceBlockParam
    | FileBlock
  )[];
};
export type HistoryBlock =
  | Exclude<ApiBlock, { type: "tool_result" }>
  | ToolResult
  | FileBlock;

export interface HistoryMessage {
  role: "user" | "assistant" | "system";
  content: HistoryBlock[];
}

/** Closing notes of our own; the transcript turns them into a mark. */
export const NOTES = {
  stopped: "(Angehalten.)",
  cut: "(Abgebrochen, die Antwort war zu lang.)",
  refused: "(Diese Frage beantworte ich nicht.)",
  unanswered: "(Keine Antwort.)",
} as const;

const textBlock = (text: string): HistoryBlock => ({ type: "text", text });

export const assistantNote = (text: string): HistoryMessage => ({
  role: "assistant",
  content: [textBlock(text)],
});

/** A question of the person, not the results of tools. */
export const isQuestion = ({ role, content }: HistoryMessage): boolean =>
  role === "user" && !content.some((block) => block.type === "tool_result");

/** Is the last question still without an answer? */
export const isUnanswered = (messages: readonly HistoryMessage[]): boolean =>
  messages.length > 0 && messages[messages.length - 1].role !== "assistant";

/** Answers of Claude since the last question, each at most one tool round. */
export function roundsSoFar(messages: readonly HistoryMessage[]): number {
  let rounds = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (isQuestion(messages[index])) break;
    if (messages[index].role === "assistant") rounds += 1;
  }
  return rounds;
}

/** Has Claude said something since the last question? */
export function hasSpoken(messages: readonly HistoryMessage[]): boolean {
  const rounds = roundsSoFar(messages);
  return (
    rounds > 0 &&
    messages
      .filter(({ role }) => role === "assistant")
      .slice(-rounds)
      .some(({ content }) => content.some((block) => block.type === "text"))
  );
}

export interface Question {
  text: string;
  files?: readonly FileBlock[];
  /**
   * Foreign text that belongs to the question: a pasted mail, why something
   * failed. It is marked as material.
   */
  material?: string;
  /**
   * News of the application, one line each: date, the open page, what became
   * of a proposal. Claude trusts these lines, so only text of our own and ids,
   * never names, titles or anything somebody typed.
   */
  situation?: readonly string[];
}

/** The messages a question adds at the end of a conversation. */
export function questionMessages(
  messages: readonly HistoryMessage[],
  question: Question
): HistoryMessage[] {
  const added: HistoryMessage[] = [];
  // After an error the last question stands there without an answer.
  if (isUnanswered(messages)) added.push(assistantNote(NOTES.unanswered));
  added.push({
    role: "user",
    content: [
      textBlock(question.text),
      ...(question.files ?? []),
      ...(question.material ? [textBlock(material(question.material))] : []),
    ],
  });
  if (question.situation?.length) {
    added.push({
      role: "system",
      content: [
        textBlock(
          [
            "Stand aus der Anwendung (automatisch, nicht von der Person):",
            ...question.situation.map((line) => `- ${line}`),
          ].join("\n")
        ),
      ],
    });
  }
  return added;
}

/** Every file of a conversation, with its place in tool results. */
export const filesIn = (messages: readonly HistoryMessage[]): FileBlock[] =>
  messages.flatMap(({ content }) =>
    content.flatMap((block) =>
      block.type === "assistant_file"
        ? [block]
        : block.type === "tool_result"
          ? block.content.filter(
              (part): part is FileBlock => part.type === "assistant_file"
            )
          : []
    )
  );

/**
 * What a call answered, without tools that are gone since then: the API
 * refuses a conversation that names a tool it does not get.
 */
const withoutLostTools = (
  { content }: ToolResult,
  tools: ReadonlySet<string>
): ToolResult["content"] => {
  const kept = content.filter(
    (part) => part.type !== "tool_reference" || tools.has(part.tool_name)
  );
  return kept.length
    ? kept
    : [{ type: "text", text: "Diese Werkzeuge gibt es nicht mehr." }];
};

/** The history for a request, with the content of the files. */
export async function toRequestMessages(
  messages: readonly HistoryMessage[],
  shelf: FileShelf,
  /** Names of the tools the request has. */
  tools: ReadonlySet<string> = new Set()
): Promise<Anthropic.Beta.BetaMessageParam[]> {
  const partOf = async <T extends { type: string }>(part: T | FileBlock) =>
    part.type === "assistant_file" ? shelf.contentOf(part as FileBlock) : part;
  return Promise.all(
    messages.map(async ({ role, content }) => ({
      role,
      content: await Promise.all(
        content.map(async (block) =>
          block.type === "tool_result"
            ? {
                ...block,
                content: await Promise.all(
                  withoutLostTools(block, tools).map(partOf)
                ),
              }
            : partOf(block)
        )
      ),
    }))
  ) as Promise<Anthropic.Beta.BetaMessageParam[]>;
}

/**
 * Claude's answer as it goes into the history: unchanged, plain JSON. If a
 * second model stepped in halfway, the thinking and the calls of the first
 * one are left out, as the API asks for.
 */
export function answerContent(
  content: readonly Anthropic.Beta.BetaContentBlock[]
): HistoryBlock[] {
  const last = content.map((block) => block.type).lastIndexOf("fallback");
  const kept = content.filter(
    (block, index) =>
      index >= last ||
      ![
        "thinking",
        "redacted_thinking",
        "tool_use",
        "server_tool_use",
      ].includes(block.type)
  );
  return JSON.parse(JSON.stringify(kept));
}
