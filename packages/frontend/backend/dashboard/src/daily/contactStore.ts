/** „Kontakte“ in the database. Everything in the company of the frame. Server only. */
import { Types } from "mongoose";
import { normalizeEmailAddress } from "../auth/emailAddress";
import ContactModel, { type ContactInterface } from "../db/models/contact";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import { isFeatureOn } from "../platform/featureStore";
import { foldText, wordFilter } from "../platform/searchText";
import {
  contactKeys,
  type ContactData,
  contactName,
  contactOfSubmit,
  type DuplicateEntry,
  EMPTY_CONTACT,
  hasIdentity,
  missingIn,
  addsNothing,
  personName,
  readContact,
  withAdded,
  withoutAdded,
} from "./contacts";
import type { ContactImportAction } from "./contactImport";

/** Neither gone nor part of another one. */
const ALIVE = { mergedInto: null, deletedAt: null } as const;

export interface StoredContact {
  _id: string;
  contact: ContactData;
  merges: { contactId: string; name: string; by: string; at: Date }[];
  createdAt: Date;
}

const toStored = (doc: ContactInterface): StoredContact => ({
  _id: String(doc._id),
  contact: readContact(doc),
  merges: (doc.merges ?? []).map(({ contactId, name, by, at }) => ({
    contactId: String(contactId),
    name,
    by,
    at,
  })),
  createdAt: doc.createdAt,
});

/** With a sentence for the page. */
export class ContactError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {}
  ) {
    super(message);
    this.name = "ContactError";
  }
}

const isDuplicateKey = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

export async function findContact(id: string): Promise<StoredContact | null> {
  const doc = await ContactModel.findOne({
    _id: id,
    ...ALIVE,
  }).lean<ContactInterface>();
  return doc && toStored(doc);
}

/** The contact with one of these addresses, also of its Ansprechpersonen. */
async function findByEmail(
  emails: readonly string[]
): Promise<StoredContact | null> {
  if (!emails.length) return null;
  const docs = await ContactModel.find({
    ...ALIVE,
    $or: [{ emails: { $in: emails } }, { "people.email": { $in: emails } }],
  }).lean<ContactInterface[]>();
  // Its own address counts more than that of somebody who works there.
  const own = docs.find((doc) => doc.emails.some((e) => emails.includes(e)));
  const found = own ?? docs[0];
  return found ? toStored(found) : null;
}

/** Throws if one of the addresses belongs to another contact. */
async function refuseTaken(
  contact: ContactData,
  exceptId?: string
): Promise<void> {
  if (!contact.emails.length) return;
  const others = await ContactModel.find(
    {
      ...ALIVE,
      emails: { $in: contact.emails },
      ...(exceptId ? { _id: { $ne: exceptId } } : {}),
    },
    "name emails"
  ).lean<ContactInterface[]>();
  const [other] = others;
  if (!other) return;
  const index = contact.emails.findIndex((email) =>
    other.emails.includes(email)
  );
  throw new ContactError(
    `Diese E-Mail-Adresse gehört schon zu „${other.name}“.`,
    { [`emails.${index}`]: `Gehört schon zu „${other.name}“.` }
  );
}

/** The index has the last word if two people save at the same moment. */
async function unlessTaken<T>(
  contact: ContactData,
  exceptId: string | undefined,
  save: () => Promise<T>
): Promise<T> {
  await refuseTaken(contact, exceptId);
  try {
    return await save();
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    await refuseTaken(contact, exceptId);
    throw new ContactError(
      "Nicht gespeichert. Bitte gleich noch einmal versuchen."
    );
  }
}

export const createContact = (contact: ContactData): Promise<string> =>
  unlessTaken(contact, undefined, async () => {
    const doc = await ContactModel.create({
      ...contact,
      ...contactKeys(contact),
    });
    return String(doc._id);
  });

export const saveContact = (
  id: string,
  contact: ContactData
): Promise<boolean> =>
  unlessTaken(contact, id, async () => {
    const { matchedCount } = await ContactModel.updateOne(
      { _id: id, ...ALIVE },
      { $set: { ...contact, ...contactKeys(contact) } }
    );
    return matchedCount > 0;
  });

// --- The Anfragen of a contact --------------------------------------------

export const SUBMIT_CONTACT_FIELDS = "title data manual emailAddress contactId";

interface LinkableSubmit {
  _id: unknown;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  emailAddress?: string | null;
  contactId?: unknown;
}

