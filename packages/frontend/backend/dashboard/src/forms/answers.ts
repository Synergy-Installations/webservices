/**
 * The answers to an own questionnaire: checked the same way in the browser,
 * page by page, and on the server, all at once. Pure.
 */
import {
  isDayKey,
  isEmail,
  isObject,
  readNumber,
  readTypedNumber,
  readText,
} from "../platform/inputs";
import { evaluatePlan } from "../pvConfigurator/energy";
import { parsePvPlan, type PvPlan } from "../pvConfigurator/plan";
import type { PlainAnswers } from "./conditions";
import {
  type FormQuestion,
  type QuestionnaireDefinition,
  questionsOf,
} from "./definition";
import { fileProblem, readFile, type FormFile } from "./files";
import { shownPages, type ShownPage } from "./flow";
import { isOnlyText } from "./kinds";
import type { FormLanguage, FormWords } from "./texts";

export interface AddressAnswer {
  street: string;
  zip: string;
  city: string;
}
export interface ContactAnswer {
  name: string;
  email: string;
  phone: string;
}
export interface MontageAnswer {
  day: string;
  endDay: string;
  teamId: string;
}
export type FormAnswer =
  | string
  | number
  | boolean
  | string[]
  | AddressAnswer
  | ContactAnswer
  | MontageAnswer
  | FormFile[]
  | PvPlan;
export type FormAnswers = Record<string, unknown>;

/** By the key of the question; parts of it as „frage.email“. */
export type AnswerErrors = Record<string, string>;

export interface AnswerRules {
  words: FormWords;
  /** "YYYY-MM-DD" */
  today: string;
  maxFileMb: number;
  /** How the person writes numbers. */
  language: FormLanguage;
  /** Server: did this questionnaire hand out the place of the file? */
  isOwnFile?: (path: string) => boolean;
}

const part = (value: unknown, max = 200) =>
  readText(value).replace(/\s+/g, " ").slice(0, max);

export const readAddress = (value: unknown): AddressAnswer => {
  const input = isObject(value) ? value : {};
  return {
    street: part(input.street),
    zip: part(input.zip, 12),
    city: part(input.city, 100),
  };
};
export const readContact = (value: unknown): ContactAnswer => {
  const input = isObject(value) ? value : {};
  return {
    name: part(input.name),
    email: part(input.email, 254).toLowerCase(),
    phone: part(input.phone, 50),
  };
};
export const readMontage = (value: unknown): MontageAnswer | null => {
  const input = isObject(value) ? value : {};
  if (!isDayKey(input.day)) return null;
  return {
    day: input.day,
    endDay:
      isDayKey(input.endDay) && input.endDay >= input.day
        ? input.endDay
        : input.day,
    teamId:
      typeof input.teamId === "string" && /^[a-f0-9]{24}$/i.test(input.teamId)
        ? input.teamId
        : "",
  };
};

