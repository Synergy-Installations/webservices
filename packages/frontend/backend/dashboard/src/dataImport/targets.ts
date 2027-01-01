/**
 * What an import can make out of a list, and which columns belong to it.
 * Pure, for the page and the server.
 *
 * The customer is the same for all of them: whatever a row is about, its
 * customer stands in the fields of `contact`. So one row can become a
 * contact, a project and an open invoice at once.
 */
import { CONTACT_COLUMNS, CONTACT_WORDS } from "../daily/contactImport";
import type { FeatureKey } from "../platform/features";

export const IMPORT_TARGETS = {
  contact: { name: "Kunden und Kontakte", feature: "contacts" },
  project: { name: "Projekte", feature: null },
  article: { name: "Artikel und Preise", feature: "dealers" },
  booking: { name: "Termine", feature: null },
  task: { name: "Aufgaben", feature: "allTasks" },
  invoice: { name: "Offene Rechnungen", feature: "paymentTracking" },
} as const satisfies Record<
  string,
  { name: string; feature: FeatureKey | null }
>;
export type ImportTarget = keyof typeof IMPORT_TARGETS;
export const TARGET_KEYS = Object.keys(IMPORT_TARGETS) as ImportTarget[];

export const isTarget = (value: unknown): value is ImportTarget =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(IMPORT_TARGETS, value);

/** What a cell of the column looks like; also how it is guessed without a heading. */
export type FieldKind =
  | "text"
  | "email"
  | "phone"
  | "postalCode"
  | "day"
  | "money"
  | "number"
  /** A word of the company: a step, a team, a person. */
  | "choice";

export interface ImportField {
  label: string;
  target: ImportTarget;
  kind: FieldKind;
  /** What lists call it; compared with the heading in small letters, as it
   * is and folded (platform/searchText.ts). */
  words?: RegExp;
  /** For the template to download. */
  example: string;
}

const CONTACT_KINDS: Partial<Record<keyof typeof CONTACT_COLUMNS, FieldKind>> =
  {
    email: "email",
    phone: "phone",
    mobile: "phone",
    postalCode: "postalCode",
  };
const CONTACT_EXAMPLES: Record<keyof typeof CONTACT_COLUMNS, string> = {
  name: "",
  firstName: "Anna",
  lastName: "Muster",
  companyName: "Muster GmbH",
  email: "anna.muster@example.com",
  phone: "0660 0000000",
  mobile: "",
  street: "Musterweg 1",
  postalCode: "1010",
  city: "Wien",
  tags: "Stammkunde",
  note: "Beispielzeile, bitte löschen",
};

type ContactField = `contact.${keyof typeof CONTACT_COLUMNS}`;

const CONTACT_FIELDS = Object.fromEntries(
  CONTACT_WORDS.map(([column, words]) => [
    `contact.${column}`,
    {
      label: CONTACT_COLUMNS[column],
      target: "contact",
      kind: CONTACT_KINDS[column] ?? "text",
      words,
      example: CONTACT_EXAMPLES[column],
    },
  ])
) as Record<ContactField, ImportField>;

