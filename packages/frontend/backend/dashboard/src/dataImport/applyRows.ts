/**
 * Makes what is planned for some rows. Every thing is written down first
 * (ImportEntry), then made, then ticked off: after an interruption the same
 * rows run again and nothing is there twice. Server only, in `duringImport`.
 */
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { CONTENT_MEMBER_RIGHTS } from "../auth/access";
import type { StoredMember } from "../auth/submitInput";
import { dueDay, type InvoiceContent } from "../closing/invoice";
import {
  addsNothing,
  contactKeys,
  missingIn,
  readContact,
  withAdded,
} from "../daily/contacts";
import { taskKeys } from "../daily/tasks";
import Article, { type ArticleInterface } from "../db/models/article";
import Booking from "../db/models/booking";
import Contact, { type ContactInterface } from "../db/models/contact";
import ImportEntry, {
  type ImportEntryInterface,
} from "../db/models/importEntry";
import type { ImportRunInterface } from "../db/models/importRun";
import Invoice from "../db/models/invoice";
import Payment from "../db/models/payment";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Task from "../db/models/task";
import { withPrice } from "../material/article";
import { emitEvent } from "../platform/events";
import { newDraft, releaseDraft } from "../platform/release";
import { ConflictError, takeOverBooking } from "../scheduling/booking";
import type { Service } from "../services/definition";
import type { DefaultMemberUser } from "../submits/defaultMembers";
import { MANUAL_CREATOR_RIGHTS } from "../submits/manualSubmit";
import { buildNewSubmit, companyStepMembers } from "../submits/newSubmit";
import { autoApplyStepTemplates } from "../templates/newSubmitSteps";
import type { NewProject, Part, PlannedRow } from "./plan";
import { paymentIdOf } from "./ids";
import type { ImportTable } from "./run";
import type { ImportTarget } from "./targets";
import { wordKey } from "./values";

/** Who did it, and who takes part in a new project. */
export interface ImportActor {
  dbUserId: string;
  userAuthId: string;
  name: string;
}
export interface ApplyContext {
  run: Pick<ImportRunInterface, "_id">;
  table: ImportTable;
  actor: ImportActor;
  /** The office of the company. */
  companies: readonly DefaultMemberUser[];
  services: readonly Service[];
  /** „Kontakte“ is on: else a project finds its contact later. */
  hasContacts: boolean;
  /** So many projects may still be made; the rest fails with this sentence. */
  room: { projects: number; message: string };
}

const SOURCE = "Aus dem Import";
const ORDER: readonly ImportTarget[] = [
  "contact",
  "project",
  "article",
  "booking",
  "task",
  "invoice",
];
/** At once; those with several writes each, or that exclude each other, fewer. */
const AT_ONCE: Record<ImportTarget, number> = {
  contact: 10,
  project: 4,
  article: 10,
  booking: 1,
  task: 10,
  invoice: 4,
};

/** What went wrong, for the person; anything else is tried again. */
class RowError extends Error {}

const isDuplicateKey = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

type Doable = Exclude<Part, { does: "use" }>;
interface Job {
  key: string;
  order: number;
  name: string;
  part: Doable;
}

/** In groups of the same thing: they run one after the other. */
async function inGroups(
  jobs: readonly Job[],
  atOnce: number,
  work: (job: Job) => Promise<void>
): Promise<void> {
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const own = groups.get(job.part.id);
    if (own) own.push(job);
    else groups.set(job.part.id, [job]);
  }
  const waiting = Array.from(groups.values());
  await Promise.all(
    Array.from({ length: Math.min(atOnce, waiting.length) }, async () => {
      for (let group = waiting.shift(); group; group = waiting.shift()) {
        for (const job of group) await work(job);
      }
    })
  );
}

/**
 * Takes the rows of one piece over. `first`: the place of its first row in
 * the whole import, so that everything can be taken back in reverse.
 */
