import type { ProposalDraft } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { germanWords, wordsOf } from "../../__tests__/catalogue";

let german: Set<string> | undefined;

/**
 * The texts that are still German. What people wrote stays as it is:
 * `written` is all of it, e.g. what is stored and what was asked for.
 */
export function stillGerman(
  texts: readonly string[],
  written: unknown
): string[] {
  const known = (german ??= germanWords());
  const theirs = new Set(wordsOf(JSON.stringify(written)));
  return texts.filter((text) =>
    wordsOf(text).some((word) => known.has(word) && !theirs.has(word))
  );
}

/** What stands on a page or is read out, from its HTML. */
export const shownWords = (html: string): string[] =>
  [
    ...html.replace(/<[^>]+>/g, "\n").split("\n"),
    // What is read out counts too.
    ...Array.from(
      html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]*)"/g),
      (match) => match[1]
    ),
  ]
    .map((text) => text.replace(/&[a-z#0-9]+;/g, " ").trim())
    .filter(Boolean);

/** The same for a card that was made for an English page. */
export const germanOnCard = (
  { title, verb = "", meaning, lines }: ProposalDraft,
  written: unknown
): string[] =>
  stillGerman(
    [
      title,
      verb,
      ...Object.values(meaning ?? {}),
      ...lines.flatMap(({ label, value, edit }) =>
        edit?.type === "choice"
          ? [label, ...(edit.options ?? []).map((option) => option.label)]
          : [label, value]
      ),
    ],
    written
  );
