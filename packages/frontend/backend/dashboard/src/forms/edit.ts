/**
 * What the editor does with a questionnaire: add, move, copy and delete
 * pages and questions. Every function returns a new definition; keys stay
 * with their question, copies get their own. Pure.
 */
import { type FormCondition, isGroup } from "./conditions";
import type { CoreField } from "./coreFields";
import { meaningsOf } from "./coreFields";
import {
  EMPTY_OPTION,
  emptyQuestion,
  findQuestion,
  FORM_LIMITS,
  type FormOption,
  type FormPage,
  type FormQuestion,
  PAGE_END,
  type QuestionnaireDefinition,
  questionsOf,
  withoutReferences,
} from "./definition";
import { newKey } from "./keys";
import { hasOptions, ONLY_ONCE, type QuestionKind } from "./kinds";
import type { FormLanguage } from "./texts";

type Definition = QuestionnaireDefinition;

const questionKeys = (definition: Definition): Set<string> =>
  new Set(questionsOf(definition).map(({ key }) => key));
const pageKeys = ({ pages }: Definition): Set<string> =>
  new Set([PAGE_END, ...pages.map(({ key }) => key)]);

/** `list` with one entry put behind another, at the end without one. */
function putBehind<T extends { key: string }>(
  list: readonly T[],
  entry: T,
  after?: string
): T[] {
  const index = list.findIndex(({ key }) => key === after);
  return index === -1
    ? [...list, entry]
    : [...list.slice(0, index + 1), entry, ...list.slice(index + 1)];
}

function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [entry] = next.splice(from, 1);
  next.splice(to, 0, entry);
  return next;
}

// --- Change ----------------------------------------------------------------

export const changePage = (
  definition: Definition,
  key: string,
  patch: Partial<Omit<FormPage, "key">>
): Definition => ({
  ...definition,
  pages: definition.pages.map((page) =>
    page.key === key ? { ...page, ...patch } : page
  ),
});

export const changeQuestion = (
  definition: Definition,
  key: string,
  patch: Partial<Omit<FormQuestion, "key">>
): Definition => ({
  ...definition,
  pages: definition.pages.map((page) =>
    page.questions.some((question) => question.key === key)
      ? {
          ...page,
          questions: page.questions.map((question) =>
            question.key === key ? { ...question, ...patch } : question
          ),
        }
      : page
  ),
});

/** Another core field: options forget what they stood for in the old one. */
export function assignCoreField(
  question: FormQuestion,
  coreField: CoreField | ""
): Partial<FormQuestion> {
  const meanings = meaningsOf(coreField).map(({ key }) => key);
  return {
    coreField,
    options: question.options.map((option) =>
      meanings.includes(option.means) ? option : { ...option, means: "" }
    ),
  };
}

// --- Pages -----------------------------------------------------------------

export const mayAddPage = ({ pages }: Definition): boolean =>
  pages.length < FORM_LIMITS.pages;

export function addPage(
  definition: Definition,
  after?: string
): { definition: Definition; key: string } {
  const key = newKey("seite", pageKeys(definition));
  return {
    key,
    definition: {
      ...definition,
      pages: putBehind(
        definition.pages,
        { key, title: "", text: "", questions: [], jumps: [] },
        after
      ),
    },
  };
}

export function movePage(
  definition: Definition,
  key: string,
  by: 1 | -1
): Definition {
  const { pages } = definition;
  const from = pages.findIndex((page) => page.key === key);
  const to = from + by;
  return from === -1 || to < 0 || to >= pages.length
    ? definition
    : { ...definition, pages: moved(pages, from, to) };
}

/** Tests about the questions of the page ask its copies instead. */
function askInstead(
  condition: FormCondition | null,
  names: ReadonlyMap<string, string>
): FormCondition | null {
  if (!condition) return null;
  return isGroup(condition)
    ? {
        ...condition,
        of: condition.of.map((part) => askInstead(part, names)!),
      }
    : {
        ...condition,
        question: names.get(condition.question) ?? condition.question,
      };
}

export function copyPage(
  definition: Definition,
  key: string
): { definition: Definition; key: string } | null {
  const page = definition.pages.find((entry) => entry.key === key);
  if (!page || !mayAddPage(definition)) return null;
  const taken = questionKeys(definition);
  // The one contact stays where it is.
  const copied = page.questions
    .filter(({ kind }) => !ONLY_ONCE.includes(kind))
    .slice(0, FORM_LIMITS.questions - taken.size);
  const names = new Map<string, string>();
  for (const question of copied) {
    const next = newKey("frage", taken);
    taken.add(next);
    names.set(question.key, next);
  }
  const copy: FormPage = {
    ...page,
    key: newKey("seite", pageKeys(definition)),
    title: page.title && `${page.title} (Kopie)`.slice(0, FORM_LIMITS.title),
    questions: copied.map((question) => ({
      ...question,
      ...assignCoreField(question, ""),
      key: names.get(question.key)!,
      showIf: askInstead(question.showIf, names),
    })),
    jumps: page.jumps.map((jump) => ({
      ...jump,
      if: askInstead(jump.if, names),
    })),
  };
  return {
    key: copy.key,
    definition: {
      ...definition,
      pages: putBehind(definition.pages, copy, key),
    },
  };
}