export async function applyRows(
  context: ApplyContext,
  rows: readonly PlannedRow[],
  first: number
): Promise<void> {
  const runId = context.run._id;
  const jobs = rows.flatMap((row, index) =>
    row.parts.flatMap((part): Job[] =>
      part.does === "use"
        ? []
        : [
            {
              key: `${context.table.id}:${row.n}:${part.target}`,
              order:
                first * ORDER.length +
                ORDER.indexOf(part.target) * rows.length +
                index,
              name: row.name,
              part,
            },
          ]
    )
  );
  if (!jobs.length) return;
  const known = new Map(
    (
      await ImportEntry.find({
        runId,
        key: { $in: jobs.map(({ key }) => key) },
      }).lean<ImportEntryInterface[]>()
    ).map((entry) => [entry.key, entry])
  );
  const ids = new Resolver(runId);
  await ids.load(
    rows
      .flatMap(({ parts }) => parts.map(({ id }) => id))
      .concat(jobs.flatMap(({ part }) => idsIn(part)))
  );

  for (const target of ORDER) {
    const own = jobs.filter(
      ({ key, part }) =>
        part.target === target && (known.get(key)?.state ?? "open") === "open"
    );
    if (!own.length) continue;
    // Written down first, all at once. What is there already stays.
    const fresh = own.filter(({ key }) => !known.has(key));
    if (fresh.length) {
      await ImportEntry.insertMany(
        fresh.map(({ key, order, name, part }) => ({
          runId,
          key,
          order,
          target,
          does: part.does,
          plannedId: part.id,
          docId: part.id,
          name: name.slice(0, 200),
        })),
        { ordered: false }
      ).catch((error) => {
        if (!isDuplicateKey(error)) throw error;
      });
    }
    await inGroups(own, AT_ONCE[target], async (job) => {
      const entry = { runId, key: job.key };
      try {
        const noted = await makePart(context, job, ids, entry);
        await ImportEntry.updateOne(entry, {
          $set: { ...noted, state: "done", at: new Date() },
        });
      } catch (error) {
        if (!(error instanceof RowError)) throw error;
        ids.fail(job.part.id);
        await ImportEntry.updateOne(entry, {
          $set: { state: "failed", reason: error.message, at: new Date() },
        });
      }
    });
  }
}

const idsIn = (part: Doable): string[] =>
  part.target === "project"
    ? [part.data.contactId ?? ""]
    : part.target === "booking" || part.target === "invoice"
      ? [part.data.projectId]
      : part.target === "task"
        ? [part.data.projectId ?? ""]
        : [];

/**
 * What a planned thing became: itself, another one (somebody was faster with
 * the same address), or nothing because it failed.
 */
class Resolver {
  private readonly actual = new Map<string, string | null>();
  constructor(private readonly runId: Types.ObjectId) {}
  async load(ids: readonly string[]): Promise<void> {
    const entries = await ImportEntry.find(
      {
        runId: this.runId,
        plannedId: { $in: Array.from(new Set(ids.filter(Boolean))) },
      },
      "plannedId docId state"
    ).lean<Pick<ImportEntryInterface, "plannedId" | "docId" | "state">[]>();
    for (const { plannedId, docId, state } of entries) {
      const id = String(plannedId);
      if (state !== "failed") this.actual.set(id, String(docId));
      // Not if it is there, and only adding something to it failed.
      else if (!this.actual.has(id)) this.actual.set(id, null);
    }
  }
  fail(id: string) {
    this.actual.set(id, null);
  }
  note(id: string, docId: string) {
    this.actual.set(id, docId);
  }
  get(id: string): string | null {
    const found = this.actual.get(id);
    return found === undefined ? id : found;
  }
}

type Noted = Partial<
  Pick<ImportEntryInterface, "does" | "docId" | "before" | "after">
>;

async function makePart(
  context: ApplyContext,
  job: Job,
  ids: Resolver,
  entry: { runId: Types.ObjectId; key: string }
): Promise<Noted> {
  const { part } = job;
  switch (part.target) {
    case "contact":
      return part.does === "create"
        ? createContact(part, ids, entry)
        : addToContact(part, ids.get(part.id), entry);
    case "project":
      return createProject(context, part, ids);
    case "article":
      return part.does === "create"
        ? createArticle(context, part)
        : changePrice(context, part, entry);
    case "booking":
      return createBooking(context, part, ids);
    case "task":
      return createTask(context, part, ids);
    case "invoice":
      return createInvoice(context, part, ids);
  }
}

type PartOf<T extends ImportTarget, D extends "create" | "change"> = Extract<
  Part,
  { target: T; does: D }
>;

// --- Contacts ----------------------------------------------------------------

const ALIVE = { mergedInto: null, deletedAt: null } as const;