/** Without an address: only the same name with the same number is the same. */
async function findByNameAndPhone(
  contact: ContactData
): Promise<StoredContact | null> {
  const { phoneKeys } = contactKeys(contact);
  const name = foldText(personName(contact));
  if (!phoneKeys.length || !name) return null;
  const docs = await ContactModel.find({
    ...ALIVE,
    phoneKeys: { $in: phoneKeys },
  }).lean<ContactInterface[]>();
  const same = docs.filter((doc) => foldText(personName(doc)) === name);
  return same.length === 1 ? toStored(same[0]) : null;
}

/**
 * Puts an Anfrage to its contact and makes one if there is none. What the
 * Anfrage says new (a second address) is added, nothing is changed.
 */
export async function linkSubmit(
  submit: LinkableSubmit
): Promise<string | null> {
  const said = contactOfSubmit(submit);
  const set = (contactId: Types.ObjectId | null) =>
    Submit.updateOne({ _id: submit._id }, { $set: { contactId } });
  if (!hasIdentity(said)) {
    await set(null);
    return null;
  }
  const find = async () =>
    said.emails.length ? findByEmail(said.emails) : findByNameAndPhone(said);
  let found = await find();
  if (!found) {
    try {
      const doc = await ContactModel.create({ ...said, ...contactKeys(said) });
      await set(doc._id);
      return String(doc._id);
    } catch (error) {
      // Somebody with this address asked twice at the same moment.
      if (!isDuplicateKey(error)) throw error;
      found = await find();
      if (!found) throw error;
    }
  }
  const added = missingIn(found.contact, said);
  // The address of somebody who works there stays theirs.
  added.emails = added.emails.filter(
    (email) => !found!.contact.people.some((person) => person.email === email)
  );
  if (!addsNothing(added)) {
    try {
      await saveContact(found._id, withAdded(found.contact, added));
    } catch (error) {
      if (!(error instanceof ContactError)) throw error;
    }
  }
  await set(new Types.ObjectId(found._id));
  return found._id;
}

/** Again after the customer of an Anfrage was changed. */
export async function linkSubmitById(submitId: string): Promise<void> {
  const submit = await Submit.findOne(
    { _id: submitId, ...NOT_SAMPLE },
    SUBMIT_CONTACT_FIELDS
  ).lean<LinkableSubmit | null>();
  if (submit) await linkSubmit(submit);
}

/**
 * After the customer of an Anfrage was changed; never fails the request.
 * While „Kontakte“ is off, it is put to a contact once it is on again.
 */
export async function relinkSubmit(submitId: string): Promise<void> {
  try {
    if (await isFeatureOn("contacts")) await linkSubmitById(submitId);
    else {
      await Submit.updateOne({ _id: submitId }, { $unset: { contactId: "" } });
    }
  } catch (error) {
    console.error("CONTACT_NOT_LINKED", submitId, error);
  }
}

const NOT_LINKED = { contactId: { $exists: false }, ...NOT_SAMPLE };

/**
 * Anfragen from before „Kontakte“ was switched on, some at a time. Says how
 * many are left.
 */
export async function linkOpenSubmits(limit: number): Promise<number> {
  const submits = await Submit.find(NOT_LINKED, SUBMIT_CONTACT_FIELDS)
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean<LinkableSubmit[]>();
  // One after the other: two of the same person make one contact.
  for (const submit of submits) await linkSubmit(submit);
  return submits.length < limit ? 0 : Submit.countDocuments(NOT_LINKED);
}

// --- The list ----------------------------------------------------------------

export interface ContactListEntry {
  _id: string;
  name: string;
  kind: ContactData["kind"];
  /** Of a person at a company, or the person behind a company. */
  second: string;
  email: string;
  phone: string;
  tags: string[];
  projects: number;
}

export const CONTACT_PAGE = 50;

const LIST_FIELDS =
  "kind firstName lastName companyName emails phones tags name sortKey";

