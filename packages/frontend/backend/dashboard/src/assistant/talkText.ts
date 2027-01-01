/**
 * What a conversation is called in the list and by which words it is found:
 * only from what the person sees of it, never from tools or thinking. Pure.
 */
import { asWritten, type Translate } from "../language/translate";
import { wordsOf } from "../platform/searchText";
import { type HistoryMessage, isQuestion } from "./history";
import { type ProposalState, shownValue } from "./proposals";
import { type AssistantMessage, transcriptOf } from "./transcript";

/** Characters of a name, also of one the person has typed. */
export const MAX_TITLE = 80;
/** Of one answer; far more than anybody writes. */
const MAX_WORDS = 3_000;

/** One line, cut at a word. */
export function asTitle(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= MAX_TITLE) return line;
  const cut = line.slice(0, MAX_TITLE - 2);
  const space = cut.lastIndexOf(" ");
  return `${(space > MAX_TITLE / 2 ? cut.slice(0, space) : cut).trim()} …`;
}

/** The first question; null if there is none. */
export function titleOf(history: readonly HistoryMessage[]): string | null {
  const first = history.find(isQuestion);
  if (!first) return null;
  const [message] = transcriptOf([first]);
  const text = message?.parts.flatMap((part) =>
    part.type === "text" ? [part.text] : part.type === "file" ? [part.name] : []
  );
  return asTitle(text?.find((entry) => entry.trim()) ?? "") || "Gespräch";
}

/** The words of both sides, for `wordFilter`. */
export const wordsIn = (history: readonly HistoryMessage[]): string[] =>
  wordsOf(
    transcriptOf(history).flatMap(({ parts }) =>
      parts.flatMap((part) =>
        part.type === "text"
          ? [part.text]
          : part.type === "file"
            ? [part.name]
            : []
      )
    ),
    MAX_WORDS
  );

const STATE_WORDS: Record<ProposalState, string> = {
  open: "noch offen",
  running: "wird ausgeführt",
  done: "ausgeführt",
  failed: "nicht ausgeführt",
  rejected: "verworfen",
  practised: "nur geübt, nichts geändert",
  old: "nicht mehr ausführbar",
};

/** A message in plain text, with its files and cards. */
export const textOfParts = (
  parts: AssistantMessage["parts"],
  t: Translate = asWritten
): string =>
  parts
    .map((part) => {
      if (part.type === "text") return part.text;
      if (part.type === "file") return `[${t("Datei")}: ${part.name}]`;
      if (part.type !== "proposal") return "";
      const { title, lines, diagram = [], state } = part.proposal;
      return [
        `[${t("Vorschlag")}: ${title} (${t(STATE_WORDS[state])})]`,
        ...lines.map((line) => `${line.label}: ${shownValue(line)}`),
        ...diagram.map(({ depth, text }) => "– ".repeat(depth) + text),
      ].join("\n");
    })
    .filter(Boolean)
    .join("\n");
