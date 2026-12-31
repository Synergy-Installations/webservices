/**
 * The answers of an own questionnaire as an Anfrage stores them: pages and
 * forms like those of the website, so that „Alle Angaben“, the filters, the
 * calendar, offers and Vorlagen read them the same way. Pure.
 *
 * Each form also keeps the key of its question and the answer as it was
 * given (`questionKey`, `selected.answer`): conditions ask for these, and
 * editing the answers starts from them.
 */
import { formatDay, isObject } from "../platform/inputs";
import {
  PLAN_FORMS,
  planAnswers,
  PV_PLAN_FORM,
} from "../pvConfigurator/answers";
import type { PvPlan } from "../pvConfigurator/plan";
import {
  type AddressAnswer,
  addressLine,
  type CheckedAnswers,
  type ContactAnswer,
  type FormAnswer,
  type MontageAnswer,
  plainAnswer,
} from "./answers";
import type { PlainAnswers } from "./conditions";
import {
  CORE_FIELDS,
  type CoreField,
  coreField,
  knownTitle,
  meaningsOf,
} from "./coreFields";
import type {
  FormOption,
  FormQuestion,
  QuestionnaireDefinition,
} from "./definition";
import type { FormFile } from "./files";
import { isQuestionKind, type QuestionKind } from "./kinds";
import { type FormWords, formWords } from "./texts";

/** One entry of `form` in the answers of an Anfrage. */
export interface StoredForm {
  uid: string;
  type: string;
  order: number;
  title: string;
  required: boolean;
  defaultVisible: true;
  options?: Record<string, { uid: string; title: string; order: number }>;
  questionKey?: string;
  questionKind?: QuestionKind;
  selected: Record<string, unknown>;
}
export interface StoredPage {
  uid: string;
  title: string;
  description: string;
  form: Record<string, StoredForm>;
}
export type StoredAnswers = Record<string, StoredPage>;

type FormPart = Pick<StoredForm, "uid" | "type"> &
  Partial<Pick<StoredForm, "options" | "title">> & {
    /** Added to the key of the question, if it has more than one form. */
    suffix?: string;
    selected?: Record<string, unknown>;
  };

const numberWords = (value: number): string =>
  value.toLocaleString("de-AT", { maximumFractionDigits: 6 });

/** Uid of an option: what it stands for, else its own key. */
const optionUid = (option: FormOption) => option.means || option.key;

function choiceForm(question: FormQuestion, answer?: FormAnswer): FormPart {
  const keys = Array.isArray(answer) ? (answer as string[]) : [answer];
  const chosen = question.options.filter((option) => keys.includes(option.key));
  return {
    uid: uidOf(question),
    type:
      question.kind === "cards"
        ? "card-popup"
        : question.several
          ? "checkbox"
          : "radio",
    options: Object.fromEntries(
      question.options.map((option, order) => [
        option.key,
        { uid: optionUid(option), title: option.label, order: order + 1 },
      ])
    ),
    selected: {
      selectedOptions: chosen.map((option) => option.label),
      selectedOptionsUid: chosen.map((option) => option.key),
      // The names the Vorlagen know, whatever the company calls them.
      knownOptions: chosen
        .map((option) => knownTitle(question.coreField, option.means))
        .filter(Boolean),
    },
  };
}

const uidOf = ({ coreField: field, key }: FormQuestion): string =>
  field ? coreField(field).uid : key;

