/**
 * The conversation as the person sees it, made from the stored history:
 * without tools, thinking and what only Claude is told. Pure.
 */
import { chapterAsked } from "../tour/chapterCard";
import type { AssistantCard } from "./events";
import { type HistoryMessage, isQuestion, NOTES } from "./history";
import type { AssistantProposal } from "./proposals";

export type AssistantPart =
  | { type: "text"; text: string }
  | {
      type: "file";
      name: string;
      /** „Datei nicht mehr da“ */
      isGone?: true;
    }
  | { type: "proposal"; proposal: AssistantProposal }
  | { type: "card"; card: AssistantCard };

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  parts: AssistantPart[];
  /** `stopped` by the person, `cut` because it became too long. */
  note?: "stopped" | "cut";
}

/** Notes that are shown as a mark; the others need no words. */
const MARKS: [string, AssistantMessage["note"]][] = [
  [NOTES.stopped, "stopped"],
  [NOTES.cut, "cut"],
  [NOTES.refused, undefined],
  [NOTES.unanswered, undefined],
];

/** What the results of tools say where a card belongs. */
export const PROPOSED =
  /^Der Person zur Bestätigung vorgelegt: (v\d+(?:, v\d+)*)\./;

export function transcriptOf(
  history: readonly HistoryMessage[],
  proposals: readonly AssistantProposal[] = [],
  /** `id`s of files that are no longer there. */
  gone: ReadonlySet<string> = new Set()
): AssistantMessage[] {
  const messages: AssistantMessage[] = [];
  const byId = new Map(proposals.map((entry) => [entry.id, entry]));
  /** „Zeigen: Abläufe“, by the call that it belongs to. */
  const chapters = new Map<string, AssistantCard>();

  const answer = (): AssistantMessage => {
    const current = messages[messages.length - 1];
    if (current?.role === "assistant") return current;
    const next: AssistantMessage = {
      id: `m${messages.length}`,
      role: "assistant",
      parts: [],
    };
    messages.push(next);
    return next;
  };

  history.forEach((message) => {
    if (isQuestion(message)) {
      const [first, ...rest] = message.content;
      messages.push({
        id: `m${messages.length}`,
        role: "user",
        parts: [
          // Only the first text is theirs; what follows is for Claude.
          ...(first?.type === "text"
            ? [{ type: "text" as const, text: first.text }]
            : []),
          ...rest.flatMap((block) =>
            block.type === "assistant_file"
              ? [
                  {
                    type: "file" as const,
                    name: block.name,
                    ...(gone.has(block.id) ? { isGone: true as const } : {}),
                  },
                ]
              : []
          ),
        ],
      });
      return;
    }

    if (message.role === "assistant") {
      message.content.forEach((block) => {
        const card =
          block.type === "tool_use" && chapterAsked(block.name, block.input);
        if (card) chapters.set(block.id, card);
      });
      let text = message.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("")
        .trim();
      const mark = MARKS.find(([note]) => text.slice(-note.length) === note);
      if (mark) text = text.slice(0, -mark[0].length).trim();
      const target = answer();
      if (mark?.[1]) target.note = mark[1];
      if (!text) return;
      const last = target.parts[target.parts.length - 1];
      // Text of several rounds reads as one, unless a card is in between.
      if (last?.type === "text") last.text += `\n\n${text}`;
      else target.parts.push({ type: "text", text });
      return;
    }

    // Results of tools: their cards belong to the answer.
    message.content.forEach((block) => {
      if (block.type !== "tool_result") return;
      const chapter = chapters.get(block.tool_use_id);
      if (chapter && !block.is_error) {
        answer().parts.push({ type: "card", card: chapter });
      }
      block.content.forEach((part) => {
        const ids = part.type === "text" && PROPOSED.exec(part.text)?.[1];
        if (!ids) return;
        ids.split(", ").forEach((id) => {
          const proposal = byId.get(id);
          if (proposal) answer().parts.push({ type: "proposal", proposal });
        });
      });
    });
  });
  return messages.filter(({ parts, note }) => parts.length > 0 || !!note);
}
