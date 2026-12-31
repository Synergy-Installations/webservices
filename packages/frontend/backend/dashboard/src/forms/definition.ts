/**
 * An own questionnaire: pages with questions, what it looks like and what
 * happens afterwards. Pure, no database.
 *
 * `readDefinition` accepts anything and returns something that can be shown:
 * a draft may be unfinished. Whether it can go online says `publishProblems`
 * (publishCheck.ts). A published version never changes any more.
 */
import { isObject, readNumber, readText } from "../platform/inputs";
import {
  type FormCondition,
  readCondition,
  testsIn,
  withoutQuestions,
} from "./conditions";
import { type CoreField, isCoreFieldOf, meaningsOf } from "./coreFields";
import { isKey, newKey } from "./keys";
import { hasOptions, isQuestionKind, type QuestionKind } from "./kinds";
import { type FormLook, readFormLook, STANDARD_FORM_LOOK } from "./look";
import {
  BUTTON_KEYS,
  type ButtonKey,
  type FormLanguage,
  isFormLanguage,
} from "./texts";

export const FORM_LIMITS = {
  pages: 30,
  /** On all pages together. */
  questions: 100,
  options: 40,
  jumps: 10,
  title: 200,
  text: 2000,
  files: 20,
  recipients: 10,
} as const;

export interface FormOption {
  key: string;
  label: string;
  help: string;
  /** Name of a picture from the small set, see icons.ts; "" = none. */
  icon: string;
  /** What it stands for, if the question is assigned to a core field. */
  means: string;
}

export interface FormQuestion {
  key: string;
  kind: QuestionKind;
  title: string;
  help: string;
  required: boolean;
  /** Null: always there. */
  showIf: FormCondition | null;
  coreField: CoreField | "";
  /** Only for choices and cards. */
  options: FormOption[];
  /** Cards: more than one. */
  several: boolean;
  /** Text: a big field. */
  isLong: boolean;
  /** Text and number. */
  placeholder: string;
  /** Text: at most this many letters. */
  maxLength: number;
  /** Number. */
  unit: string;
  min: number | null;
  max: number | null;
  step: number;
  hasSlider: boolean;
  /** Date: not before today. */
  onlyFuture: boolean;
  /** Contact. */
  phone: "required" | "optional" | "off";
  /** Files. */
  fileKinds: "all" | "photos" | "documents";
  maxFiles: number;
  /** Consent: with a link to the data protection page of the company. */
  isPrivacy: boolean;
  /** PV: which configurator of the company; "" = the standard one. */
  configurator: string;
}

export const PAGE_END = "end";

/** „weiter zu Seite …, wenn …“; the first that applies counts. */
export interface PageJump {
  if: FormCondition | null;
  /** Key of a page, or PAGE_END. */
  to: string;
}

export interface FormPage {
  key: string;
  title: string;
  text: string;
  questions: FormQuestion[];
  /** Without one that applies the next page follows. */
  jumps: PageJump[];
}

export interface AfterForm {
  kind: "thanks" | "redirect";
  title: string;
  text: string;
  /** Only https. */
  url: string;
}

export interface FormMail {
  toCustomer: boolean;
  subject: string;
  text: string;
  /** Adds the invitation to follow the project in the dashboard. */
  withInvitation: boolean;
}

export interface QuestionnaireDefinition {
  language: FormLanguage;
  title: string;
  intro: string;
  pages: FormPage[];
  look: FormLook;
  /** Only what differs from the standard. */
  buttons: Partial<Record<ButtonKey, string>>;
  after: AfterForm;
  mail: FormMail;
  /** Who in the office gets a mail; empty: the office of the company. */
  recipients: string[];
  /** Key of the Vorlage for the steps; "" = the one that fits. */
  template: string;
  /** Users who take part in every Anfrage from it, besides the usual. */
  participants: string[];
  /** Shown as „Eingegangen über“; "" = the name of the questionnaire. */
  sourceName: string;
}

const line = (value: unknown, max: number = FORM_LIMITS.title): string =>
  readText(value).replace(/\s+/g, " ").slice(0, max);
/** Unlike `line` it keeps the spaces, so that typing does not lose them. */
const written = (value: unknown, max: number = FORM_LIMITS.text): string =>
  typeof value === "string" ? value.slice(0, max) : "";
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const between = (value: unknown, min: number, max: number, standard: number) =>
  Math.min(max, Math.max(min, readNumber(value) ?? standard));

export const EMPTY_OPTION: Omit<FormOption, "key"> = {
  label: "",
  help: "",
  icon: "",
  means: "",
};

