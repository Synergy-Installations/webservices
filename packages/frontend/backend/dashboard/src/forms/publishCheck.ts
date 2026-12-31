/**
 * What has to be right before a questionnaire goes online, in sentences for
 * the office. Pure; the editor shows them while somebody builds, the server
 * asks again before it publishes.
 */
import { asksNothing } from "../builder/valueConditions";
import { isEmail, readNumber } from "../platform/inputs";
import { type FormCondition, isUnfinished, testsIn } from "./conditions";
import {
  findQuestion,
  type FormPage,
  type FormQuestion,
  PAGE_END,
  type QuestionnaireDefinition,
  questionsBefore,
  questionsOf,
} from "./definition";
import { nobodyPasses, pagesInCircles, reachablePages } from "./flow";
import { hasOptions, ONLY_ONCE, QUESTION_KINDS } from "./kinds";
import { asWritten, type Translate } from "../language/translate";

export interface FormProblem {
  /** Where to go to put it right. */
  page?: string;
  question?: string;
  /** Not on a page: a part of the editor, or the settings of the company. */
  part?: "after" | "mail" | "texts" | "company";
  text: string;
  /** False: only a hint, it can go online anyway. */
  isBlocking: boolean;
}

export interface PublishContext {
  /** Data protection page of the company; "" = none yet. */
  privacyUrl: string;
  /** Switched on in this company? */
  hasMontage: boolean;
  hasPv: boolean;
  /** Own PV-Konfiguratoren there are, by id. */
  configurators: Readonly<Record<string, string>>;
}

export const isHttpsAddress = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
};

export const pageName = (page: FormPage, index: number): string =>
  page.title.trim() ? `„${page.title.trim()}“` : `Seite ${index + 1}`;

export const questionName = (
  question: FormQuestion,
  t: Translate = asWritten
): string => question.title.trim() || t(QUESTION_KINDS[question.kind].label);