/** „Hauptstraße 1, 8010 Graz“ */
export const addressLine = ({ street, zip, city }: AddressAnswer): string =>
  [street, [zip, city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

const isPhone = (text: string) =>
  /^\+?[\d\s()/.-]+$/.test(text) && text.replace(/\D/g, "").length >= 5;

type Checked = { value: FormAnswer | null } | { errors: AnswerErrors };

/** Null: not answered. What comes from outside is made into what we know. */
export function checkAnswer(
  question: FormQuestion,
  input: unknown,
  rules: AnswerRules
): Checked {
  const { words } = rules;
  const { key, required } = question;
  const fail = (text: string, field = ""): Checked => ({
    errors: { [field ? `${key}.${field}` : key]: text },
  });
  const nothing = (text: string): Checked =>
    required ? fail(text) : { value: null };

  switch (question.kind) {
    case "note":
      return { value: null };
    case "choice":
    case "multiple":
    case "cards": {
      const wanted = Array.isArray(input) ? input : [input];
      const keys = question.options
        .map((option) => option.key)
        .filter((option) => wanted.includes(option));
      if (!keys.length) return nothing(words("choose"));
      return { value: question.several ? keys : keys[0] };
    }
    case "yesNo":
      return typeof input === "boolean"
        ? { value: input }
        : nothing(words("choose"));
    case "consent":
      return input === true ? { value: true } : nothing(words("agree"));
    case "text": {
      const text = question.isLong
        ? readText(input).replace(/\r\n/g, "\n")
        : readText(input).replace(/\s+/g, " ");
      if (!text) return nothing(words("required"));
      if (text.length > question.maxLength) {
        return fail(words("tooLong", { limit: question.maxLength }));
      }
      return question.coreField === "phone" && !isPhone(text)
        ? fail(words("phone"))
        : { value: text };
    }
    case "number":
      return checkNumber(question, input, rules, nothing, fail);
    case "date":
      if (!isDayKey(input)) return nothing(words("day"));
      return question.onlyFuture && input < rules.today
        ? fail(words("past"))
        : { value: input };
    case "address": {
      const address = readAddress(input);
      const missing = (["street", "zip", "city"] as const).filter(
        (field) => !address[field]
      );
      if (missing.length === 3 && !required) return { value: null };
      return missing.length
        ? {
            errors: Object.fromEntries(
              missing.map((field) => [`${key}.${field}`, words("required")])
            ),
          }
        : { value: address };
    }
    case "contact": {
      const contact = readContact(input);
      if (question.phone === "off") contact.phone = "";
      const errors: AnswerErrors = {};
      if (!contact.name) errors[`${key}.name`] = words("required");
      if (!isEmail(contact.email)) errors[`${key}.email`] = words("email");
      if (
        contact.phone ? !isPhone(contact.phone) : question.phone === "required"
      ) {
        errors[`${key}.phone`] = words(contact.phone ? "phone" : "required");
      }
      return Object.keys(errors).length ? { errors } : { value: contact };
    }
    case "files": {
      const files = (Array.isArray(input) ? input : [])
        .map(readFile)
        .filter((file): file is FormFile => file !== null)
        .filter((file) => rules.isOwnFile?.(file.path) ?? true);
      if (!files.length) return nothing(words("files"));
      if (files.length > question.maxFiles) {
        return fail(words("tooManyFiles", { limit: question.maxFiles }));
      }
      for (const file of files) {
        const problem = fileProblem(file, question.fileKinds, rules.maxFileMb);
        if (problem) {
          return fail(
            words(problem, { name: file.name, limit: rules.maxFileMb })
          );
        }
      }
      return { value: files };
    }
    case "montage": {
      const montage = readMontage(input);
      if (!montage) return nothing(words("day"));
      return montage.day < rules.today
        ? fail(words("past"))
        : { value: montage };
    }
    case "pv": {
      const plan = parsePvPlan(input);
      // Without a roof there is nothing to see in it.
      return plan && evaluatePlan(plan)
        ? { value: plan }
        : nothing(words("pvOpen"));
    }
  }
}

function checkNumber(
  { min, max, step, hasSlider }: FormQuestion,
  input: unknown,
  { words, language }: AnswerRules,
  nothing: (text: string) => Checked,
  fail: (text: string) => Checked
): Checked {
  if (input === undefined || input === null || readText(input) === "") {
    if (typeof input !== "number") return nothing(words("required"));
  }
  const number = readTypedNumber(input, language);
  if (number === null) return fail(words("number"));
  if (min !== null && number < min) return fail(words("min", { limit: min }));
  if (max !== null && number > max) return fail(words("max", { limit: max }));
  if (hasSlider) {
    // The slider only stops at steps; typed numbers go to the nearest one.
    const start = min ?? 0;
    const near = start + Math.round((number - start) / step) * step;
    return { value: Number(near.toFixed(6)) };
  }
  return { value: Number(number.toFixed(6)) };
}

/** An answer as conditions compare it; nothing for unreadable ones. */
export function plainAnswer(
  question: Pick<FormQuestion, "kind">,
  answer: unknown
): PlainAnswers[string] {
  if (answer === null || answer === undefined) return null;
  switch (question.kind) {
    case "contact":
      return readContact(answer).email || null;
    case "address":
      return addressLine(readAddress(answer)) || null;
    case "montage":
      return readMontage(answer)?.day ?? null;
    case "files":
      return Array.isArray(answer) && answer.length ? answer.length : null;
    case "pv":
      return isObject(answer) ? true : null;
    case "number":
      return readNumber(answer);
    case "consent":
      return answer === true ? true : null;
    case "note":
      return null;
    default:
      if (Array.isArray(answer)) {
        return answer.filter(
          (entry): entry is string => typeof entry === "string"
        );
      }
      return typeof answer === "string" || typeof answer === "boolean"
        ? answer
        : null;
  }
}

export const plainAnswers = (
  definition: Pick<QuestionnaireDefinition, "pages">,
  answers: FormAnswers
): PlainAnswers =>
  Object.fromEntries(
    questionsOf(definition).map((question) => [
      question.key,
      plainAnswer(question, answers[question.key]),
    ])
  );

/** The answers on one page; empty when all is well. */
export function pageErrors(
  { questions }: ShownPage,
  answers: FormAnswers,
  rules: AnswerRules
): AnswerErrors {
  const errors: AnswerErrors = {};
  for (const question of questions) {
    const checked = checkAnswer(question, answers[question.key], rules);
    if ("errors" in checked) Object.assign(errors, checked.errors);
  }
  return errors;
}

export interface CheckedAnswers {
  shown: ShownPage[];
  /** Only of questions that were shown and answered. */
  answers: Record<string, FormAnswer>;
}

/**
 * What can be read of the answers so far, whatever is still missing: for
 * looking something up before it is sent. `errors` only of what was shown.
 */
export function sortAnswers(
  definition: Pick<QuestionnaireDefinition, "pages">,
  input: unknown,
  rules: AnswerRules
): CheckedAnswers & { errors: AnswerErrors } {
  const sent = isObject(input) ? input : {};
  const clean: Record<string, FormAnswer> = {};
  const errors: Record<string, AnswerErrors> = {};
  for (const question of questionsOf(definition)) {
    if (isOnlyText(question.kind)) continue;
    const checked = checkAnswer(question, sent[question.key], rules);
    if ("errors" in checked) errors[question.key] = checked.errors;
    else if (checked.value !== null) clean[question.key] = checked.value;
  }
  // Which questions count depends on answers that hold.
  const shown = shownPages(definition, plainAnswers(definition, clean));
  const visible = shown.flatMap((page) => page.questions);
  const wrong = Object.assign(
    {},
    ...visible.map(({ key }) => errors[key] ?? {})
  ) as AnswerErrors;
  return {
    shown,
    answers: Object.fromEntries(
      visible
        .filter(({ key }) => key in clean)
        .map(({ key }) => [key, clean[key]])
    ),
    errors: wrong,
  };
}

/** Everything at once, on the server or before „Absenden“. */
export function checkAnswers(
  definition: Pick<QuestionnaireDefinition, "pages">,
  input: unknown,
  rules: AnswerRules
): { value: CheckedAnswers } | { errors: AnswerErrors } {
  const { errors, ...value } = sortAnswers(definition, input, rules);
  return Object.keys(errors).length ? { errors } : { value };
}

/** Who sent it, from the contact question or the fields assigned to it. */
export function contactOf({
  shown,
  answers,
}: CheckedAnswers): ContactAnswer | null {
  const question = shown
    .flatMap((page) => page.questions)
    .find((entry) => entry.kind === "contact");
  const contact = question && answers[question.key];
  return contact ? (contact as ContactAnswer) : null;
}