export async function listContacts({
  query,
  tag,
  after,
}: {
  query: string;
  tag: string;
  /** `next` of the page before. */
  after: string | null;
}): Promise<{ contacts: ContactListEntry[]; next: string | null }> {
  const read = (forgiving: boolean) => {
    const words = query ? wordFilter(query, { forgiving }) : null;
    // Something was typed that has no letter or digit.
    if (query && !words) return Promise.resolve([]);
    const [sortKey, id] = after ? splitCursor(after) : [null, null];
    return ContactModel.find(
      {
        ...ALIVE,
        ...(tag ? { tags: tag } : {}),
        $and: [
          ...(words?.$and ?? []),
          ...(sortKey !== null && id
            ? [
                {
                  $or: [
                    { sortKey: { $gt: sortKey } },
                    { sortKey, _id: { $gt: new Types.ObjectId(id) } },
                  ],
                },
              ]
            : []),
          {},
        ],
      },
      LIST_FIELDS
    )
      .sort({ sortKey: 1, _id: 1 })
      .limit(CONTACT_PAGE + 1)
      .lean<ContactInterface[]>();
  };
  let docs = await read(false);
  // Only if nobody is called that: maybe a letter is wrong.
  if (!docs.length && query) docs = await read(true);
  const shown = docs.slice(0, CONTACT_PAGE);
  const last = shown.at(-1);
  const projects = await countProjects(shown.map(({ _id }) => _id));
  return {
    contacts: shown.map((doc) => {
      const contact = readContact(doc);
      const name = contactName(contact);
      const second =
        contact.kind === "company" ? personName(contact) : contact.companyName;
      return {
        _id: String(doc._id),
        name,
        kind: contact.kind,
        second: second === name ? "" : second,
        email: contact.emails[0] ?? "",
        phone: contact.phones[0] ?? "",
        tags: contact.tags,
        projects: projects.get(String(doc._id)) ?? 0,
      };
    }),
    next:
      docs.length > CONTACT_PAGE && last ? `${last._id}:${last.sortKey}` : null,
  };
}

function splitCursor(cursor: string): [string | null, string | null] {
  const [id, ...rest] = cursor.split(":");
  return Types.ObjectId.isValid(id) ? [rest.join(":"), id] : [null, null];
}

async function countProjects(
  ids: readonly Types.ObjectId[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!ids.length) return counts;
  const submits = await Submit.find(
    { contactId: { $in: ids } },
    "contactId"
  ).lean<{ contactId: unknown }[]>();
  for (const { contactId } of submits) {
    counts.set(String(contactId), (counts.get(String(contactId)) ?? 0) + 1);
  }
  return counts;
}

/** Every tag in use, for the filter and to choose from. */
export const contactTags = async (): Promise<string[]> =>
  ((await ContactModel.distinct("tags", ALIVE)) as string[]).sort((a, b) =>
    a.localeCompare(b, "de")
  );

// --- Duplicates ----------------------------------------------------------------

/** All contacts with what duplicates are found by; at most so many. */
const MAX_COMPARED = 20_000;

export async function contactsToCompare(): Promise<DuplicateEntry[]> {
  const docs = await ContactModel.find(
    ALIVE,
    "kind firstName lastName companyName emails phones addresses apartFrom"
  )
    .sort({ createdAt: 1 })
    .limit(MAX_COMPARED)
    .lean<ContactInterface[]>();
  return docs.map((doc) => ({
    ...readContact(doc),
    _id: String(doc._id),
    apartFrom: (doc.apartFrom ?? []).map(String),
  }));
}

/** „Das sind verschiedene“: they are not shown as duplicates again. */
export async function setApart(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const doc = await ContactModel.findOne({
      _id: id,
      ...ALIVE,
    }).lean<ContactInterface>();
    if (!doc) continue;
    const apart = new Set([
      ...(doc.apartFrom ?? []).map(String),
      ...ids.filter((other) => other !== id),
    ]);
    await ContactModel.updateOne(
      { _id: id },
      {
        $set: {
          apartFrom: Array.from(apart, (other) => new Types.ObjectId(other)),
        },
      }
    );
  }
}

/** The second goes up in the first, with its Anfragen. */
export async function mergeContacts(
  keepId: string,
  goneId: string,
  by: string
): Promise<StoredContact> {
  const [keep, gone] = await Promise.all([
    findContact(keepId),
    findContact(goneId),
  ]);
  if (!keep || !gone || keepId === goneId) {
    throw new ContactError(
      "Einen der beiden Kontakte gibt es nicht mehr. Bitte die Seite neu laden."
    );
  }
  const added = missingIn(keep.contact, gone.contact);
  const submits = await Submit.find({ contactId: gone._id }, "_id").lean<
    { _id: Types.ObjectId }[]
  >();
  // First it steps aside, so that its addresses are free.
  const { matchedCount } = await ContactModel.updateOne(
    { _id: gone._id, ...ALIVE },
    { $set: { mergedInto: new Types.ObjectId(keep._id) } }
  );
  if (!matchedCount) {
    throw new ContactError("Das hat gerade schon jemand gemacht.");
  }
  try {
    const merged = withAdded(keep.contact, added);
    await ContactModel.updateOne(
      { _id: keep._id },
      {
        $set: { ...merged, ...contactKeys(merged) },
        $push: {
          merges: {
            contactId: new Types.ObjectId(gone._id),
            name: contactName(gone.contact),
            added,
            submitIds: submits.map(({ _id }) => _id),
            by,
            at: new Date(),
          },
        },
      }
    );
  } catch (error) {
    await ContactModel.updateOne(
      { _id: gone._id },
      { $set: { mergedInto: null } }
    );
    throw error;
  }
  await Submit.updateMany(
    { contactId: gone._id },
    { $set: { contactId: new Types.ObjectId(keep._id) } }
  );
  return (await findContact(keep._id))!;
}

