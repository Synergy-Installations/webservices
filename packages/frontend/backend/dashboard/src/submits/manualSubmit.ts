/**
 * Anfragen entered by hand in the dashboard (WhatsApp, e-mail, phone, in
 * person) — pure helpers, no database.
 *
 * Instead of rebuilding the funnel, such an Anfrage keeps what the office
 * typed in one small, named field: `submit.manual` (ManualSubmitEntry). The
 * e-mail address, if any, is `submit.emailAddress`, like in the funnel: with
 * it the customer sees the Anfrage after logging in. The display helpers,
 * search, the "Leistung" filter and the Montagekalender read `manual` where
 * the funnel answers are missing (manualContactValue, manualServices).
 */
import { MAX_EMAIL_LENGTH, normalizeEmailAddress } from "../auth/emailAddress";
import { isServiceKey } from "../services/definition";

/** How the Anfrage reached the office; the most common first. */
export const MANUAL_SUBMIT_SOURCES = [
  "whatsapp",
  "email",
  "phone",
  "in_person",
  "other",
] as const;
export type ManualSubmitSource = (typeof MANUAL_SUBMIT_SOURCES)[number];

export const MANUAL_SOURCE_LABELS: Record<ManualSubmitSource, string> = {
  whatsapp: "WhatsApp",
  email: "E-Mail",
  phone: "Telefon",
  in_person: "Persönlich",
  other: "Sonstiges",
};

/**
 * Services to choose from: the components of the funnel ("Welche
 * Komponenten benötigen Sie?"), with the same titles, so the "Leistung"
 * filter and the templates treat them alike. A test keeps them in step with
 * the funnel.
 */
export const MANUAL_SERVICE_OPTIONS = [
  "Paneele",
  "Wechselrichter",
  "Speicher",
  "Notstrom",
  "Energiemanager",
  "Wallbox",
  "Überspannungsschutz",
  "Unterkonstruktion",
  "Kabelweg und Potenzialausgleich",
] as const;

/** Title of that funnel question: the group in the "Leistung" filter. */
export const MANUAL_SERVICE_GROUP = "Komponenten";

export const MANUAL_SUBMIT_LIMITS = {
  title: 300,
  name: 100,
  email: MAX_EMAIL_LENGTH,
  phone: 40,
  address: 300,
  note: 2_000,
} as const;

/** 403 text for whoever may not enter Anfragen. */
export const NO_CREATE_RIGHT =
  "Anfragen anlegen dürfen nur Admins und wer Projekte anlegen darf.";

/** What the office typed, as stored in `submit.manual`. */
export interface ManualSubmitEntry {
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  services: string[];
  note: string;
  source: ManualSubmitSource;
  /** Who entered it; the name as it was then, for the project page. */
  createdBy: { userId: string; dbUserId: string; name: string };
}

/** A checked form for a new Anfrage (see parseManualSubmitInput). */
export interface ManualSubmitInput {
  title: string;
  firstName: string;
  lastName: string;
  /** Trimmed and lower-case; "" without one. */
  email: string;
  phone: string;
  address: string;
  services: string[];
  note: string;
  source: ManualSubmitSource;
  /** Send the customer an invitation (needs an e-mail address). */
  inviteCustomer: boolean;
  /**
   * „Leistungen“ the office chose (services/definition.ts); missing: none
   * were asked for. Those the company does not offer are left out later.
   */
  serviceKeys?: string[];
  /**
   * The empty questionnaire of the funnel, as the dashboard builds it, so
   * the office can fill it in later („Alle Angaben“); {} without one.
   */
  data: Record<string, unknown>;
}

/** What became of „Kunden einladen“ (see POST …/submits/manual). */
export interface ManualInvitationResult {
  status: "invited" | "added" | "limited" | "failed";
  mailSent: boolean;
  /** For the office, in German. */
  message: string;
}

/** Answer of POST …/submits/manual. */
export interface ManualSubmitCreated {
  _id: string;
  /** Null without „Kunden einladen“. */
  invitation: ManualInvitationResult | null;
}

/**
 * Rights of whoever enters the Anfrage: they take part in it, may write
 * and may hand out rights (invite the customer, add colleagues). Without
 * the membership, "Projekte anlegen" alone could not even open it.
 */
export const MANUAL_CREATOR_RIGHTS = ["read", "write", "assignRights"] as const;

export type ManualSubmitField =
  | "name"
  | "email"
  | "phone"
  | "address"
  | "services"
  | "note"
  | "source"
  | "title";

export type ManualSubmitErrors = Partial<Record<ManualSubmitField, string>>;

/** Order of the fields in the form, for the first error to show. */
const FIELD_ORDER: readonly ManualSubmitField[] = [
  "title",
  "name",
  "email",
  "phone",
  "address",
  "services",
  "note",
  "source",
];

/** The first error in the order of the form, else "". */
export function firstManualSubmitError(errors: ManualSubmitErrors): string {
  for (const field of FIELD_ORDER) {
    if (errors[field]) return errors[field] as string;
  }
  return "";
}

/** One line of text: trimmed, single spaces. */
export const line = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

