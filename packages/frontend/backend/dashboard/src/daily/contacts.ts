/**
 * „Kontakte“: people and companies the company works for. Pure, for the
 * server and the browser; the database is in contactStore.ts.
 *
 * A contact comes about by itself: an Anfrage belongs to the contact with
 * the same e-mail address, and makes one if there is none.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import { splitName } from "../auth/invitations";
import { isObject } from "../platform/inputs";
import { foldText, typoKeysOf, wordsOf } from "../platform/searchText";
import { extractSubmitFields } from "../scheduling/submitFields";
import {
  isPhoneNumber,
  line,
  lines,
  manualEntryOf,
} from "../submits/manualSubmit";

export const CONTACT_KINDS = { person: "Person", company: "Firma" } as const;
export type ContactKind = keyof typeof CONTACT_KINDS;

export interface ContactAddress {
  /** „Baustelle“, „Rechnung“; "" for the only one. */
  label: string;
  text: string;
}
/** Somebody to talk to at a company. */
export interface ContactPerson {
  name: string;
  /** „Bauleitung“ */
  role: string;
  email: string;
  phone: string;
}

/** What a person can type and change. */
export interface ContactData {
  kind: ContactKind;
  firstName: string;
  lastName: string;
  companyName: string;
  /** Small letters; the first is the one to write to. */
  emails: string[];
  phones: string[];
  addresses: ContactAddress[];
  people: ContactPerson[];
  note: string;
  tags: string[];
}

export const CONTACT_LIMITS = {
  name: 120,
  phone: 40,
  address: 300,
  label: 40,
  role: 80,
  note: 4000,
  tag: 40,
  tags: 20,
  /** Addresses, numbers, people of one contact. */
  entries: 20,
} as const;

export const EMPTY_CONTACT: ContactData = {
  kind: "person",
  firstName: "",
  lastName: "",
  companyName: "",
  emails: [],
  phones: [],
  addresses: [],
  people: [],
  note: "",
  tags: [],
};

export const personName = (
  contact: Pick<ContactData, "firstName" | "lastName">
): string => [contact.firstName, contact.lastName].filter(Boolean).join(" ");

/** What a contact is called everywhere. */
export const contactName = (contact: ContactData): string =>
  (contact.kind === "company"
    ? contact.companyName || personName(contact)
    : personName(contact) || contact.companyName) ||
  contact.emails[0] ||
  contact.phones[0] ||
  "Ohne Namen";

/** For the order of the list: family name first, like a phone book. */
export const contactSortKey = (contact: ContactData): string =>
  foldText(
    contact.kind === "person" && contact.lastName
      ? `${contact.lastName} ${contact.firstName}`
      : contactName(contact)
  )
    .replace(/[^a-z0-9]+/g, " ")
    .trim() || "zzz";

/** The same number however it is written: „0664 …“, „+43 664 …“. */
export function phoneKey(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const key = phone.trim().startsWith("+")
    ? digits
    : digits.startsWith("00")
      ? digits.slice(2)
      : digits.startsWith("0")
        ? `43${digits.slice(1)}`
        : digits;
  // „(0)“ behind the country code is not dialled.
  const clean = key.replace(/^(43|49|41|39)0/, "$1");
  return clean.length >= 7 ? clean : null;
}

