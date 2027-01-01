/**
 * The answers of the questionnaire as a list to read — pure, so it can be
 * tested without React. Empty answers are left out. Kinds of questions this
 * file does not know are shown as far as they can be read and never break
 * the page.
 */
import {
  formHasUserValue,
  isVisibleEntity,
} from "../../../shared/funnel/utils/funnelHelpers";
import {
  configuratorFormUids,
  submitSourceLabel,
  submitSourceOf,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import {
  answerFilePath,
  submitFileUrl,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { manualDetailRows } from "../manualSubmitDisplay";
import { getSubmitCreatedAt, getSubmitServices } from "../submitFilters";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

export interface AnswerFile {
  name: string;
  /** null: it did not arrive, or we do not know the place. */
  filePath: string | null;
}

export interface AnswerRow {
  key: string;
  /** "" when the title of the section already says it. */
  label: string;
  value: string;
}

export interface AnswerSection {
  key: string;
  title: string;
  rows: AnswerRow[];
}

/** Every form of every question. */
const allForms = (data: unknown): any[] =>
  Object.values((data ?? {}) as Record<string, any>).flatMap((question) =>
    question?.form && typeof question.form === "object"
      ? Object.values(question.form as Record<string, any>)
      : []
  );

const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";

const isTrue = (value: unknown): boolean => value === true || value === "true";

/** "2026-12-03" → "03.12.2026"; anything else stays as it is. */
export const dayLabel = (day: string): string =>
  day.replace(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/, "$3.$2.$1");

/** "03.12.2026 – 05.12.2026", one day only once. */
export const periodLabel = (from: string, to: string): string => {
  const [start, end] = [dayLabel(from), dayLabel(to)];
  return !end || end === start ? start : `${start} – ${end}`;
};

/** "10" with the unit of the question: "10 kWp". */
const withUnit = (value: string, unit: any): string => {
  const name = text(unit?.value ?? unit);
  if (!value || !name) return value;
  const gap =
    unit?.spaceBetween === undefined || isTrue(unit.spaceBetween) ? " " : "";
  return unit?.position === "before"
    ? `${name}${gap}${value}`
    : `${value}${gap}${name}`;
};

const PLACEHOLDER_OPTION = /^(bitte auswählen|please select)$/i;

const optionsText = (options: unknown): string =>
  Array.isArray(options)
    ? options
        .map(text)
        .filter((option) => option && !PLACEHOLDER_OPTION.test(option))
        .join(", ")
    : "";

/** The list comes from the browser of the customer: only our own folders. */
const filesOf = (files: unknown): AnswerFile[] =>
  (Array.isArray(files) ? files : [])
    .filter((file) => text(file?.name))
    .map((file) => ({
      name: text(file.name),
      filePath: answerFilePath(file),
    }));

/** Parts of `selected` that are no answer of their own. */
const NO_ANSWER_KEYS = ["questionTitle", "selectedOptionsUid"];

const hasContent = (value: unknown): boolean => {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
};

/** A kind of question this file does not know. */
const unknownValue = (selected: any): string => {
  const readable =
    optionsText(selected?.selectedOptions) ||
    text(selected?.inputValue) ||
    text(selected?.selectedValue);
  if (readable) return readable;
  const isAnswered = Object.entries(selected ?? {}).some(
    ([key, value]) => !NO_ANSWER_KEYS.includes(key) && hasContent(value)
  );
  return isAnswered ? "Ausgefüllt" : "";
};

/** The answer of one question, "" without one. */
const answerText = (form: any): string => {
  const selected = form.selected;
  switch (form.type) {
    case "submit-button":
    case "file-upload":
    case "llm-file-extraction":
      return "";
    case "checkbox":
    case "radio":
    case "select":
    case "card-popup":
      return optionsText(selected?.selectedOptions);
    case "text":
    case "number":
    case "email":
    case "tel":
    case "textarea":
      return text(selected?.inputValue);
    case "calculation": {
      const value = text(selected?.inputValue);
      return value === "0" ? "" : withUnit(value, form.options?.maths?.unit);
    }
    case "range":
      // The slider always has a value; left where it was it is no answer.
      return formHasUserValue(form)
        ? withUnit(text(selected?.selectedValue), form.options?.unit)
        : "";
    case "montage-datepicker":
      return periodLabel(
        text(selected?.montageStartDate),
        text(selected?.montageEndDate)
      );
    case "calendly":
      return text(selected?.scheduledEvent?.event?.uri) ? "Termin gebucht" : "";
    default:
      return unknownValue(selected);
  }
};

const labelOf = (form: any): string =>
  (
    text(form.selected?.questionTitle) ||
    text(form.title) ||
    text(form.options?.label)
  ).replace(/^oder /i, "");

const byOrder = (a: [string, any], b: [string, any]): number =>
  (Number(a[1]?.order) || 0) - (Number(b[1]?.order) || 0);

/**
 * Titles that ask for something ("Geben Sie Ihre Kontaktdaten ein") do not
 * fit above the answers.
 */
const sectionTitle = (question: any, t: Translate): string =>
  Object.values(question.form as Record<string, any>).some(
    (form) => form?.uid === "submit-form-name"
  )
    ? t("Kontaktdaten")
    : text(question.title) || t("Angaben");

/**
 * The answers of the questionnaire, question by question. The result of a
 * configurator (e.g. the PV plan) is no answer to read here: it has its own
 * card (configuratorViews).
 */
export function answerSections(
  data: unknown,
  t: Translate = asWritten
): AnswerSection[] {
  const sections: AnswerSection[] = [];
  const configuratorForms = configuratorFormUids();
  for (const [key, question] of Object.entries(
    (data ?? {}) as Record<string, any>
  )) {
    const forms = question?.form;
    if (!forms || typeof forms !== "object") continue;
    const title = sectionTitle(question, t);
    const rows: AnswerRow[] = [];
    for (const [formKey, form] of Object.entries(
      forms as Record<string, any>
    ).sort(byOrder)) {
      if (!form || typeof form !== "object" || !isVisibleEntity(form)) continue;
      if (configuratorForms.includes(form.uid)) continue;
      const value = answerText(form);
      if (!value) continue;
      const label = labelOf(form);
      rows.push({
        key: formKey,
        label: label === title ? "" : label,
        value,
      });
    }
    if (rows.length) sections.push({ key, title, rows });
  }
  return sections;
}

/** All files the customer added, from every question. */
export const answerFiles = (data: unknown): AnswerFile[] =>
  allForms(data)
    .filter(isVisibleEntity)
    .flatMap((form) => filesOf(form.selected?.selectedFiles));

export interface KeyFact {
  label: string;
  value: string;
}

/** The few answers that say what an Anfrage is about, in this order. */
const KEY_FACT_FORMS: readonly [uid: string, label: string][] = [
  ["interested-products-range-2", "Leistung"],
  ["interested-products-paneele-count", "Anzahl Paneele"],
  ["interested-products-dachtyp", "Untergrund"],
  ["montage-termin-picker", "Wunschtermin"],
];

/** "Das Wichtigste aus der Anfrage", without empty lines. */
export function keyFacts(submit: any, t: Translate = asWritten): KeyFact[] {
  const services = getSubmitServices(submit)
    .filter((service) => service.group === "Komponenten")
    .map((service) => service.label);
  const note = manualDetailRows(submit)?.find((row) => row.label === "Notiz");
  const received = getSubmitCreatedAt(submit);
  // The questionnaire is the usual way in; only other ways are worth a line.
  const isUsual = submitSourceOf(submit) === "funnel";
  return [
    { label: "Gewünscht", value: Array.from(new Set(services)).join(", ") },
    ...KEY_FACT_FORMS.map(([uid, label]) => {
      const form = allForms(submit?.data).find((entry) => entry?.uid === uid);
      return {
        label,
        value: form && isVisibleEntity(form) ? answerText(form) : "",
      };
    }),
    // What a service measures its jobs by („Innengeräte: 3 Stück“).
    ...(Array.isArray(submit?.measures) ? submit.measures : []).map(
      (line: { label: string; text: string }) => ({
        label: line.label,
        value: line.text,
      })
    ),
    { label: "Notiz", value: note?.value ?? "" },
    {
      label: "Eingegangen am",
      value: received
        ? received.toLocaleDateString("de-AT", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          })
        : "",
    },
    {
      label: "Eingegangen über",
      value: isUsual ? "" : t(submitSourceLabel(submit)),
    },
  ]
    .filter((fact) => fact.value)
    .map(({ label, value }) => ({ label: t(label), value }));
}

/** The kinds of questions the form (createQuestionElement) can show. */
const FORM_TYPES = new Set([
  "calculation",
  "calendly",
  "card-popup",
  "checkbox",
  "email",
  "file-upload",
  "llm-file-extraction",
  "montage-datepicker",
  "number",
  "radio",
  "range",
  "select",
  "submit-button",
  "tel",
  "text",
  "textarea",
]);

/** The answers with every stored file changed by `change`. */
const mapFiles = (data: unknown, change: (file: any) => any): any =>
  Object.fromEntries(
    Object.entries((data ?? {}) as Record<string, any>).map(
      ([key, question]) => {
        if (!question?.form || typeof question.form !== "object") {
          return [key, question];
        }
        const form = Object.fromEntries(
          Object.entries(question.form as Record<string, any>).map(
            ([formKey, entry]) => {
              const files = entry?.selected?.selectedFiles;
              return [
                formKey,
                Array.isArray(files) && files.length
                  ? {
                      ...entry,
                      selected: {
                        ...entry.selected,
                        selectedFiles: files.map(change),
                      },
                    }
                  : entry,
              ];
            }
          )
        );
        return [key, { ...question, form }];
      }
    )
  );

/**
 * The answers for the form: its pictures and downloads use `localUrl`, which
 * is only good on the device of the customer. Here it becomes the address
 * that checks the login.
 */
export const withFileAddresses = (data: unknown, submitId: string) =>
  mapFiles(data, (file) => {
    const filePath = answerFilePath(file);
    return {
      ...file,
      localUrl: filePath
        ? submitFileUrl({ submitId, kind: "answers", filePath })
        : undefined,
    };
  });

/** The answers as they are stored, without addresses of this page. */
export const withoutFileAddresses = (data: Record<string, any>) =>
  mapFiles(data, ({ localUrl: _localUrl, ...file }) => file);

/**
 * What „Speichern“ sends: the edited answers, plus the answers the form
 * could not show. It leaves out kinds of questions it does not know, and
 * saving would delete them.
 */
export function mergeEditedAnswers(
  stored: unknown,
  edited: Record<string, any>
): Record<string, any> {
  const merged: Record<string, any> = { ...edited };
  for (const [key, question] of Object.entries(
    (stored ?? {}) as Record<string, any>
  )) {
    const forms = question?.form;
    if (!forms || typeof forms !== "object") continue;
    const lost = Object.entries(forms as Record<string, any>).filter(
      ([formKey, form]) =>
        form && !FORM_TYPES.has(form.type) && !merged[key]?.form?.[formKey]
    );
    if (!lost.length) continue;
    merged[key] = {
      ...(merged[key] ?? question),
      form: { ...(merged[key]?.form ?? {}), ...Object.fromEntries(lost) },
    };
  }
  return merged;
}
