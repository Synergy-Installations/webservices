/**
 * A questionnaire in short, as the assistant reads and writes it: pages with
 * questions, answers by their words, „nur wenn“ by the number of a question.
 * Everything else of the definition stays as it is. Pure.
 */
import { asksNothing } from "../builder/valueConditions";
import { type FormCondition, isGroup } from "./conditions";
import {
  EMPTY_OPTION,
  emptyQuestion,
  type FormPage,
  type FormQuestion,
  type QuestionnaireDefinition,
  readDefinition,
} from "./definition";
import { newKey } from "./keys";
import { hasOptions, type QuestionKind } from "./kinds";
import { starterDefinition } from "./starters";

export interface OutlineQuestion {
  /** Of a question that is there already; it keeps what is not named here. */
  kennung?: string;
  art: QuestionKind;
  titel: string;
  hilfe?: string;
  pflicht?: boolean;
  antworten?: string[];
  einheit?: string;
  von?: number;
  bis?: number;
  /** Shown only with one of these answers to an earlier question. */
  nur_wenn?: { frage: string; antworten: string[] };
}

export interface OutlinePage {
  kennung?: string;
  titel: string;
  text?: string;
  fragen: OutlineQuestion[];
}

export interface FormOutline {
  titel?: string;
  einleitung?: string;
  seiten?: OutlinePage[];
}

const same = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** What „nur wenn“ says about one earlier question; null if it says more. */
function plainCondition(
  condition: FormCondition | null,
  questions: readonly FormQuestion[]
): OutlineQuestion["nur_wenn"] | null {
  if (!condition) return null;
  const tests = isGroup(condition) ? condition.of : [condition];
  const [first] = tests;
  if (
    !first ||
    isGroup(first) ||
    (isGroup(condition) && condition.join !== "any" && tests.length > 1) ||
    tests.some((test) => isGroup(test) || test.question !== first.question)
  ) {
    return null;
  }
  const question = questions.find(({ key }) => key === first.question);
  if (!question) return null;
  return {
    frage: question.title,
    antworten: tests.flatMap((test) =>
      isGroup(test) || asksNothing(test.op)
        ? []
        : [
            question.options.find(({ key }) => key === test.value)?.label ??
              (test.value === true
                ? "Ja"
                : test.value === false
                  ? "Nein"
                  : String(test.value)),
          ]
    ),
  };
}

/** For reading: also what the outline cannot say, in a word. */
export function outlineOf(definition: QuestionnaireDefinition) {
  const all = definition.pages.flatMap(({ questions }) => questions);
  return {
    titel: definition.title,
    einleitung: definition.intro,
    seiten: definition.pages.map((page) => ({
      kennung: page.key,
      titel: page.title,
      text: page.text,
      spruenge: page.jumps.length || null,
      fragen: page.questions.map((question) => {
        const only = plainCondition(question.showIf, all);
        return {
          kennung: question.key,
          art: question.kind,
          titel: question.title,
          hilfe: question.help,
          pflicht: question.required,
          antworten: question.options.map(({ label }) => label),
          einheit: question.unit,
          von: question.min,
          bis: question.max,
          nur_wenn: only,
          bedingung:
            question.showIf && !only ? "mehrteilig, bleibt wie sie ist" : null,
        };
      }),
    })),
    danach: definition.after.title || definition.after.text,
    mailAnKunden: definition.mail.toCustomer,
  };
}

/**
 * The definition with what the outline says; without `before` a new one. An
 * error is a sentence for whoever wrote the outline.
 */
export function withOutline(
  outline: FormOutline,
  before: QuestionnaireDefinition | null
): { value: QuestionnaireDefinition } | { error: string } {
  const base = before ?? starterDefinition(null);
  const known = new Map(
    base.pages
      .flatMap(({ questions }) => questions)
      .map((question) => [question.key, question])
  );
  const next = {
    ...base,
    title: outline.titel ?? base.title,
    intro: outline.einleitung ?? base.intro,
  };
  if (!outline.seiten) return { value: readDefinition(next) };

  const questionKeys = new Set(known.keys());
  const pageKeys = new Set(base.pages.map(({ key }) => key));
  const made: FormQuestion[] = [];
  let error = "";

  const conditionOf = (
    only: NonNullable<OutlineQuestion["nur_wenn"]>
  ): FormCondition | null => {
    const asked = made.find(({ title }) => same(title, only.frage));
    if (!asked) {
      error ||= `„${only.frage}“ steht nicht vor der Frage, die davon abhängt.`;
      return null;
    }
    const of = only.antworten.map((answer) => ({
      question: asked.key,
      op: "is" as const,
      value: hasOptions(asked.kind)
        ? (asked.options.find(({ label }) => same(label, answer))?.key ?? null)
        : asked.kind === "yesNo"
          ? same(answer, "ja")
          : answer,
    }));
    if (!of.length || of.some(({ value }) => value === null)) {
      error ||= `Bei „${only.frage}“ gibt es die Antwort „${only.antworten.join(", ")}“ nicht.`;
      return null;
    }
    return of.length === 1 ? of[0] : { join: "any", of };
  };

  const pages: FormPage[] = outline.seiten.map((page) => {
    const old = base.pages.find(({ key }) => key === page.kennung);
    const key = old?.key ?? newKey("seite", pageKeys);
    pageKeys.add(key);
    return {
      key,
      jumps: old?.jumps ?? [],
      title: page.titel,
      text: page.text ?? old?.text ?? "",
      questions: page.fragen.map((asked) => {
        const stored = known.get(asked.kennung ?? "");
        const from =
          stored?.kind === asked.art
            ? stored
            : emptyQuestion(
                asked.art,
                stored?.key ?? newKey("frage", questionKeys)
              );
        questionKeys.add(from.key);
        const optionKeys = new Set(from.options.map((option) => option.key));
        const question: FormQuestion = {
          ...from,
          title: asked.titel,
          help: asked.hilfe ?? from.help,
          required: asked.pflicht ?? from.required,
          unit: asked.einheit ?? from.unit,
          min: asked.von ?? from.min,
          max: asked.bis ?? from.max,
          options: !asked.antworten
            ? from.options
            : asked.antworten.map((label) => {
                const there = from.options.find((option) =>
                  same(option.label, label)
                );
                if (there) return there;
                const optionKey = newKey("antwort", optionKeys);
                optionKeys.add(optionKey);
                return { ...EMPTY_OPTION, key: optionKey, label };
              }),
          showIf: asked.nur_wenn ? conditionOf(asked.nur_wenn) : from.showIf,
        };
        if (hasOptions(asked.art) && question.options.length < 2) {
          error ||= `„${asked.titel}“ braucht mindestens zwei Antworten.`;
        }
        made.push(question);
        return question;
      }),
    };
  });

  // Without a contact there is no Anfrage: the last page of the start.
  if (!made.some(({ kind }) => kind === "contact")) {
    const { pages: start } = starterDefinition(null);
    pages.push(start[start.length - 1]);
  }
  return error ? { error } : { value: readDefinition({ ...next, pages }) };
}