async function createContact(
  part: PartOf<"contact", "create">,
  ids: Resolver,
  entry: { runId: Types.ObjectId; key: string }
): Promise<Noted> {
  const contact = readContact(part.data);
  try {
    await Contact.create({
      _id: part.id,
      ...contact,
      ...contactKeys(contact),
    });
    return {};
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    if (await Contact.exists({ _id: part.id })) return {};
    // Somebody entered the same address since the preview.
    const other = await Contact.findOne(
      { ...ALIVE, emails: { $in: contact.emails } },
      "_id"
    ).lean<{ _id: Types.ObjectId }>();
    if (!other) {
      throw new RowError("Diese E-Mail-Adresse gehört schon zu jemandem.");
    }
    ids.note(part.id, String(other._id));
    return addToContact({ ...part, does: "change" }, String(other._id), entry);
  }
}

async function addToContact(
  part: PartOf<"contact", "change">,
  contactId: string | null,
  entry: { runId: Types.ObjectId; key: string }
): Promise<Noted> {
  const doc =
    contactId &&
    (await Contact.findOne({
      _id: contactId,
      ...ALIVE,
    }).lean<ContactInterface>());
  if (!doc) throw new RowError("Diesen Kontakt gibt es nicht mehr.");
  const noted = { does: "change" as const, docId: doc._id };
  // Interrupted before: what was added is written down already.
  const open = await ImportEntry.findOne(entry, "after").lean<{
    after: Record<string, unknown> | null;
  }>();
  const before = readContact(doc);
  const added =
    (open?.after as ReturnType<typeof missingIn> | null) ??
    missingIn(before, readContact(part.data));
  added.emails = added.emails.filter(
    (email) => !before.people.some((person) => person.email === email)
  );
  if (!open?.after) {
    const taken = added.emails.length
      ? await Contact.distinct("emails", {
          ...ALIVE,
          emails: { $in: added.emails },
          _id: { $ne: doc._id },
        })
      : [];
    added.emails = added.emails.filter((email) => !taken.includes(email));
    await ImportEntry.updateOne(entry, {
      $set: { ...noted, after: { ...added } },
    });
  }
  const next = withAdded(before, missingIn(before, { ...before, ...added }));
  if (!addsNothing(missingIn(before, next))) {
    await Contact.updateOne(
      { _id: doc._id, ...ALIVE },
      { $set: { ...next, ...contactKeys(next) } }
    );
  }
  return noted;
}

// --- Projects ----------------------------------------------------------------

async function createProject(
  { run, actor, companies, services, hasContacts, room }: ApplyContext,
  part: PartOf<"project", "create">,
  ids: Resolver
): Promise<Noted> {
  const { data } = part;
  const isThere = await Submit.exists({ _id: part.id });
  if (!isThere && room.projects < 1) throw new RowError(room.message);
  const now = new Date();
  const service = services.find(({ key }) => key === data.serviceKey);
  const creator = {
    userUid: actor.dbUserId,
    userAuthId: actor.userAuthId || null,
    rights: MANUAL_CREATOR_RIGHTS,
  };
  const contactId = data.contactId && ids.get(data.contactId);
  const record = buildNewSubmit(
    {
      source: "manual",
      data: {},
      title: data.title,
      emailAddress: data.emailAddress,
      manual: manualEntry(data, actor),
      services: service ? [{ key: service.key, name: service.name }] : [],
    },
    // The customer gets no account and no mail by this. With the address in
    // the project they see it once they sign in.
    { customer: null, companies },
    creator,
    now
  );
  if (!isThere) {
    room.projects -= 1;
    await Submit.create({
      ...record,
      _id: part.id,
      importId: run._id,
      // Without „Kontakte“ it is put to one as soon as it is switched on.
      ...(hasContacts
        ? { contactId: contactId ? new Types.ObjectId(contactId) : null }
        : {}),
      ...(data.day ? { createdAt: new Date(`${data.day}T10:00:00Z`) } : {}),
    }).catch((error: unknown) => {
      if (!isDuplicateKey(error)) throw error;
    });
  }
  const members: StoredMember[] = [
    {
      userUid: actor.dbUserId,
      ...(actor.userAuthId ? { userAuthId: actor.userAuthId } : {}),
      rights: [...CONTENT_MEMBER_RIGHTS],
      modifiedAt: now,
    },
    ...companyStepMembers(companies, creator, now),
  ];
  await autoApplyStepTemplates({
    submit: { _id: part.id, data: {}, manual: record.manual },
    members,
    actor: null,
    services: service ? [service] : [],
    fromList: { at: data.step ?? "" },
  });
  if (data.step) await setStep(part.id, data.step);
  await emitEvent("submitCreated", {
    submitId: part.id,
    byUserId: actor.dbUserId,
    source: "manual",
  });
  return { after: { facts: projectFacts(record) } };
}