/** What is stored for one question; none for a text without an answer. */
function formsFor(
  question: FormQuestion,
  answer: FormAnswer | undefined,
  words: FormWords
): FormPart[] {
  const uid = uidOf(question);
  const isAnswered = answer !== undefined;
  switch (question.kind) {
    case "note":
      return [];
    case "choice":
    case "multiple":
    case "cards":
      return [choiceForm(question, answer)];
    case "yesNo":
      return [
        {
          uid,
          type: "radio",
          selected: isAnswered
            ? { selectedOptions: [words(answer ? "yes" : "no")] }
            : {},
        },
      ];
    case "consent":
      return [
        {
          uid,
          type: "checkbox",
          selected: answer ? { selectedOptions: ["Zugestimmt"] } : {},
        },
      ];
    case "text":
      return [
        {
          uid,
          type: question.isLong ? "textarea" : "text",
          selected: isAnswered ? { inputValue: answer } : {},
        },
      ];
    case "number":
      return [
        {
          uid,
          type: "number",
          selected: isAnswered
            ? {
                inputValue: [numberWords(answer as number), question.unit]
                  .join(" ")
                  .trim(),
                selectedValue: answer,
              }
            : {},
        },
      ];
    case "date":
      return [
        {
          uid,
          type: "text",
          selected: isAnswered
            ? { inputValue: formatDay(answer as string) }
            : {},
        },
      ];
    case "address":
      return [
        {
          uid,
          type: "textarea",
          selected: isAnswered
            ? { inputValue: addressLine(answer as AddressAnswer) }
            : {},
        },
      ];
    case "contact": {
      const contact = answer as ContactAnswer | undefined;
      const field = (
        suffix: "name" | "email" | "phone",
        fieldUid: string,
        type: string,
        title: string
      ): FormPart => ({
        suffix,
        uid: fieldUid,
        type,
        title,
        selected: contact ? { inputValue: contact[suffix] } : {},
      });
      return [
        field("name", CORE_FIELDS.name.uid, "text", words("name")),
        field("email", "submit-form-email", "email", words("emailLabel")),
        ...(question.phone === "off"
          ? []
          : [
              field("phone", CORE_FIELDS.phone.uid, "tel", words("phoneLabel")),
            ]),
      ];
    }
    case "files":
      return [
        {
          uid,
          type: "file-upload",
          selected: isAnswered
            ? {
                selectedFiles: (answer as FormFile[]).map((file) => ({
                  uid: file.path,
                  name: file.name,
                  size: file.size,
                  type: file.type,
                })),
              }
            : {},
        },
      ];
    case "montage": {
      const montage = answer as MontageAnswer | undefined;
      return [
        {
          uid: "montage-termin-picker",
          type: "montage-datepicker",
          selected: montage
            ? {
                montageStartDate: montage.day,
                montageEndDate: montage.endDay,
                montageTeamId: montage.teamId || null,
              }
            : {},
        },
      ];
    }
    case "pv":
      return [
        {
          uid: PV_PLAN_FORM,
          type: "pv-configurator",
          selected: isAnswered ? { pvPlan: answer } : {},
        },
      ];
  }
}

const FROM_PLAN: readonly [CoreField, string][] = [
  ["kwp", PLAN_FORMS.power],
  ["moduleCount", PLAN_FORMS.moduleCount],
  ["modulePower", PLAN_FORMS.modulePower],
  ["tilt", PLAN_FORMS.tilt],
  ["roof", PLAN_FORMS.roof],
];

/**
 * What the PV plan says about the size and the roof, for whoever does not
 * read the plan itself (calendar, filters). Not where a question asks for it.
 */
function formsFromPlan(
  plan: PvPlan,
  asked: ReadonlySet<string>
): Record<string, Omit<StoredForm, "order">> {
  const answers = planAnswers(plan);
  const forms: Record<string, Omit<StoredForm, "order">> = {};
  for (const [field, uid] of FROM_PLAN) {
    const answer = answers.find((entry) => entry.uid === uid);
    if (!answer || asked.has(field)) continue;
    const base = {
      uid,
      title: coreField(field).label,
      required: false,
      defaultVisible: true as const,
    };
    if ("value" in answer) {
      const unit = coreField(field).unit ?? "";
      forms[`plan-${field.toLowerCase()}`] = {
        ...base,
        type: "number",
        selected: {
          inputValue: `${numberWords(answer.value)} ${unit}`.trim(),
          selectedValue: answer.value,
        },
      };
      continue;
    }
    const chosen = meaningsOf(field).filter(({ key }) => key in answer.cards);
    forms[`plan-${field.toLowerCase()}`] = {
      ...base,
      type: "card-popup",
      options: Object.fromEntries(
        chosen.map(({ key, label }, index) => [
          key,
          { uid: key, title: label, order: index + 1 },
        ])
      ),
      selected: {
        selectedOptions: chosen.map(({ label }) => label),
        selectedOptionsUid: chosen.map(({ key }) => key),
      },
    };
  }
  return forms;
}

