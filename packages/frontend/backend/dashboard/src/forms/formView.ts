/** What the dashboard knows about a questionnaire, and its address. Pure. */
import { suggestSlug } from "../companies/addressRules";
import { readText } from "../platform/inputs";
import type { FormQuestion, QuestionnaireDefinition } from "./definition";

export interface FormView {
  id: string;
  name: string;
  slug: string;
  isRetired: boolean;
  /** Null: never online. */
  publishedVersion: number | null;
  publishedAt: string | null;
  /** The draft differs from what is online. */
  hasChanges: boolean;
  updatedAt: string;
  websites: string[];
}

export interface FormDetails extends FormView {
  draft: QuestionnaireDefinition;
  draftVersion: number;
}

/** The questions of a questionnaire, for conditions outside of it. */
export interface FormQuestions {
  id: string;
  name: string;
  questions: FormQuestion[];
}

/** What is shown of the company in its questionnaires. */
export interface FormCompany {
  name: string;
  /** Path of the picture; "" without. */
  logo: string;
  color: string;
  /** "" as long as none is entered. */
  privacyUrl: string;
  /** Say that files stay as long as the Anfrage (keepQuestionnaireFiles). */
  saysFilesStay: boolean;
}

/** What holds for all questionnaires of the company. */
export interface FormsContext {
  websites: string[];
  privacyUrl: string;
  /** Name of the company in the address. */
  company: string;
  origins: { link: string; embed: string };
  hasMontage: boolean;
  hasPv: boolean;
  /** Own PV-Konfiguratoren: names by id. */
  configurators: Record<string, string>;
  hasEmbed: boolean;
}

export type FormState = "draft" | "online" | "changed" | "retired";

export const formState = (form: FormView): FormState =>
  form.isRetired
    ? "retired"
    : form.publishedVersion === null
      ? "draft"
      : form.hasChanges
        ? "changed"
        : "online";

export const FORM_STATES: Record<FormState, string> = {
  draft: "Entwurf",
  online: "Online",
  changed: "Online, mit neuen Änderungen",
  retired: "Stillgelegt",
};

/** The address of the slim version is `…/einbetten`. */
const BLOCKED = new Set(["einbetten", "api"]);
const MAX_SLUG = 50;

export function parseFormSlug(
  value: unknown
): { value: string } | { error: string } {
  const slug = readText(value).toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > MAX_SLUG) {
    return {
      error:
        "Bitte nur Kleinbuchstaben ohne Umlaute, Ziffern und einzelne Bindestriche dazwischen.",
    };
  }
  return BLOCKED.has(slug)
    ? { error: "Diese Adresse ist nicht möglich. Bitte eine andere." }
    : { value: slug };
}

/** „PV-Montage“ → "pv-montage", or "pv-montage-2" if there is one already. */
export function freeSlug(name: string, taken: ReadonlySet<string>): string {
  const start = suggestSlug(name) || "fragebogen";
  for (let count = 1; ; count += 1) {
    const slug = count === 1 ? start : `${start}-${count}`;
    if (!taken.has(slug) && !BLOCKED.has(slug)) return slug;
  }
}

export const MAX_NAME = 80;

export function parseFormName(
  value: unknown
): { value: string } | { error: string } {
  const name = readText(value).replace(/\s+/g, " ");
  if (!name) return { error: "Bitte einen Namen eintragen." };
  return name.length > MAX_NAME
    ? { error: `Bitte höchstens ${MAX_NAME} Zeichen.` }
    : { value: name };
}