export interface ProjectFacts {
  _id?: unknown;
  title?: string;
  emailAddress?: string;
  manual?: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    address?: string;
    note?: string;
  } | null;
}
/**
 * What a person can change by hand, as one number: taking back sees whether
 * it is still the same, without keeping it a second time.
 */
export const projectFacts = ({
  title,
  emailAddress,
  manual,
}: ProjectFacts): string =>
  createHash("sha256")
    .update(
      JSON.stringify([
        title ?? "",
        emailAddress ?? "",
        manual?.firstName ?? "",
        manual?.lastName ?? "",
        manual?.phone ?? "",
        manual?.address ?? "",
        manual?.note ?? "",
      ])
    )
    .digest("hex");

const manualEntry = (data: NewProject, actor: ImportActor) => ({
  firstName: data.firstName,
  lastName: data.lastName,
  phone: data.phone,
  address: data.address,
  services: [],
  note: data.note,
  source: "other" as const,
  createdBy: {
    userId: actor.userAuthId,
    dbUserId: actor.dbUserId,
    name: actor.name,
  },
});

/** The step the list names, if the Vorlage of the project has it. */
async function setStep(submitId: string, title: string): Promise<void> {
  const steps = await Step.find({ submitId }, "title")
    .sort({ order: 1, _id: 1 })
    .lean<{ _id: Types.ObjectId; title?: string }[]>();
  const step = steps.find((one) => wordKey(one.title ?? "") === wordKey(title));
  if (step) {
    await Submit.updateOne(
      { _id: submitId },
      { $set: { currentStepId: step._id } }
    );
  }
}

// --- Articles ----------------------------------------------------------------

const priceOf = ({ table }: ApplyContext, cents: number) => ({
  cents,
  source: table.name.slice(0, 120) || SOURCE,
  assumed: false,
  asOf: table.options.priceDay,
});

async function createArticle(
  context: ApplyContext,
  part: PartOf<"article", "create">
): Promise<Noted> {
  const { partnerId, number, name, unit, cents } = part.data;
  const { goodsGroup, group } = context.table.options;
  try {
    await Article.create({
      _id: part.id,
      partnerId: partnerId && new Types.ObjectId(partnerId),
      number,
      name,
      goodsGroup,
      group,
      unit,
      roofTypes: [],
      price: priceOf(context, cents),
      earlierPrices: [],
      active: true,
    });
    return {};
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    if (await Article.exists({ _id: part.id })) return {};
    throw new RowError("Diese Artikelnummer gibt es bei dem Händler schon.");
  }
}

async function changePrice(
  context: ApplyContext,
  part: PartOf<"article", "change">,
  entry: { runId: Types.ObjectId; key: string }
): Promise<Noted> {
  const doc = await Article.findById(part.id).lean<ArticleInterface>();
  if (!doc) throw new RowError("Diesen Artikel gibt es nicht mehr.");
  const before = {
    price: doc.price ?? null,
    earlierPrices: doc.earlierPrices ?? [],
  };
  const price = priceOf(context, part.data.cents);
  const next = withPrice(before, price);
  // Done before an interruption: what was before is written down already.
  if (!next) return {};
  await ImportEntry.updateOne(entry, { $set: { before, after: { price } } });
  await Article.updateOne({ _id: doc._id }, { $set: next });
  return {};
}

// --- Appointments, tasks and invoices ----------------------------------------

/** The project of a row; fails if it could not be made. */
function projectOf(ids: Resolver, projectId: string): string {
  const actual = ids.get(projectId);
  if (!actual) throw new RowError("Das Projekt dazu fehlt.");
  return actual;
}

const CONFLICTS: Record<string, string> = {
  SLOT_TAKEN: "Das Montageteam ist an einem der Tage schon verplant.",
  ALREADY_BOOKED: "Das Projekt hat schon einen Termin.",
  ADDRESS_MISSING: "Beim Projekt fehlt die Adresse.",
  SUBMIT_NOT_FOUND: "Das Projekt dazu fehlt.",
};