export const emptyQuestion = (
  kind: QuestionKind,
  key: string
): FormQuestion => ({
  key,
  kind,
  title: "",
  help: "",
  required: kind === "contact" || kind === "consent",
  showIf: null,
  coreField: kind === "address" ? "address" : "",
  options: [],
  several: false,
  isLong: false,
  placeholder: "",
  maxLength: 2000,
  unit: "",
  min: null,
  max: null,
  step: 1,
  hasSlider: false,
  onlyFuture: false,
  phone: "optional",
  fileKinds: "all",
  maxFiles: 5,
  isPrivacy: kind === "consent",
  configurator: "",
});

/** A key of its own: the stored one, unless somebody else has it. */
function takeKey(value: unknown, start: string, taken: Set<string>): string {
  const key = isKey(value) && !taken.has(value) ? value : newKey(start, taken);
  taken.add(key);
  return key;
}

function readOptions(value: unknown, coreField: CoreField | ""): FormOption[] {
  const taken = new Set<string>();
  const meanings = meaningsOf(coreField).map(({ key }) => key);
  return list(value)
    .filter(isObject)
    .slice(0, FORM_LIMITS.options)
    .map((option) => ({
      key: takeKey(option.key, "antwort", taken),
      label: written(option.label, FORM_LIMITS.title),
      help: written(option.help, 300),
      icon: line(option.icon, 40),
      means: meanings.includes(option.means as string)
        ? (option.means as string)
        : "",
    }));
}

function readQuestion(
  value: Record<string, unknown>,
  taken: Set<string>
): FormQuestion | null {
  if (!isQuestionKind(value.kind)) return null;
  const { kind } = value;
  const key = takeKey(value.key, "frage", taken);
  const base = emptyQuestion(kind, key);
  const coreField = isCoreFieldOf(value.coreField, kind) ? value.coreField : "";
  const min = readNumber(value.min);
  const max = readNumber(value.max);
  return {
    ...base,
    title: written(value.title, FORM_LIMITS.title),
    help: written(value.help),
    // Without its contact nobody can answer an Anfrage.
    required:
      kind === "contact"
        ? true
        : // Some weeks no day is free; the Anfrage must arrive anyway.
          kind === "note" || kind === "montage"
          ? false
          : value.required === true,
    showIf: readCondition(value.showIf),
    coreField,
    options: hasOptions(kind) ? readOptions(value.options, coreField) : [],
    several: kind === "multiple" || (kind === "cards" && !!value.several),
    isLong: kind === "text" && value.isLong === true,
    placeholder: written(value.placeholder, FORM_LIMITS.title),
    maxLength: Math.round(between(value.maxLength, 1, 5000, base.maxLength)),
    unit: written(value.unit, 20),
    min,
    max,
    step: between(value.step, 0.001, 1_000_000, 1),
    hasSlider: kind === "number" && value.hasSlider === true,
    onlyFuture: kind === "date" && value.onlyFuture === true,
    phone:
      value.phone === "required" || value.phone === "off"
        ? value.phone
        : "optional",
    fileKinds:
      value.fileKinds === "photos" || value.fileKinds === "documents"
        ? value.fileKinds
        : "all",
    maxFiles: Math.round(
      between(value.maxFiles, 1, FORM_LIMITS.files, base.maxFiles)
    ),
    isPrivacy: kind === "consent" && value.isPrivacy !== false,
    configurator: isKey(value.configurator) ? value.configurator : "",
  };
}

function readPages(value: unknown): FormPage[] {
  const pageKeys = new Set<string>([PAGE_END]);
  const questionKeys = new Set<string>();
  let questions = 0;
  const pages = list(value)
    .filter(isObject)
    .slice(0, FORM_LIMITS.pages)
    .map((page) => ({
      key: takeKey(page.key, "seite", pageKeys),
      title: written(page.title, FORM_LIMITS.title),
      text: written(page.text),
      questions: list(page.questions)
        .filter(isObject)
        .map((question) =>
          questions < FORM_LIMITS.questions
            ? readQuestion(question, questionKeys)
            : null
        )
        .filter((question): question is FormQuestion => {
          if (question) questions += 1;
          return question !== null;
        }),
      jumps: list(page.jumps)
        .filter(isObject)
        .slice(0, FORM_LIMITS.jumps)
        .map((jump) => ({ if: readCondition(jump.if), to: line(jump.to, 40) }))
        .filter((jump) => jump.to),
    }));
  return pages.length
    ? pages
    : [{ key: "start", title: "", text: "", questions: [], jumps: [] }];
}

