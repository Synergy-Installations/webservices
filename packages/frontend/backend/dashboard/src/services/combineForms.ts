/**
 * One questionnaire for several services: first „Was brauchen Sie?“, then
 * the questions of what was chosen, and what all of them ask for (address,
 * contact, message, consent) once at the end. The result is an ordinary
 * questionnaire for the editor. Pure.
 *
 * Questions carry the key of their service in front, so the service still
 * finds its answers (`valuesForService`).
 */
import type {
  AnswerTest,
  ConditionGroup,
  FormCondition,
} from "../forms/conditions";
import {
  EMPTY_OPTION,
  emptyQuestion,
  FORM_LIMITS,
  type FormPage,
  type FormQuestion,
  PAGE_END,
  type QuestionnaireDefinition,
  readDefinition,
} from "../forms/definition";
import { isGroup } from "../forms/conditions";
import { isKey, newKey } from "../forms/keys";
import { ONLY_ONCE } from "../forms/kinds";
import { normalizeLabel } from "../templates/normalizeLabel";
import type { Service } from "./definition";
import { answerPrefix } from "./ofProject";
import { SERVICE_QUESTION } from "./ofNewSubmit";

export interface FormPart {
  service: Pick<Service, "key" | "name" | "description" | "icon">;
  definition: Pick<QuestionnaireDefinition, "pages">;
}

/** Asked once, at the end, for everybody. */
type Shared = "address" | "contact" | "message" | "consent";
const sharedKind = (question: FormQuestion): Shared | null =>
  question.coreField === "address"
    ? "address"
    : question.kind === "contact"
      ? "contact"
      : question.coreField === "message"
        ? "message"
        : question.kind === "consent" && question.isPrivacy
          ? "consent"
          : null;
const LAST: readonly Shared[] = ["address", "contact", "message", "consent"];

const isChosen = (service: string): AnswerTest => ({
  question: SERVICE_QUESTION,
  op: "is",
  value: service,
});

/** Both have to hold; flat where it can be, because depth is limited. */
const and = (
  first: FormCondition,
  second: FormCondition | null
): FormCondition =>
  !second
    ? first
    : isGroup(second) && second.join === "all"
      ? { join: "all", of: [first, ...second.of] }
      : { join: "all", of: [first, second] };

/** One of both is enough. */
const or = (first: FormCondition, second: FormCondition): ConditionGroup => ({
  join: "any",
  of: [
    ...(isGroup(first) && first.join === "any" ? first.of : [first]),
    second,
  ],
});

const withKeys = (
  condition: FormCondition | null,
  keyOf: (key: string) => string
): FormCondition | null =>
  !condition
    ? null
    : isGroup(condition)
      ? {
          ...condition,
          of: condition.of.map((part) => withKeys(part, keyOf)!),
        }
      : { ...condition, question: keyOf(condition.question) };

/** The same question in other words is another question. */
const sameness = (question: FormQuestion): string =>
  JSON.stringify([
    question.key,
    question.kind,
    normalizeLabel(question.title),
    normalizeLabel(question.help),
    question.coreField,
    question.options.map(({ key, label }) => [key, normalizeLabel(label)]),
  ]);

export type Combined =
  | { definition: QuestionnaireDefinition }
  | { error: string };

/** What it says itself; the company can change it in the editor. */
const WORDS = {
  title: "Ihre Anfrage",
  intro:
    "Sagen Sie uns, worum es geht. Was Sie nicht wissen, lassen Sie einfach aus.",
  question: "Was brauchen Sie?",
  several: "Mehrere Antworten sind möglich.",
  contact: "Ihre Kontaktdaten",
  contactText: "Wohin dürfen wir uns melden?",
};