/** Several lines (address, note): trimmed, at most one blank line. */
export const lines = (value: unknown): string =>
  typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((part) => part.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "";

const PHONE_PATTERN = /^[0-9+()/.\s-]+$/;

/** Only digits and the usual signs, at least 4 digits. */
export const isPhoneNumber = (phone: string): boolean =>
  phone.length <= MANUAL_SUBMIT_LIMITS.phone &&
  PHONE_PATTERN.test(phone) &&
  phone.replace(/\D/g, "").length >= 4;

/**
 * Checks the form for a new Anfrage. Needs a name or a project name and
 * the source; e-mail and phone are optional but must look right. Services
 * only from MANUAL_SERVICE_OPTIONS (each once, in that order). Errors are
 * German, per field, for the form.
 */
export function parseManualSubmitInput(
  body: unknown
): { value: ManualSubmitInput } | { errors: ManualSubmitErrors } {
  const input = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;
  const errors: ManualSubmitErrors = {};

  const title = line(input.title);
  const firstName = line(input.firstName);
  const lastName = line(input.lastName);
  const rawEmail = line(input.email);
  const phone = line(input.phone);
  const address = lines(input.address);
  const note = lines(input.note);

  if (title.length > MANUAL_SUBMIT_LIMITS.title) {
    errors.title = `Höchstens ${MANUAL_SUBMIT_LIMITS.title} Zeichen.`;
  }
  if (!firstName && !lastName && !title) {
    errors.name = "Bitte einen Namen oder einen Projektnamen eingeben.";
  } else if (
    firstName.length > MANUAL_SUBMIT_LIMITS.name ||
    lastName.length > MANUAL_SUBMIT_LIMITS.name
  ) {
    errors.name = `Höchstens ${MANUAL_SUBMIT_LIMITS.name} Zeichen je Name.`;
  }

  const email = rawEmail ? normalizeEmailAddress(rawEmail) : "";
  if (email === null) {
    errors.email = "Bitte eine gültige E-Mail-Adresse eingeben.";
  }

  if (phone && !isPhoneNumber(phone)) {
    errors.phone = "Bitte eine gültige Telefonnummer eingeben.";
  }
  if (address.length > MANUAL_SUBMIT_LIMITS.address) {
    errors.address = `Höchstens ${MANUAL_SUBMIT_LIMITS.address} Zeichen.`;
  }
  if (note.length > MANUAL_SUBMIT_LIMITS.note) {
    errors.note = `Höchstens ${MANUAL_SUBMIT_LIMITS.note} Zeichen.`;
  }

  const known: readonly string[] = MANUAL_SERVICE_OPTIONS;
  const picked: unknown[] = Array.isArray(input.services) ? input.services : [];
  const servicesOk =
    input.services === undefined ||
    (Array.isArray(input.services) &&
      picked.every(
        (service) => typeof service === "string" && known.includes(service)
      ));
  if (!servicesOk) {
    errors.services = "Bitte nur Leistungen aus der Liste wählen.";
  }
  const services = known.filter((option) => picked.includes(option));

  const source = MANUAL_SUBMIT_SOURCES.find(
    (candidate) => candidate === input.source
  );
  if (!source) errors.source = "Bitte wählen, wie die Anfrage kam.";

  const inviteCustomer = input.inviteCustomer === true;
  if (inviteCustomer && !email && !errors.email) {
    errors.email = "Zum Einladen bitte eine E-Mail-Adresse eingeben.";
  }

  const data =
    input.data && typeof input.data === "object" && !Array.isArray(input.data)
      ? (input.data as Record<string, unknown>)
      : {};

  if (Object.keys(errors).length || !source) {
    return { errors };
  }
  return {
    value: {
      title,
      firstName,
      lastName,
      email: email ?? "",
      phone,
      address,
      services,
      note,
      source,
      inviteCustomer,
      ...(Array.isArray(input.serviceKeys)
        ? { serviceKeys: input.serviceKeys.filter(isServiceKey).slice(0, 30) }
        : {}),
      data,
    },
  };
}

/** `submit.manual` for a checked form. */
export function buildManualEntry(
  input: ManualSubmitInput,
  createdBy: ManualSubmitEntry["createdBy"]
): ManualSubmitEntry {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone,
    address: input.address,
    services: [...input.services],
    note: input.note,
    source: input.source,
    createdBy: { ...createdBy },
  };
}

/** `submit.manual` if it looks like one, else null (funnel Anfragen). */
export function manualEntryOf(submit: unknown): ManualSubmitEntry | null {
  const manual = (submit as { manual?: unknown } | null)?.manual;
  return manual && typeof manual === "object"
    ? (manual as ManualSubmitEntry)
    : null;
}

/** The customer's full name in an Anfrage entered by hand, else "". */
export function manualCustomerName(submit: unknown): string {
  const manual = manualEntryOf(submit);
  if (!manual) return "";
  return [manual.firstName, manual.lastName]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(" ");
}

/**
 * The value of a contact field (by the uid of the funnel form) in an
 * Anfrage entered by hand, else "". For funnel Anfragen the answers count.
 */
export function manualContactValue(submit: unknown, formUid: string): string {
  const manual = manualEntryOf(submit);
  if (!manual) return "";
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  switch (formUid) {
    case "submit-form-name":
      return manualCustomerName(submit);
    case "submit-form-email":
      return text((submit as { emailAddress?: unknown }).emailAddress);
    case "submit-form-telephone":
      return text(manual.phone);
    case "submit-form-textarea-address":
      return text(manual.address);
    default:
      return "";
  }
}

/** The services chosen in an Anfrage entered by hand, else []. */
export function manualServices(submit: unknown): string[] {
  const services = manualEntryOf(submit)?.services;
  return Array.isArray(services)
    ? services.filter(
        (service): service is string =>
          typeof service === "string" && !!service.trim()
      )
    : [];
}
