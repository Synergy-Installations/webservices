/**
 * Contacts out of a list (CSV, Excel, cells copied from Excel): which column
 * is what, and what each row would do. Pure; the server applies it.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import { splitName } from "../auth/invitations";
import {
  PRICE_SOURCES,
  type PriceSourceKey,
  type PriceTable,
} from "../material/priceSource";
import { isObject, readText } from "../platform/inputs";
import { foldText } from "../platform/searchText";
import { isPhoneNumber } from "../submits/manualSubmit";
import {
  type AddedData,
  addsNothing,
  CONTACT_LIMITS,
  type ContactData,
  contactName,
  EMPTY_CONTACT,
  hasIdentity,
  missingIn,
  personName,
  readContact,
} from "./contacts";

export const CONTACT_COLUMNS = {
  name: "Ganzer Name",
  firstName: "Vorname",
  lastName: "Nachname",
  companyName: "Firma",
  email: "E-Mail",
  phone: "Telefon",
  mobile: "Zweite Telefonnummer",
  street: "Straße oder ganze Adresse",
  postalCode: "Postleitzahl",
  city: "Ort",
  tags: "Markierungen",
  note: "Notiz",
} as const;
export type ContactColumn = keyof typeof CONTACT_COLUMNS;
export type ContactMapping = Partial<Record<ContactColumn, string>>;

/** What lists call these columns, in the order they are looked for. */
export const CONTACT_WORDS: [ContactColumn, RegExp][] = [
  ["email", /mail/],
  ["mobile", /mobil|handy|telefon ?2/],
  ["phone", /telefon|^tel\b|phone|nummer.*tel/],
  ["firstName", /vorname|first ?name/],
  ["lastName", /nachname|familienname|zuname|last ?name|surname/],
  ["companyName", /firma|unternehmen|company|organisation|betrieb/],
  ["postalCode", /^plz|postleitzahl|zip|postal/],
  ["city", /^ort\b|stadt|city|gemeinde/],
  ["street", /strasse|street|adresse|anschrift/],
  ["tags", /markierung|gruppe|kategorie|tag|label/],
  ["note", /notiz|bemerkung|kommentar|note/],
  ["name", /^name|kunde|kontakt|ansprech/],
];

/** A first guess by the names of the columns. */
export function suggestContactMapping(
  columns: readonly string[]
): ContactMapping {
  const mapping: ContactMapping = {};
  const taken = new Set<string>();
  for (const [field, word] of CONTACT_WORDS) {
    const column = columns.find(
      (name) =>
        !taken.has(name) &&
        (word.test(name.toLowerCase()) || word.test(foldText(name)))
    );
    if (!column) continue;
    mapping[field] = column;
    taken.add(column);
  }
  return mapping;
}

export interface ContactImportInput {
  table: PriceTable;
  mapping: ContactMapping;
  /** Put on every contact of the list. */
  tag: string;
}

/** The request of the page, or a sentence. */
export function parseContactImport(
  body: unknown
): { value: ContactImportInput } | { error: string } {
  const input = isObject(body) ? body : {};
  const kind = readText(input.kind) as PriceSourceKey;
  if (!Object.prototype.hasOwnProperty.call(PRICE_SOURCES, kind)) {
    return { error: "Bitte eine Datei wählen oder Zellen einfügen." };
  }
  const read = PRICE_SOURCES[kind].read(
    typeof input.content === "string" ? input.content : ""
  );
  if ("error" in read) return read;
  const sent = isObject(input.mapping) ? input.mapping : {};
  const mapping: ContactMapping = {};
  for (const field of Object.keys(CONTACT_COLUMNS) as ContactColumn[]) {
    const column = readText(sent[field]);
    if (!column) continue;
    if (!read.table.columns.includes(column)) {
      return { error: "Bitte die Spalten noch einmal wählen." };
    }
    mapping[field] = column;
  }
  const chosen = Object.values(mapping);
  if (new Set(chosen).size !== chosen.length) {
    return { error: "Eine Spalte ist zweimal gewählt." };
  }
  if (
    !mapping.name &&
    !mapping.lastName &&
    !mapping.companyName &&
    !mapping.email
  ) {
    return { error: "Bitte wählen, in welcher Spalte der Name steht." };
  }
  const tag = readText(input.tag);
  if (tag.length > CONTACT_LIMITS.tag) {
    return {
      error: `Eine Markierung hat höchstens ${CONTACT_LIMITS.tag} Zeichen.`,
    };
  }
  return { value: { table: read.table, mapping, tag } };
}

function rowContact(
  cells: readonly string[],
  { table, mapping, tag }: ContactImportInput
): { contact: ContactData; problem: string | null } {
  const { contact, wrong } = contactFromCells(
    (field) =>
      mapping[field]
        ? (cells[table.columns.indexOf(mapping[field]!)] ?? "").trim()
        : "",
    tag
  );
  return {
    contact,
    problem: wrong ? `„${wrong.text}“ passt nicht und bleibt weg.` : null,
  };
}