export function combineForms(parts: readonly FormPart[]): Combined {
  if (!parts.length) return { error: "Bitte mindestens eine Leistung wählen." };
  const taken = new Set<string>([SERVICE_QUESTION, PAGE_END]);
  const free = (key: string, start: string) => {
    const own = isKey(key) && !taken.has(key) ? key : newKey(start, taken);
    taken.add(own);
    return own;
  };

  // --- What all of them ask ------------------------------------------------
  const shared = new Map<Shared, FormQuestion>();
  for (const { definition } of parts) {
    for (const page of definition.pages) {
      for (const entry of page.questions) {
        const kind = sharedKind(entry);
        if (!kind || shared.has(kind)) continue;
        // For everybody, so no condition of one service.
        shared.set(kind, { ...entry, showIf: null });
      }
    }
  }
  const sharedKeys = new Map<Shared, string>(
    Array.from(shared, ([kind, { key }]) => [kind, free(key, "frage")])
  );

  // --- The pages of each service -------------------------------------------
  const pages: FormPage[] = [];
  const known = new Map<string, FormQuestion>();
  const single = new Map<string, FormQuestion>();
  const counts = new Map<string, number>();
  for (const { definition } of parts) {
    for (const entry of definition.pages.flatMap(
      ({ questions }) => questions
    )) {
      const same = sameness(entry);
      counts.set(same, (counts.get(same) ?? 0) + 1);
    }
  }
  // Where „further“ leads if the page itself is gone; filled in below.
  const starts: string[] = [];
  const ends: { page: FormPage; part: number; jumps: FormPage["jumps"] }[] = [];
  parts.forEach(({ service, definition }, partIndex) => {
    const prefix = answerPrefix(service.key);
    const keys = new Map<string, string>();
    const keyOf = (key: string) => keys.get(key) ?? key;
    const pageKeys = new Map<string, string>();
    const own: { page: FormPage; old: FormPage }[] = [];
    for (const page of definition.pages) {
      const questions: FormQuestion[] = [];
      for (const entry of page.questions) {
        const kind = sharedKind(entry);
        if (kind) {
          keys.set(entry.key, sharedKeys.get(kind)!);
          continue;
        }
        const showIf = and(
          isChosen(service.key),
          withKeys(entry.showIf, keyOf)
        );
        const twin =
          (ONLY_ONCE.includes(entry.kind) && single.get(entry.kind)) ||
          known.get(sameness(entry));
        if (twin) {
          keys.set(entry.key, twin.key);
          twin.showIf = or(twin.showIf!, showIf);
          twin.required = twin.required || entry.required;
          continue;
        }
        const isCommon = (counts.get(sameness(entry)) ?? 0) > 1;
        const copy: FormQuestion = {
          ...entry,
          key: free(isCommon ? entry.key : `${prefix}${entry.key}`, "frage"),
          options: entry.options.map((option) => ({ ...option })),
          showIf,
        };
        keys.set(entry.key, copy.key);
        known.set(sameness(entry), copy);
        if (ONLY_ONCE.includes(entry.kind)) single.set(entry.kind, copy);
        questions.push(copy);
      }
      if (!questions.length) continue;
      const key = free(`${prefix}${page.key}`, "seite");
      pageKeys.set(page.key, key);
      own.push({ page: { ...page, key, questions, jumps: [] }, old: page });
    }
    starts[partIndex] = own[0]?.page.key ?? "";
    for (const { page, old } of own) {
      pages.push(page);
      const jumps = old.jumps.map(({ if: condition, to }) => {
        // A page that is gone: the next one of this service that is left.
        const from = definition.pages.findIndex(({ key }) => key === to);
        const target =
          from === -1
            ? undefined
            : definition.pages
                .slice(from)
                .map(({ key }) => pageKeys.get(key))
                .find(Boolean);
        return {
          if: and(isChosen(service.key), withKeys(condition, keyOf)),
          to: target ?? "",
        };
      });
      if (jumps.length) ends.push({ page, part: partIndex, jumps });
    }
  });

  // --- Around it -----------------------------------------------------------
  const lastKey = free("kontakt", "seite");
  for (const { page, part, jumps } of ends) {
    const after = starts.slice(part + 1).find(Boolean) ?? lastKey;
    page.jumps = jumps.map(({ if: condition, to }) => ({
      if: condition,
      to: to || after,
    }));
  }
  const first: FormPage = {
    key: free("auswahl", "seite"),
    title: WORDS.question,
    text: "",
    questions: [
      {
        ...emptyQuestion("cards", SERVICE_QUESTION),
        title: WORDS.question,
        help: WORDS.several,
        required: true,
        several: true,
        options: parts.map(({ service }) => ({
          ...EMPTY_OPTION,
          key: service.key,
          label: service.name,
          help: service.description,
          icon: service.icon,
        })),
      },
    ],
    jumps: [],
  };
  const last: FormPage = {
    key: lastKey,
    title: WORDS.contact,
    text: WORDS.contactText,
    questions: LAST.flatMap((kind) => {
      const entry = shared.get(kind);
      return entry ? [{ ...entry, key: sharedKeys.get(kind)! }] : [];
    }),
    jumps: [],
  };
  const all = [first, ...pages, last];
  const questions = all.reduce((sum, page) => sum + page.questions.length, 0);
  if (
    all.length > FORM_LIMITS.pages ||
    questions > FORM_LIMITS.questions ||
    parts.length > FORM_LIMITS.options
  ) {
    return {
      error: `Das wird zu lang: höchstens ${FORM_LIMITS.pages} Seiten und ${FORM_LIMITS.questions} Fragen. Bitte weniger Leistungen wählen.`,
    };
  }
  return {
    definition: readDefinition({
      title: WORDS.title,
      intro: WORDS.intro,
      pages: all,
    }),
  };
}