export function publishProblems(
  definition: QuestionnaireDefinition,
  context: PublishContext
): FormProblem[] {
  const { pages } = definition;
  const problems: FormProblem[] = [];
  const add = (
    text: string,
    place: Omit<FormProblem, "text" | "isBlocking"> = {},
    isBlocking = true
  ) => problems.push({ ...place, text, isBlocking });

  if (!definition.title.trim()) {
    add("Der Fragebogen hat noch keine Überschrift.", { part: "texts" });
  }

  // --- The way through -----------------------------------------------------
  const reachable = reachablePages(pages);
  pages.forEach((page, index) => {
    const name = pageName(page, index);
    if (!reachable.has(page.key)) {
      add(`Zu ${name} kommt niemand: Keine Seite führt dorthin.`, {
        page: page.key,
      });
    }
    if (!page.questions.length && !page.title.trim() && !page.text.trim()) {
      add(`${name} ist leer.`, { page: page.key });
    }
    for (const jump of page.jumps) {
      if (
        jump.to !== PAGE_END &&
        !pages.some((target) => target.key === jump.to)
      ) {
        add(`${name}: „Weiter zu“ führt zu einer Seite, die es nicht gibt.`, {
          page: page.key,
        });
      }
      if (isUnfinished(jump.if)) {
        add(`${name}: Bei „Weiter zu“ fehlt noch ein Wert.`, {
          page: page.key,
        });
      }
      const known = questionsBefore(definition, { page: page.key });
      if (
        testsIn(jump.if).some(
          (test) => !known.some((question) => question.key === test.question)
        )
      ) {
        add(
          `${name}: „Weiter zu“ fragt nach einer Antwort, die es dort noch nicht gibt.`,
          { page: page.key }
        );
      }
      for (const wrong of wrongValues(jump.if, known)) {
        add(`${name}: Bei „Weiter zu“ ${wrong}`, { page: page.key });
      }
    }
  });
  for (const key of pagesInCircles(pages)) {
    const index = pages.findIndex((page) => page.key === key);
    add(
      `${pageName(pages[index], index)} führt im Kreis: Man kommt wieder dorthin zurück.`,
      { page: key }
    );
  }

  // --- The questions -------------------------------------------------------
  for (const page of pages) {
    for (const question of page.questions) {
      checkQuestion(definition, page, question, context, add);
    }
  }
  const questions = questionsOf(definition);
  for (const kind of ONLY_ONCE) {
    const twice = questions.filter((question) => question.kind === kind)[1];
    if (twice) {
      add(`„${QUESTION_KINDS[kind].label}“ darf nur einmal vorkommen.`, {
        page: findQuestion(definition, twice.key)!.page.key,
        question: twice.key,
      });
    }
  }
  const fields = new Set<string>();
  for (const question of questions) {
    if (question.coreField && fields.has(question.coreField)) {
      add(
        `„${questionName(question)}“ ist demselben Feld zugeordnet wie eine andere Frage. Es zählt nur die erste.`,
        {
          page: findQuestion(definition, question.key)!.page.key,
          question: question.key,
        },
        false
      );
    }
    fields.add(question.coreField);
  }

  const montage = questions.find((question) => question.kind === "montage");
  if (
    montage &&
    !questions.some((question) => question.coreField === "address")
  ) {
    add(
      "Für den Montagetermin fehlt die Adresse der Baustelle. Fügen Sie die Frage „Adresse“ als Pflicht dazu.",
      {
        page: findQuestion(definition, montage.key)!.page.key,
        question: montage.key,
      }
    );
  }

  // --- What nobody may get around ------------------------------------------
  const pagesWith = (test: (question: FormQuestion) => boolean) =>
    new Set(
      pages
        .filter((page) =>
          page.questions.some((question) => !question.showIf && test(question))
        )
        .map((page) => page.key)
    );
  if (!questions.some((question) => question.kind === "contact")) {
    add(
      "Es fehlt die Frage „Kontakt“. Ohne sie wissen Sie nicht, von wem die Anfrage ist."
    );
  } else if (
    !nobodyPasses(
      pages,
      pagesWith((question) => question.kind === "contact")
    )
  ) {
    add(
      "Man kann an der Frage „Kontakt“ vorbeikommen. Sie muss auf jedem Weg liegen und immer zu sehen sein."
    );
  }
  const isAgreed = (question: FormQuestion) =>
    question.kind === "consent" && question.isPrivacy && question.required;
  if (!questions.some(isAgreed)) {
    add(
      "Es fehlt die Zustimmung zum Datenschutz (Frage „Zustimmung“ als Pflicht, mit Link zur Datenschutzseite)."
    );
  } else if (!nobodyPasses(pages, pagesWith(isAgreed))) {
    add(
      "Man kann an der Zustimmung zum Datenschutz vorbeikommen. Sie muss auf jedem Weg liegen und immer zu sehen sein."
    );
  }
  if (!isHttpsAddress(context.privacyUrl)) {
    add(
      "Die Adresse Ihrer Datenschutzseite fehlt. Tragen Sie sie bei den Einstellungen unter „Fragebögen“ ein.",
      { part: "company" }
    );
  }

  // --- Afterwards ----------------------------------------------------------
  if (
    definition.after.kind === "redirect" &&
    !isHttpsAddress(definition.after.url)
  ) {
    add("Für die Weiterleitung fehlt eine Adresse, die mit https:// beginnt.", {
      part: "after",
    });
  } else if (definition.after.url && !isHttpsAddress(definition.after.url)) {
    add("Die Adresse auf der Dankeseite muss mit https:// beginnen.", {
      part: "after",
    });
  }
  const wrong = definition.recipients.find((address) => !isEmail(address));
  if (wrong) {
    add(`„${wrong}“ ist keine E-Mail-Adresse.`, { part: "mail" });
  }
  return problems;
}