/** What the database finds a contact by. */
export function contactKeys(contact: ContactData) {
  const words = wordsOf([
    contact.firstName,
    contact.lastName,
    contact.companyName,
    ...contact.emails,
    ...contact.tags,
    ...contact.addresses.map(({ text }) => text),
    ...contact.people.flatMap(({ name, email }) => [name, email]),
  ]);
  const phoneKeys = Array.from(
    new Set(
      [...contact.phones, ...contact.people.map(({ phone }) => phone)].flatMap(
        (phone) => phoneKey(phone) ?? []
      )
    )
  );
  return {
    name: contactName(contact),
    sortKey: contactSortKey(contact),
    phoneKeys,
    // Also by the end of a number, as people remember it.
    words: [
      ...words,
      ...phoneKeys.flatMap((key) => [key, `0${key.replace(/^43/, "")}`]),
    ],
    typoKeys: typoKeysOf(
      wordsOf([
        contact.firstName,
        contact.lastName,
        contact.companyName,
        ...contact.people.map(({ name }) => name),
      ])
    ),
  };
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** As stored; whatever does not fit is left out. */
export function readContact(stored: unknown): ContactData {
  const from = isObject(stored) ? stored : {};
  return {
    kind: from.kind === "company" ? "company" : "person",
    firstName: line(from.firstName),
    lastName: line(from.lastName),
    companyName: line(from.companyName),
    emails: unique(
      list(from.emails).flatMap((entry) => normalizeEmailAddress(entry) ?? [])
    ),
    phones: unique(list(from.phones).map(line).filter(Boolean)),
    addresses: list(from.addresses).flatMap((entry) =>
      isObject(entry) && lines(entry.text)
        ? [{ label: line(entry.label), text: lines(entry.text) }]
        : []
    ),
    people: list(from.people).flatMap((entry) =>
      isObject(entry) && (line(entry.name) || line(entry.email))
        ? [
            {
              name: line(entry.name),
              role: line(entry.role),
              email: normalizeEmailAddress(entry.email) ?? "",
              phone: line(entry.phone),
            },
          ]
        : []
    ),
    note: lines(from.note),
    tags: unique(list(from.tags).map(line).filter(Boolean)),
  };
}

const unique = (values: readonly string[]): string[] =>
  Array.from(new Set(values));

/** What the page sent; errors by the name of the field. */
export function parseContact(
  body: unknown
): { value: ContactData } | { errors: Record<string, string> } {
  const input = isObject(body) ? body : {};
  const errors: Record<string, string> = {};
  const value = readContact(input);
  const tooLong = (key: string, text: string, max: number) => {
    if (text.length > max) errors[key] = `Bitte höchstens ${max} Zeichen.`;
  };
  if (!personName(value) && !value.companyName) {
    errors[value.kind === "company" ? "companyName" : "lastName"] =
      "Bitte einen Namen eintragen.";
  }
  tooLong("firstName", value.firstName, CONTACT_LIMITS.name);
  tooLong("lastName", value.lastName, CONTACT_LIMITS.name);
  tooLong("companyName", value.companyName, CONTACT_LIMITS.name);
  tooLong("note", value.note, CONTACT_LIMITS.note);
  list(input.emails).forEach((entry, index) => {
    if (line(entry) && !normalizeEmailAddress(entry)) {
      errors[`emails.${index}`] = "Diese E-Mail-Adresse stimmt nicht.";
    }
  });
  list(input.phones).forEach((entry, index) => {
    if (line(entry) && !isPhoneNumber(line(entry))) {
      errors[`phones.${index}`] = "Diese Telefonnummer stimmt nicht.";
    }
  });
  list(input.addresses).forEach((entry, index) => {
    if (!isObject(entry)) return;
    tooLong(`addresses.${index}`, lines(entry.text), CONTACT_LIMITS.address);
    tooLong(`addresses.${index}`, line(entry.label), CONTACT_LIMITS.label);
  });
  list(input.people).forEach((entry, index) => {
    if (!isObject(entry)) return;
    const [name, email, phone] = [
      line(entry.name),
      line(entry.email),
      line(entry.phone),
    ];
    if (!name && (email || phone || line(entry.role))) {
      errors[`people.${index}.name`] = "Bitte einen Namen eintragen.";
    }
    tooLong(`people.${index}.name`, name, CONTACT_LIMITS.name);
    tooLong(`people.${index}.role`, line(entry.role), CONTACT_LIMITS.role);
    if (email && !normalizeEmailAddress(email)) {
      errors[`people.${index}.email`] = "Diese E-Mail-Adresse stimmt nicht.";
    }
    if (phone && !isPhoneNumber(phone)) {
      errors[`people.${index}.phone`] = "Diese Telefonnummer stimmt nicht.";
    }
  });
  if (value.tags.some((tag) => tag.length > CONTACT_LIMITS.tag)) {
    errors.tags = `Eine Markierung hat höchstens ${CONTACT_LIMITS.tag} Zeichen.`;
  } else if (value.tags.length > CONTACT_LIMITS.tags) {
    errors.tags = `Höchstens ${CONTACT_LIMITS.tags} Markierungen.`;
  }
  for (const key of ["emails", "phones", "addresses", "people"] as const) {
    if (value[key].length > CONTACT_LIMITS.entries) {
      errors[key] = `Höchstens ${CONTACT_LIMITS.entries} Einträge.`;
    }
  }
  return Object.keys(errors).length ? { errors } : { value };
}

/** What an Anfrage says about its customer. */
export function contactOfSubmit(submit: {
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  emailAddress?: string | null;
}): ContactData {
  // Without the project name: it is no name of a person.
  const fields = extractSubmitFields({ ...submit, title: "" });
  const manual = manualEntryOf(submit);
  const names =
    manual && (manual.firstName || manual.lastName)
      ? { firstName: manual.firstName, lastName: manual.lastName }
      : splitName(fields.customerName);
  // The address the customer logs in with counts first.
  const emails = [submit.emailAddress, fields.email].flatMap(
    (email) => normalizeEmailAddress(email) ?? []
  );
  return {
    ...EMPTY_CONTACT,
    firstName: line(names.firstName).slice(0, CONTACT_LIMITS.name),
    lastName: line(names.lastName).slice(0, CONTACT_LIMITS.name),
    emails: unique(emails),
    phones: isPhoneNumber(line(fields.phone)) ? [line(fields.phone)] : [],
    addresses: lines(fields.address)
      ? [
          {
            label: "",
            text: lines(fields.address).slice(0, CONTACT_LIMITS.address),
          },
        ]
      : [],
  };
}

/** Is there anything to know somebody by? */
export const hasIdentity = (contact: ContactData): boolean =>
  !!(
    personName(contact) ||
    contact.companyName ||
    contact.emails.length ||
    contact.phones.length
  );

const addressKey = (text: string): string =>
  foldText(text)
    .replace(/strasse|str\b/g, "s")
    .replace(/[^a-z0-9]+/g, "");

/** What one contact brings to another, to be taken back later. */
export type AddedData = Pick<
  ContactData,
  "emails" | "phones" | "addresses" | "people" | "tags" | "note"
> &
  Partial<Pick<ContactData, "firstName" | "lastName" | "companyName">>;

/** What `from` knows and `contact` does not. Names only fill empty ones. */
export function missingIn(contact: ContactData, from: ContactData): AddedData {
  const phones = new Set(
    contact.phones.map((phone) => phoneKey(phone) ?? phone)
  );
  const addresses = new Set(
    contact.addresses.map(({ text }) => addressKey(text))
  );
  const people = new Set(
    contact.people.map(({ name, email }) => email || foldText(name))
  );
  const noName = !personName(contact);
  return {
    emails: from.emails.filter((email) => !contact.emails.includes(email)),
    phones: from.phones.filter(
      (phone) => !phones.has(phoneKey(phone) ?? phone)
    ),
    addresses: from.addresses.filter(
      ({ text }) => !addresses.has(addressKey(text))
    ),
    people: from.people.filter(
      ({ name, email }) => !people.has(email || foldText(name))
    ),
    tags: from.tags.filter((tag) => !contact.tags.includes(tag)),
    note: from.note && !contact.note.includes(from.note) ? from.note : "",
    ...(noName && personName(from)
      ? { firstName: from.firstName, lastName: from.lastName }
      : {}),
    ...(!contact.companyName && from.companyName
      ? { companyName: from.companyName }
      : {}),
  };
}

export const addsNothing = (added: AddedData): boolean =>
  Object.values(added).every((value) => !value?.length);

export function withAdded(contact: ContactData, added: AddedData): ContactData {
  const cut = <T>(entries: readonly T[]) =>
    entries.slice(0, CONTACT_LIMITS.entries);
  return {
    ...contact,
    firstName: added.firstName ?? contact.firstName,
    lastName: added.lastName ?? contact.lastName,
    companyName: added.companyName ?? contact.companyName,
    emails: cut([...contact.emails, ...added.emails]),
    phones: cut([...contact.phones, ...added.phones]),
    addresses: cut([...contact.addresses, ...added.addresses]),
    people: cut([...contact.people, ...added.people]),
    tags: [...contact.tags, ...added.tags].slice(0, CONTACT_LIMITS.tags),
    note: [contact.note, added.note].filter(Boolean).join("\n\n"),
  };
}

/** Back to before `withAdded`; what was changed by hand since stays. */
export function withoutAdded(
  contact: ContactData,
  added: AddedData
): ContactData {
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const less = <T>(entries: readonly T[], gone: readonly T[]) =>
    entries.filter((entry) => !gone.some((other) => same(entry, other)));
  const back = (key: "firstName" | "lastName" | "companyName") =>
    added[key] && contact[key] === added[key] ? "" : contact[key];
  return {
    ...contact,
    firstName: back("firstName"),
    lastName: back("lastName"),
    companyName: back("companyName"),
    emails: less(contact.emails, added.emails),
    phones: less(contact.phones, added.phones),
    addresses: less(contact.addresses, added.addresses),
    people: less(contact.people, added.people),
    tags: less(contact.tags, added.tags),
    note: added.note
      ? contact.note
          .replace(added.note, "")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      : contact.note,
  };
}

// --- Duplicates ------------------------------------------------------------

export const DUPLICATE_REASONS = {
  phone: "Gleiche Telefonnummer",
  address: "Gleicher Name und gleiche Adresse",
  name: "Gleicher Name",
} as const;
export type DuplicateReason = keyof typeof DUPLICATE_REASONS;

export interface DuplicateEntry extends ContactData {
  _id: string;
  /** Somebody said that these are not the same. */
  apartFrom: string[];
}
export interface DuplicateGroup {
  reason: DuplicateReason;
  ids: string[];
}

/**
 * Contacts that could be the same, the surest first; each one is in one group
 * only. The same address alone says nothing: a family lives there.
 */
export function findDuplicates(
  contacts: readonly DuplicateEntry[]
): DuplicateGroup[] {
  const byKey = new Map<string, DuplicateEntry[]>();
  const add = (key: string, contact: DuplicateEntry) =>
    byKey.set(key, [...(byKey.get(key) ?? []), contact]);
  for (const contact of contacts) {
    const name = foldText(personName(contact) || contact.companyName).replace(
      /[^a-z0-9]+/g,
      " "
    );
    for (const phone of contact.phones) {
      const key = phoneKey(phone);
      if (key) add(`phone:${key}`, contact);
    }
    if (!name.trim()) continue;
    for (const { text } of contact.addresses) {
      add(`address:${name}:${addressKey(text)}`, contact);
    }
    // „Huber“ alone is too common.
    if (name.trim().includes(" ")) {
      // „Berger Anna“ is „Anna Berger“.
      add(`name:${name.trim().split(" ").sort().join(" ")}`, contact);
    }
  }
  const order = Object.keys(DUPLICATE_REASONS) as DuplicateReason[];
  const taken = new Set<string>();
  return Array.from(byKey, ([key, entries]) => ({
    reason: key.slice(0, key.indexOf(":")) as DuplicateReason,
    entries,
  }))
    .sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason))
    .flatMap(({ reason, entries }) => {
      const free = entries.filter(
        (entry, index) =>
          !taken.has(entry._id) &&
          entries.findIndex(({ _id }) => _id === entry._id) === index
      );
      const [first, ...others] = free;
      if (!first) return [];
      const group = [
        first,
        ...others.filter(
          (other) =>
            !first.apartFrom.includes(other._id) &&
            !other.apartFrom.includes(first._id)
        ),
      ];
      if (group.length < 2) return [];
      group.forEach(({ _id }) => taken.add(_id));
      return [{ reason, ids: group.map(({ _id }) => _id) }];
    });
}

// --- In words ----------------------------------------------------------------

/**
 * What of a contact changed, for the Änderungsprotokoll: only the names of
 * the fields. The log outlives the contact, so it holds none of its data.
 */
export function changedFields(
  before: ContactData,
  after: ContactData
): string[] {
  const names: Record<keyof ContactData, string> = {
    kind: "Art",
    firstName: "Name",
    lastName: "Name",
    companyName: "Firma",
    emails: "E-Mail",
    phones: "Telefon",
    addresses: "Adresse",
    people: "Ansprechpersonen",
    note: "Notiz",
    tags: "Markierungen",
  };
  return unique(
    (Object.keys(names) as (keyof ContactData)[])
      .filter(
        (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])
      )
      .map((key) => names[key])
  );
}