const OWN_FIELDS = {
  "project.title": {
    label: "Name des Projekts",
    target: "project",
    kind: "text",
    words:
      /^(?!.*(leiter|nummer|\bnr|status|projektart|notiz|phase|adresse)).*(projekt|bauvorhaben|^bv\b|vorhaben|auftragsname|^auftrag$|betreff)/,
    example: "PV-Anlage Muster",
  },
  "project.address": {
    label: "Adresse der Baustelle",
    target: "project",
    kind: "text",
    words: /baustelle|montageort|einsatzort|objektadresse|lieferadresse/,
    example: "Musterweg 1, 1010 Wien",
  },
  "project.service": {
    label: "Leistung",
    target: "project",
    kind: "choice",
    words: /^leistung|gewerk|projektart|auftragsart|sparte/,
    example: "Photovoltaik",
  },
  "project.step": {
    label: "Schritt oder Status",
    target: "project",
    kind: "choice",
    words: /schritt|phase|projektstatus|^status|stand des projekts/,
    example: "Angebot",
  },
  "project.day": {
    label: "Angefragt am",
    target: "project",
    kind: "day",
    words: /anfragedatum|angefragt|eingang|erfasst am|angelegt am/,
    example: "15.01.2027",
  },
  "project.note": {
    label: "Notiz zum Projekt",
    target: "project",
    kind: "text",
    words: /projektnotiz|notiz zum projekt/,
    example: "Beispielzeile, bitte löschen",
  },
  "article.number": {
    label: "Artikelnummer",
    target: "article",
    kind: "text",
    words:
      /^(artikel|art|bestell|material|produkt)[\s.-]*(nr|nummer|no|code)|^(sku|ean)\b/,
    example: "M-1000",
  },
  "article.price": {
    label: "Einkaufspreis",
    target: "article",
    kind: "money",
    words: /(netto|einkaufs?|ek|handler)[\s-]*preis|^ek\b|preis|price/,
    example: "10,00",
  },
  "article.name": {
    label: "Bezeichnung des Artikels",
    target: "article",
    kind: "text",
    words: /bezeichnung|artikel|produkt|^material$/,
    example: "Musterklemme",
  },
  "article.unit": {
    label: "Einheit",
    target: "article",
    kind: "choice",
    words: /^(einheit|me|mengeneinheit|unit|eh)$/,
    example: "Stück",
  },
  "article.dealer": {
    label: "Händler",
    target: "article",
    kind: "choice",
    words: /handler|lieferant|hersteller/,
    example: "",
  },
  "booking.day": {
    label: "Erster Tag des Termins",
    target: "booking",
    kind: "day",
    words: /montagebeginn|montagetermin|montage am|^termin|^beginn|^von$|start/,
    example: "01.03.2027",
  },
  "booking.end": {
    label: "Letzter Tag des Termins",
    target: "booking",
    kind: "day",
    words: /montageende|^ende|^bis$/,
    example: "02.03.2027",
  },
  "booking.team": {
    label: "Montageteam",
    target: "booking",
    kind: "choice",
    words: /team|partie|monteur|montagefirma/,
    example: "Team 1",
  },
  "task.title": {
    label: "Aufgabe",
    target: "task",
    kind: "text",
    words: /aufgabe|todo|to do|zu tun|tatigkeit/,
    example: "Netzanmeldung nachreichen",
  },
  "task.due": {
    label: "Zu erledigen bis",
    target: "task",
    kind: "day",
    words: /erledigen bis|deadline|^frist/,
    example: "15.02.2027",
  },
  "task.person": {
    label: "Wer sie erledigt",
    target: "task",
    kind: "choice",
    words: /zustandig|verantwortlich|bearbeiter|erledigt durch/,
    example: "",
  },
  "task.done": {
    label: "Schon erledigt?",
    target: "task",
    kind: "choice",
    words: /^erledigt\??$|abgeschlossen|^fertig/,
    example: "nein",
  },
  "task.note": {
    label: "Notiz zur Aufgabe",
    target: "task",
    kind: "text",
    example: "",
  },
  "invoice.number": {
    label: "Rechnungsnummer",
    target: "invoice",
    kind: "text",
    words: /(rechnungs?|re|rg|beleg)[\s.-]*(nr|nummer|no)\b|^rechnung$/,
    example: "ALT-2026-017",
  },
  "invoice.day": {
    label: "Rechnungsdatum",
    target: "invoice",
    kind: "day",
    words: /rechnungsdatum|belegdatum|rechnung vom|ausgestellt/,
    example: "15.12.2026",
  },
  "invoice.due": {
    label: "Zu zahlen bis",
    target: "invoice",
    kind: "day",
    words: /fallig|zahlungsziel|zahlbar bis|zu zahlen bis/,
    example: "15.01.2027",
  },
  "invoice.open": {
    label: "Offener Betrag (mit Steuer)",
    target: "invoice",
    kind: "money",
    words: /offen|restbetrag|saldo|ausstand/,
    example: "1.200,00",
  },
  "invoice.paid": {
    label: "Schon bezahlt",
    target: "invoice",
    kind: "money",
    words: /bezahlt|anzahlung|gezahlt/,
    example: "0,00",
  },
  "invoice.gross": {
    label: "Rechnungsbetrag (mit Steuer)",
    target: "invoice",
    kind: "money",
    words: /brutto|rechnungsbetrag|gesamtbetrag|endbetrag|^betrag|^summe/,
    example: "1.200,00",
  },
  "invoice.tax": {
    label: "Umsatzsteuer in Prozent",
    target: "invoice",
    kind: "number",
    words: /ust|mwst|umsatzsteuer|mehrwertsteuer|steuersatz/,
    example: "20",
  },
} as const satisfies Record<string, ImportField>;

export type FieldKey = ContactField | keyof typeof OWN_FIELDS;

/** In the order they are looked for and shown. */
export const IMPORT_FIELDS: Readonly<Record<FieldKey, ImportField>> = {
  ...OWN_FIELDS,
  ...CONTACT_FIELDS,
};
export const FIELD_KEYS = Object.keys(IMPORT_FIELDS) as FieldKey[];

export const isField = (value: unknown): value is FieldKey =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(IMPORT_FIELDS, value);

/** Everything but an article has a customer, and can belong to a project. */
const NEEDS: Record<ImportTarget, readonly ImportTarget[]> = {
  contact: [],
  project: ["contact"],
  article: [],
  booking: ["contact", "project"],
  task: ["contact", "project"],
  invoice: ["contact", "project"],
};

/**
 * Columns to choose from for these targets. Of a project that is only looked
 * up, just its name counts.
 */
export const fieldsFor = (targets: readonly ImportTarget[]): FieldKey[] =>
  FIELD_KEYS.filter((key) => {
    const { target } = IMPORT_FIELDS[key];
    if (targets.includes(target)) return true;
    return (
      targets.some((chosen) => NEEDS[chosen].includes(target)) &&
      (target === "contact" || key === "project.title")
    );
  });

/** One of these has to be there, or the rows say nothing. */
export const MUST_HAVE: Record<ImportTarget, readonly FieldKey[][]> = {
  contact: [
    [
      "contact.name",
      "contact.lastName",
      "contact.companyName",
      "contact.email",
      "contact.phone",
    ],
  ],
  project: [
    [
      "project.title",
      "contact.name",
      "contact.lastName",
      "contact.companyName",
    ],
  ],
  article: [["article.name", "article.number"], ["article.price"]],
  booking: [
    ["booking.day"],
    [
      "project.title",
      "contact.name",
      "contact.lastName",
      "contact.companyName",
      "contact.email",
    ],
  ],
  task: [["task.title"]],
  invoice: [["invoice.number"], ["invoice.open", "invoice.gross"]],
};
