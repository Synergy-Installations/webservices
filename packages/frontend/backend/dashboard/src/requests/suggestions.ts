/**
 * What the services of a project need and nobody has asked for yet. What the
 * questionnaire already holds is named, but not proposed. Pure.
 */
import { isObject, readText } from "../platform/inputs";
import type { ProjectRequirement } from "../services/ofProject";
import { STEP_PHASES } from "../templates/stepTexts";
import { normalizeLabel } from "../templates/normalizeLabel";
import { type RequestInput, sameTitle, type StoredRequest } from "./request";

export interface RequestSuggestion {
  key: string;
  request: Pick<
    RequestInput,
    "kind" | "title" | "hint" | "picture" | "isRequired" | "to" | "originKey"
  >;
  /** Names of the services that need it. */
  services: string[];
  /** „Planung“: needed by the end of this part of the work. */
  phase: string;
  /** Where it is already: the question it was sent with. */
  known: string | null;
}

/** A question of the questionnaire somebody has answered. */
export interface AnsweredQuestion {
  label: string;
  hasFiles: boolean;
}

const valuesOf = (value: unknown): unknown[] =>
  value instanceof Map
    ? Array.from(value.values())
    : isObject(value)
      ? Object.values(value)
      : [];

const isAnswered = (selected: Record<string, unknown>): boolean =>
  !!readText(selected.inputValue) ||
  !!readText(selected.selectedValue) ||
  (Array.isArray(selected.selectedOptions) &&
    selected.selectedOptions.some((option) => !!readText(option)));

/** Labels only; what somebody answered is not needed here. */
export const answeredQuestions = (data: unknown): AnsweredQuestion[] =>
  valuesOf(data).flatMap((question) => {
    const { form, title } = question as { form?: unknown; title?: unknown };
    return valuesOf(form).flatMap((entry): AnsweredQuestion[] => {
      if (!isObject(entry)) return [];
      const selected = isObject(entry.selected) ? entry.selected : {};
      const hasFiles =
        Array.isArray(selected.selectedFiles) &&
        selected.selectedFiles.length > 0;
      if (!hasFiles && !isAnswered(selected)) return [];
      const label =
        readText(selected.questionTitle) ||
        readText(entry.title) ||
        readText(title);
      return label ? [{ label, hasFiles }] : [];
    });
  });

/** Words that say nothing about what is meant. */
const FILLING = new Set(
  (
    "foto fotos bild bilder datei dateien dokument hochladen laden schicken " +
    "vom von der die das des dem den ihr ihre ihres ihrer ihrem ihren " +
    "ein eine einen einer und oder zum zur im in an am auf mit bei fur " +
    "bitte letzte letzter aktuelle sie wie was ist haben offen"
  ).split(" ")
);
const wordsOf = (text: string): string[] =>
  normalizeLabel(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !FILLING.has(word));

/** At least half of what it is called stands in the question, too. */
function fits(title: string, label: string): boolean {
  const wanted = wordsOf(title);
  const there = new Set(wordsOf(label));
  const found = wanted.filter((word) => there.has(word)).length;
  return wanted.length > 0 && found * 2 >= wanted.length && found > 0;
}

const KINDS = { photo: "photo", document: "document", answer: "text" } as const;

export function suggestionsFrom({
  requirements,
  requests,
  questions,
}: {
  requirements: readonly ProjectRequirement[];
  /** Of this project, whatever became of them. */
  requests: readonly Pick<StoredRequest, "title" | "originKey" | "state">[];
  questions: readonly AnsweredQuestion[];
}): RequestSuggestion[] {
  const asked = requests.filter(({ state }) => state !== "withdrawn");
  return requirements.flatMap((need): RequestSuggestion[] => {
    // The office does not ask itself.
    if (need.from === "office") return [];
    const originKey = `${need.services[0]?.key ?? ""}:${need.id}`;
    const isAsked = asked.some(
      (request) =>
        request.originKey === originKey || sameTitle(request.title, need.title)
    );
    if (isAsked) return [];
    const isAnswer = need.kind === "answer";
    return [
      {
        key: originKey,
        request: {
          kind: KINDS[need.kind],
          title: need.title,
          hint: need.hint,
          picture: need.picture,
          isRequired: need.isRequired,
          to: need.from,
          originKey,
        },
        services: need.services.map(({ name }) => name),
        phase: STEP_PHASES[need.phase] ?? STEP_PHASES[0],
        known:
          need.from === "customer"
            ? (questions.find(
                ({ label, hasFiles }) =>
                  hasFiles !== isAnswer && fits(need.title, label)
              )?.label ?? null)
            : null,
      },
    ];
  });
}