/** Takes a merge back: both are there again, each with its Anfragen. */
export async function undoMerge(
  keepId: string,
  goneId: string
): Promise<StoredContact> {
  const doc = await ContactModel.findOne({
    _id: keepId,
    ...ALIVE,
  }).lean<ContactInterface>();
  const merge = doc?.merges.find(
    ({ contactId }) => String(contactId) === goneId
  );
  if (!doc || !merge) {
    throw new ContactError(
      "Das lässt sich nicht mehr trennen. Bitte die Seite neu laden."
    );
  }
  const back = withoutAdded(readContact(doc), merge.added);
  await ContactModel.updateOne(
    { _id: keepId },
    {
      $set: {
        ...back,
        ...contactKeys(back),
        merges: doc.merges.filter(
          ({ contactId }) => String(contactId) !== goneId
        ),
      },
    }
  );
  await ContactModel.updateOne(
    { _id: goneId, mergedInto: new Types.ObjectId(keepId) },
    { $set: { mergedInto: null } }
  );
  await Submit.updateMany(
    { _id: { $in: merge.submitIds ?? [] }, contactId: keepId },
    { $set: { contactId: new Types.ObjectId(goneId) } }
  );
  // Not proposed again right away.
  await setApart([keepId, goneId]);
  return (await findContact(keepId))!;
}

// --- Import -----------------------------------------------------------------------

/** The contacts with one of these addresses, to plan an import. */
export async function contactsByEmail(
  emails: readonly string[]
): Promise<{ _id: string; contact: ContactData }[]> {
  if (!emails.length) return [];
  const docs = await ContactModel.find({
    ...ALIVE,
    $or: [{ emails: { $in: emails } }, { "people.email": { $in: emails } }],
  }).lean<ContactInterface[]>();
  return docs.map(toStored);
}

export async function applyContactImport(
  actions: readonly ContactImportAction[]
): Promise<{ created: number; added: number }> {
  const fresh = actions.flatMap((action) =>
    action.type === "create"
      ? [{ ...action.contact, ...contactKeys(action.contact) }]
      : []
  );
  const CHUNK = 500;
  for (let start = 0; start < fresh.length; start += CHUNK) {
    await ContactModel.insertMany(fresh.slice(start, start + CHUNK));
  }
  let added = 0;
  for (const action of actions) {
    if (action.type !== "add") continue;
    const found = await findContact(action.contactId);
    if (!found) continue;
    await saveContact(found._id, withAdded(found.contact, action.added));
    added++;
  }
  return { created: fresh.length, added };
}

// --- Deleting ---------------------------------------------------------------------

/** Everything that went up in it, at any depth. */
async function partsOf(id: string): Promise<string[]> {
  const parts: string[] = [];
  let level = [id];
  for (let depth = 0; level.length && depth < 20; depth++) {
    const docs = await ContactModel.find(
      { mergedInto: { $in: level.map((part) => new Types.ObjectId(part)) } },
      "_id"
    ).lean<{ _id: unknown }[]>();
    level = docs.map(({ _id }) => String(_id));
    parts.push(...level);
  }
  return parts;
}

/**
 * Takes all data out of a contact and of what went up in it. The empty
 * documents stay, see `ContactInterface.deletedAt`.
 */
export async function eraseContact(id: string): Promise<string[]> {
  const ids = [id, ...(await partsOf(id))];
  await ContactModel.updateMany(
    { _id: { $in: ids.map((part) => new Types.ObjectId(part)) } },
    {
      $set: {
        ...EMPTY_CONTACT,
        name: "",
        sortKey: "",
        phoneKeys: [],
        words: [],
        typoKeys: [],
        apartFrom: [],
        merges: [],
        mergedInto: null,
        deletedAt: new Date(),
      },
    }
  );
  return ids;
}

export const normalizedEmails = (values: readonly unknown[]): string[] =>
  values.flatMap((value) => normalizeEmailAddress(value) ?? []);