export function removePage(definition: Definition, key: string): Definition {
  const page = definition.pages.find((entry) => entry.key === key);
  if (!page || definition.pages.length < 2) return definition;
  const gone = new Set(page.questions.map((question) => question.key));
  return withoutReferences(
    {
      ...definition,
      pages: definition.pages.filter((entry) => entry.key !== key),
    },
    { page: key, question: (question) => gone.has(question) }
  );
}

// --- Questions -------------------------------------------------------------

const TITLES: Record<
  FormLanguage,
  Partial<Record<QuestionKind, string>> & { options: [string, string] }
> = {
  de: {
    contact: "Kontakt",
    address: "Wo ist die Baustelle?",
    consent:
      "Ich bin einverstanden, dass meine Angaben für die Bearbeitung meiner Anfrage verwendet werden.",
    montage: "Wunschtermin für die Montage",
    pv: "Ihre PV-Anlage planen",
    files: "Fotos und Unterlagen",
    options: ["Antwort 1", "Antwort 2"],
  },
  en: {
    contact: "Contact",
    address: "Where is the building site?",
    consent: "I agree that my details are used to process my request.",
    montage: "Preferred date for the installation",
    pv: "Plan your PV system",
    files: "Photos and documents",
    options: ["Answer 1", "Answer 2"],
  },
};

/** Room for one more, and this kind is still free. */
export const mayAddQuestion = (
  definition: Definition,
  kind?: QuestionKind
): boolean => {
  const questions = questionsOf(definition);
  return (
    questions.length < FORM_LIMITS.questions &&
    !(
      kind &&
      ONLY_ONCE.includes(kind) &&
      questions.some((question) => question.kind === kind)
    )
  );
};

export const newOption = (
  taken: readonly FormOption[],
  label = ""
): FormOption => ({
  ...EMPTY_OPTION,
  key: newKey("antwort", new Set(taken.map(({ key }) => key))),
  label,
});

export function addQuestion(
  definition: Definition,
  page: string,
  kind: QuestionKind,
  after?: string
): { definition: Definition; key: string } {
  const key = newKey("frage", questionKeys(definition));
  const texts = TITLES[definition.language];
  const isTaken = (coreField: CoreField | "") =>
    questionsOf(definition).some((entry) => entry.coreField === coreField);
  const empty = emptyQuestion(kind, key);
  const question: FormQuestion = {
    ...empty,
    title: texts[kind] ?? "",
    coreField: isTaken(empty.coreField) ? "" : empty.coreField,
    options: hasOptions(kind)
      ? texts.options.reduce<FormOption[]>(
          (options, label) => [...options, newOption(options, label)],
          []
        )
      : [],
  };
  return {
    key,
    definition: {
      ...definition,
      pages: definition.pages.map((entry) =>
        entry.key === page
          ? { ...entry, questions: putBehind(entry.questions, question, after) }
          : entry
      ),
    },
  };
}

/** One place up or down; at the edge of a page on to the next one. */
export function moveQuestion(
  definition: Definition,
  key: string,
  by: 1 | -1
): Definition {
  const { pages } = definition;
  const at = pages.findIndex((page) =>
    page.questions.some((question) => question.key === key)
  );
  if (at === -1) return definition;
  const { questions } = pages[at];
  const from = questions.findIndex((question) => question.key === key);
  const to = from + by;
  if (to >= 0 && to < questions.length) {
    return changePage(definition, pages[at].key, {
      questions: moved(questions, from, to),
    });
  }
  const neighbour = pages[at + by];
  return neighbour
    ? moveQuestionTo(definition, key, neighbour.key, by === 1)
    : definition;
}

/** To another page, at its end unless it comes from above. */
export function moveQuestionTo(
  definition: Definition,
  key: string,
  page: string,
  atStart = false
): Definition {
  const found = findQuestion(definition, key);
  if (!found || found.page.key === page) return definition;
  return {
    ...definition,
    pages: definition.pages.map((entry) => {
      if (entry.key === found.page.key) {
        return {
          ...entry,
          questions: entry.questions.filter((question) => question.key !== key),
        };
      }
      if (entry.key !== page) return entry;
      return {
        ...entry,
        questions: atStart
          ? [found.question, ...entry.questions]
          : [...entry.questions, found.question],
      };
    }),
  };
}

export function copyQuestion(
  definition: Definition,
  key: string
): { definition: Definition; key: string } | null {
  const found = findQuestion(definition, key);
  if (!found || !mayAddQuestion(definition, found.question.kind)) return null;
  const copy: FormQuestion = {
    ...found.question,
    // Two for the same field: only the first would count.
    ...assignCoreField(found.question, ""),
    key: newKey("frage", questionKeys(definition)),
  };
  return {
    key: copy.key,
    definition: changePage(definition, found.page.key, {
      questions: putBehind(found.page.questions, copy, key),
    }),
  };
}

export const removeQuestion = (
  definition: Definition,
  key: string
): Definition =>
  withoutReferences(
    {
      ...definition,
      pages: definition.pages.map((page) =>
        page.questions.some((question) => question.key === key)
          ? {
              ...page,
              questions: page.questions.filter(
                (question) => question.key !== key
              ),
            }
          : page
      ),
    },
    { question: (question) => question === key }
  );