/** Everything that was shown, also what was left empty. */
export function buildSubmitData(
  definition: Pick<QuestionnaireDefinition, "language" | "buttons" | "title">,
  { shown, answers }: CheckedAnswers
): StoredAnswers {
  // The office reads it: options stay as the customer saw them.
  const words = formWords(definition.language, definition.buttons);
  const asked = new Set<string>(
    shown.flatMap(({ questions }) =>
      questions.map((question) => question.coreField)
    )
  );
  const data: StoredAnswers = {};
  for (const { page, questions } of shown) {
    const form: Record<string, StoredForm> = {};
    const add = (key: string, entry: Omit<StoredForm, "order">) => {
      form[key] = { ...entry, order: Object.keys(form).length + 1 };
    };
    for (const question of questions) {
      const answer = answers[question.key];
      formsFor(question, answer, words).forEach((part, index) => {
        const { suffix, selected, title, ...rest } = part;
        const name = title ?? question.title;
        add(suffix ? `${question.key}-${suffix}` : question.key, {
          ...rest,
          title: name,
          required: question.required,
          defaultVisible: true,
          // Only once per question, whatever is made of it.
          ...(index === 0
            ? { questionKey: question.key, questionKind: question.kind }
            : {}),
          selected: {
            questionTitle: name,
            ...selected,
            ...(index === 0 && answer !== undefined ? { answer } : {}),
          },
        });
      });
      if (question.kind === "pv" && answer) {
        const derived = formsFromPlan(answer as PvPlan, asked);
        Object.entries(derived).forEach(([key, entry]) => add(key, entry));
      }
    }
    if (Object.keys(form).length) {
      data[page.key] = {
        uid: page.key,
        title: page.title.trim() || definition.title,
        description: page.text,
        form,
      };
    }
  }
  return data;
}

/**
 * The answers after somebody changed them. What is stored besides the
 * questions of this questionnaire stays.
 */
export function editedData(
  definition: QuestionnaireDefinition,
  stored: unknown,
  checked: CheckedAnswers
): Record<string, unknown> {
  const own = new Set(definition.pages.map(({ key }) => key));
  return {
    ...Object.fromEntries(
      Object.entries(isObject(stored) ? stored : {}).filter(
        ([key]) => !own.has(key)
      )
    ),
    ...buildSubmitData(definition, checked),
  };
}

const valuesOf = (value: unknown): unknown[] =>
  value instanceof Map
    ? Array.from(value.values())
    : isObject(value)
      ? Object.values(value)
      : [];

/** Every question of an own questionnaire in the answers of an Anfrage. */
const storedQuestions = (
  data: unknown
): { key: string; kind: QuestionKind; answer: unknown }[] =>
  valuesOf(data).flatMap((page) =>
    valuesOf(isObject(page) ? page.form : null).flatMap((form) =>
      isObject(form) &&
      typeof form.questionKey === "string" &&
      isQuestionKind(form.questionKind)
        ? [
            {
              key: form.questionKey,
              kind: form.questionKind,
              answer: isObject(form.selected) ? form.selected.answer : null,
            },
          ]
        : []
    )
  );

/** The answers as they were given, to change them. */
export const answersOfData = (data: unknown): Record<string, unknown> =>
  Object.fromEntries(
    storedQuestions(data)
      .filter(({ answer }) => answer !== undefined && answer !== null)
      .map(({ key, answer }) => [key, answer])
  );

/** The answers for conditions, by the key of the question. */
export const plainAnswersOfData = (data: unknown): PlainAnswers =>
  Object.fromEntries(
    storedQuestions(data).map(({ key, kind, answer }) => [
      key,
      plainAnswer({ kind }, answer),
    ])
  );

const textOf = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? `${value}` : "";

/** Question and answer as text, for the mail to the office. */
export function answerRows(data: StoredAnswers): [string, string][] {
  return Object.values(data).flatMap((page) =>
    Object.values(page.form).flatMap((form): [string, string][] => {
      const { selected } = form;
      const lists = [selected.selectedOptions, selected.selectedFiles].flatMap(
        (list) => (Array.isArray(list) ? list : [])
      );
      const value =
        lists
          .map((entry) =>
            isObject(entry) ? textOf(entry.name) : textOf(entry)
          )
          .filter(Boolean)
          .join(", ") || textOf(selected.inputValue);
      return value ? [[form.title, value]] : [];
    })
  );
}