async function createBooking(
  { run, actor }: ApplyContext,
  part: PartOf<"booking", "create">,
  ids: Resolver
): Promise<Noted> {
  const submitId = projectOf(ids, part.data.projectId);
  if (!(await Booking.exists({ _id: part.id }))) {
    try {
      await takeOverBooking({
        bookingId: part.id,
        submitId,
        teamId: part.data.teamId,
        days: part.data.days,
        createdBy: actor.userAuthId,
        importId: String(run._id),
      });
    } catch (error) {
      const code =
        error instanceof ConflictError ? error.code : (error as Error).message;
      if (!CONFLICTS[code]) throw error;
      throw new RowError(CONFLICTS[code]);
    }
  }
  await emitEvent("bookingCreated", {
    submitId,
    byUserId: actor.dbUserId,
    bookingId: part.id,
  });
  return {};
}

async function createTask(
  { actor }: ApplyContext,
  part: PartOf<"task", "create">,
  ids: Resolver
): Promise<Noted> {
  const { title, note, projectId, personId, due, isDone } = part.data;
  const submitId = projectId ? ids.get(projectId) : null;
  try {
    await Task.create({
      _id: part.id,
      title,
      note,
      submitId,
      assigneeId: personId,
      dueDate: due,
      repeat: null,
      ...taskKeys({ title, note }),
      createdBy: actor.dbUserId,
      ...(isDone
        ? { state: "done", doneAt: new Date(), doneBy: actor.dbUserId }
        : {}),
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  return {};
}

/**
 * With the number and the day it got in the other program. Its tax stands on
 * the original only: here it is one amount that is still to be paid.
 */
async function createInvoice(
  { run, actor, table }: ApplyContext,
  part: PartOf<"invoice", "create">,
  ids: Resolver
): Promise<Noted> {
  const { number, day, due, cents, paidCents, recipient } = part.data;
  const submitId = projectOf(ids, part.data.projectId);
  const by = { kind: "person" as const, userId: actor.dbUserId };
  const released = releaseDraft(
    newDraft(by),
    by,
    false,
    new Date(`${day}T10:00:00Z`)
  );
  if ("error" in released) throw new Error(released.error);
  const content: InvoiceContent = {
    kind: "full",
    title: "Übernommene Rechnung",
    recipient,
    customerType: "private",
    customerUid: "",
    offerNumber: "",
    serviceFrom: null,
    serviceTo: null,
    paymentDays: due ? daysFrom(day, due) : 0,
    intro: "",
    note: "",
    tax: {
      rate: 0,
      reason: "Die Steuer steht auf der ursprünglichen Rechnung.",
    },
    lines: [
      {
        id: "import",
        description: `Rechnungsbetrag laut ${number}`.slice(0, 200),
        detail: "",
        quantity: 1,
        unit: "flat",
        unitCents: cents,
        price: {
          source: table.name.slice(0, 120) || SOURCE,
          assumed: false,
          asOf: day,
        },
      },
    ],
    deductions: [],
  };
  try {
    await Invoice.create({
      _id: part.id,
      submitId,
      importId: run._id,
      number,
      issuedOn: day,
      release: released.release,
      content,
      issuer: null,
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    if (!(await Invoice.exists({ _id: part.id }))) {
      throw new RowError("Diese Rechnungsnummer gibt es schon.");
    }
  }
  if (paidCents > 0) {
    await Payment.updateOne(
      { _id: paymentIdOf(part.id) },
      {
        $setOnInsert: {
          submitId: new Types.ObjectId(submitId),
          invoiceId: new Types.ObjectId(part.id),
          cents: paidCents,
          day,
          source: "import",
          note: "",
          bankKey: null,
          byUserId: actor.userAuthId || actor.dbUserId,
          byName: actor.name,
        },
      },
      { upsert: true }
    );
  }
  await emitEvent("invoiceReleased", {
    submitId,
    byUserId: actor.dbUserId,
    invoiceId: part.id,
  });
  return {};
}

/** So that `dueDay` gives the day of the list again. */
function daysFrom(from: string, to: string): number {
  const days = Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000
  );
  return dueDay(from, days) === to ? Math.max(0, days) : 0;
}