/** A contact out of the cells of a row, and the first that does not fit. */
export function contactFromCells(
  cell: (field: ContactColumn) => string,
  tag: string
): {
  contact: ContactData;
  wrong: { field: "email" | "phone"; text: string } | null;
} {
  const whole = splitName(cell("name"));
  const firstName = cell("firstName") || (whole.firstName ?? "");
  const lastName = cell("lastName") || (whole.lastName ?? "");
  const place = [cell("postalCode"), cell("city")].filter(Boolean).join(" ");
  const address = [cell("street"), place].filter(Boolean).join("\n");
  // Several in one cell, as people write them.
  const emails = cell("email")
    .split(/[;,\s]+/)
    .filter(Boolean);
  const phones = [cell("phone"), cell("mobile")]
    .flatMap((text) => text.split(/[;,]/))
    .map((text) => text.trim())
    .filter(Boolean);
  const wrongEmail = emails.find((email) => !normalizeEmailAddress(email));
  const wrongPhone = phones.find((phone) => !isPhoneNumber(phone));
  const companyName = cell("companyName");
  const contact = readContact({
    ...EMPTY_CONTACT,
    kind: companyName && !firstName && !lastName ? "company" : "person",
    firstName: firstName.slice(0, CONTACT_LIMITS.name),
    lastName: lastName.slice(0, CONTACT_LIMITS.name),
    companyName: companyName.slice(0, CONTACT_LIMITS.name),
    emails,
    phones: phones.filter(isPhoneNumber),
    addresses: address
      ? [{ label: "", text: address.slice(0, CONTACT_LIMITS.address) }]
      : [],
    note: cell("note").slice(0, CONTACT_LIMITS.note),
    tags: [...cell("tags").split(/[;,]/), tag]
      .map((text) => text.trim().slice(0, CONTACT_LIMITS.tag))
      .filter(Boolean)
      .slice(0, CONTACT_LIMITS.tags),
  });
  return {
    contact,
    wrong: wrongEmail
      ? { field: "email", text: wrongEmail }
      : wrongPhone
        ? { field: "phone", text: wrongPhone }
        : null,
  };
}

export const IMPORT_STATES = {
  new: "Neu",
  added: "Wird ergänzt",
  same: "Schon da",
  skipped: "Wird ausgelassen",
} as const;
export type ContactImportState = keyof typeof IMPORT_STATES;

export interface ContactImportRow {
  row: number;
  state: ContactImportState;
  name: string;
  detail: string;
  /** Why it is left out, or what of it stays away. */
  reason: string | null;
}

export type ContactImportAction =
  | { type: "create"; contact: ContactData }
  | { type: "add"; contactId: string; added: AddedData };

/**
 * What would happen with each row. A contact is known by its e-mail address;
 * what is there already is only added to, never changed. Rows of the list
 * with the same address become one contact.
 */
export function planContactImport(
  input: ContactImportInput,
  known: readonly { _id: string; contact: ContactData }[]
): { rows: ContactImportRow[]; actions: ContactImportAction[] } {
  const byEmail = new Map<string, { _id: string; contact: ContactData }>();
  for (const entry of known) {
    for (const email of [
      ...entry.contact.emails,
      ...entry.contact.people.map((person) => person.email),
    ]) {
      if (email && !byEmail.has(email)) byEmail.set(email, entry);
    }
  }
  const fresh = new Map<string, ContactData>();
  const rows: ContactImportRow[] = [];
  const actions: ContactImportAction[] = [];
  for (const { number, cells } of input.table.rows) {
    const { contact, problem } = rowContact(cells, input);
    const row = {
      row: number,
      name: contactName(contact),
      detail: [contact.emails[0], contact.phones[0]]
        .filter(Boolean)
        .join(" · "),
      reason: problem,
    };
    if (!hasIdentity(contact)) {
      rows.push({
        ...row,
        name: "",
        state: "skipped",
        reason:
          problem ?? "Kein Name, keine E-Mail-Adresse, keine Telefonnummer.",
      });
      continue;
    }
    const email = contact.emails.find((entry) => fresh.has(entry));
    const twin = email && fresh.get(email);
    if (twin) {
      rows.push({
        ...row,
        state: "skipped",
        reason: `Steht schon weiter oben in der Liste: ${contactName(twin)}.`,
      });
      continue;
    }
    const match = contact.emails.flatMap(
      (entry) => byEmail.get(entry) ?? []
    )[0];
    if (match) {
      const added = missingIn(match.contact, contact);
      // One contact, two rows of the list: the second would add it again.
      if (addsNothing(added)) {
        rows.push({ ...row, state: "same" });
      } else {
        rows.push({
          ...row,
          state: "added",
          reason:
            problem ??
            (personName(contact) &&
            personName(match.contact) &&
            foldText(personName(contact)) !==
              foldText(personName(match.contact))
              ? `Heißt bei Ihnen „${contactName(match.contact)}“. Der Name bleibt.`
              : null),
        });
        actions.push({ type: "add", contactId: match._id, added });
      }
      contact.emails.forEach((entry) => fresh.set(entry, match.contact));
      continue;
    }
    contact.emails.forEach((entry) => fresh.set(entry, contact));
    rows.push({ ...row, state: "new" });
    actions.push({ type: "create", contact });
  }
  return { rows, actions };
}

export const countImportStates = (
  rows: readonly ContactImportRow[]
): Record<ContactImportState, number> =>
  rows.reduce(
    (counts, { state }) => ({ ...counts, [state]: counts[state] + 1 }),
    { new: 0, added: 0, same: 0, skipped: 0 }
  );