export function readDefinition(value: unknown): QuestionnaireDefinition {
  const input = isObject(value) ? value : {};
  const after = isObject(input.after) ? input.after : {};
  const mail = isObject(input.mail) ? input.mail : {};
  const buttons = isObject(input.buttons) ? input.buttons : {};
  const unique = (values: unknown, max: number) =>
    Array.from(
      new Set(
        list(values)
          .map((entry) => line(entry))
          .filter(Boolean)
      )
    ).slice(0, max);
  return {
    language: isFormLanguage(input.language) ? input.language : "de",
    title: written(input.title, FORM_LIMITS.title),
    intro: written(input.intro),
    pages: readPages(input.pages),
    look: readFormLook(input.look ?? STANDARD_FORM_LOOK),
    buttons: Object.fromEntries(
      BUTTON_KEYS.map((key) => [key, written(buttons[key], 80)]).filter(
        ([, text]) => text
      )
    ),
    after: {
      kind: after.kind === "redirect" ? "redirect" : "thanks",
      title: written(after.title, FORM_LIMITS.title),
      text: written(after.text),
      url: line(after.url, 500),
    },
    mail: {
      toCustomer: mail.toCustomer !== false,
      subject: written(mail.subject, FORM_LIMITS.title),
      text: written(mail.text),
      withInvitation: mail.withInvitation !== false,
    },
    recipients: unique(input.recipients, FORM_LIMITS.recipients),
    template: line(input.template, 80),
    participants: unique(input.participants, 20).filter((id) =>
      /^[a-f0-9]{24}$/i.test(id)
    ),
    sourceName: written(input.sourceName, 80),
  };
}

/** What a visitor gets: nothing about who receives it and what happens then. */
export type ShownDefinition = Pick<
  QuestionnaireDefinition,
  "language" | "title" | "intro" | "pages" | "look" | "buttons" | "after"
>;

export const forVisitors = ({
  language,
  title,
  intro,
  pages,
  look,
  buttons,
  after,
}: QuestionnaireDefinition): ShownDefinition => ({
  language,
  title,
  intro,
  pages,
  look,
  buttons,
  after,
});

export const questionsOf = (
  definition: Pick<QuestionnaireDefinition, "pages">
): FormQuestion[] => definition.pages.flatMap((page) => page.questions);

/** Page and question at once, to point somewhere. */
export function findQuestion(
  definition: Pick<QuestionnaireDefinition, "pages">,
  key: string
): { page: FormPage; question: FormQuestion } | null {
  for (const page of definition.pages) {
    const question = page.questions.find((entry) => entry.key === key);
    if (question) return { page, question };
  }
  return null;
}

/** What conditions on this place can ask about: everything before it. */
export function questionsBefore(
  definition: Pick<QuestionnaireDefinition, "pages">,
  place: { page: string; question?: string }
): FormQuestion[] {
  const before: FormQuestion[] = [];
  for (const page of definition.pages) {
    for (const question of page.questions) {
      if (question.key === place.question) return before;
      before.push(question);
    }
    if (page.key === place.page) return before;
  }
  return before;
}

/**
 * Everything that names this question or page, without it: a deleted
 * question must not leave a condition nobody can fulfil.
 */
export function withoutReferences(
  definition: QuestionnaireDefinition,
  isGone: { question?: (key: string) => boolean; page?: string }
): QuestionnaireDefinition {
  const gone = isGone.question ?? (() => false);
  return {
    ...definition,
    pages: definition.pages.map((page) => ({
      ...page,
      questions: page.questions.map((question) =>
        testsIn(question.showIf).some((test) => gone(test.question))
          ? { ...question, showIf: withoutQuestions(question.showIf, gone) }
          : question
      ),
      jumps: page.jumps.flatMap((jump) => {
        if (jump.to === isGone.page) return [];
        if (!testsIn(jump.if).some((test) => gone(test.question))) {
          return [jump];
        }
        const left = withoutQuestions(jump.if, gone);
        // Without its condition it would always jump.
        return left ? [{ ...jump, if: left }] : [];
      }),
    })),
  };
}

/** The questionnaire without a kind of question the company switched off. */
export function withoutKind(
  definition: QuestionnaireDefinition,
  kind: QuestionKind
): QuestionnaireDefinition {
  const gone = new Set(
    questionsOf(definition)
      .filter((question) => question.kind === kind)
      .map(({ key }) => key)
  );
  if (!gone.size) return definition;
  const { pages, ...rest } = withoutReferences(definition, {
    question: (key) => gone.has(key),
  });
  return {
    ...rest,
    pages: pages.map((page) => {
      const questions = page.questions.filter(({ key }) => !gone.has(key));
      // Passed over (see flow.ts): it was only there for that question.
      const isLeft = questions.length || !page.questions.length;
      return { ...page, questions, ...(isLeft ? {} : { title: "", text: "" }) };
    }),
  };
}