function checkQuestion(
  definition: QuestionnaireDefinition,
  page: FormPage,
  question: FormQuestion,
  context: PublishContext,
  add: (
    text: string,
    place: { page: string; question: string },
    isBlocking?: boolean
  ) => void
): void {
  const place = { page: page.key, question: question.key };
  const name = `„${questionName(question)}“`;
  if (!question.title.trim() && question.kind !== "contact") {
    if (question.kind === "note" && question.help.trim()) {
      // A text without a heading is fine.
    } else if (question.kind === "note") {
      add("Ein Hinweis ist noch leer.", place);
    } else {
      add(
        `Eine Frage („${QUESTION_KINDS[question.kind].label}“) hat noch keinen Text.`,
        place
      );
    }
  }
  if (hasOptions(question.kind)) {
    if (!question.options.length) {
      add(`${name} hat noch keine Antworten zur Auswahl.`, place);
    } else if (question.options.some((option) => !option.label.trim())) {
      add(`Bei ${name} ist eine Antwort noch leer.`, place);
    }
    const labels = question.options.map((option) =>
      option.label.trim().toLowerCase()
    );
    if (new Set(labels).size !== labels.length) {
      add(`Bei ${name} gibt es eine Antwort zweimal.`, place);
    }
  }
  if (question.kind === "number") {
    const { min, max } = question;
    if (min !== null && max !== null && min >= max) {
      add(`Bei ${name} ist „mindestens“ nicht kleiner als „höchstens“.`, place);
    } else if (question.hasSlider && (min === null || max === null)) {
      add(
        `Der Schieber bei ${name} braucht einen kleinsten und einen größten Wert.`,
        place
      );
    }
  }
  if (question.kind === "montage" && !context.hasMontage) {
    add(
      "Montagetermine kann der Kunde nur wählen, wenn der Montagekalender und die Buchung durch Kunden eingeschaltet sind.",
      place
    );
  }
  if (question.kind === "pv") {
    if (!context.hasPv) {
      add(
        "Der PV-Konfigurator braucht die Funktion „Eigene PV-Konfiguratoren“.",
        place
      );
    } else if (
      question.configurator &&
      !(question.configurator in context.configurators)
    ) {
      add(
        "Diesen PV-Konfigurator gibt es nicht mehr. Bitte einen anderen wählen.",
        place
      );
    }
  }
  if (isUnfinished(question.showIf)) {
    add(`${name}: Bei „Nur zeigen, wenn“ fehlt noch ein Wert.`, place);
  }
  const known = questionsBefore(definition, {
    page: page.key,
    question: question.key,
  });
  const tests = testsIn(question.showIf);
  if (
    tests.some((test) => !known.some((entry) => entry.key === test.question))
  ) {
    add(
      `${name} wird nach einer Antwort gezeigt, die erst später kommt. Schieben Sie die Frage nach hinten.`,
      place
    );
  }
  for (const wrong of wrongValues(question.showIf, known)) {
    add(`${name}: Bei „Nur zeigen, wenn“ ${wrong}`, place);
  }
}

/** Tests that can never be true: an answer that is gone, no number. */
function wrongValues(
  condition: FormCondition | null,
  known: readonly FormQuestion[]
): string[] {
  return testsIn(condition).flatMap(({ question, op, value }) => {
    const asked = known.find((entry) => entry.key === question);
    if (!asked || asksNothing(op) || value === null || value === "") return [];
    if (
      hasOptions(asked.kind) &&
      !asked.options.some((option) => option.key === value)
    ) {
      return [
        `steht eine Antwort, die es bei „${questionName(asked)}“ nicht mehr gibt.`,
      ];
    }
    return asked.kind === "number" && readNumber(value) === null
      ? [`muss bei „${questionName(asked)}“ eine Zahl stehen.`]
      : [];
  });
}

export const mayPublish = (problems: readonly FormProblem[]): boolean =>
  !problems.some((problem) => problem.isBlocking);
