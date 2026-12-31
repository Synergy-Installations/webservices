/**
 * Invoices between a Subfirma and the company it worked for. Server only.
 *
 * The Subfirma writes in its own company, with the invoices every company
 * has; instead of a project they carry the id of the job. What arrives at
 * the other side is a copy there (db/models/incomingInvoice.ts).
 */
import { Types } from "mongoose";
import type { AccessContext } from "../auth/access";
import {
  dueDay,
  type Invoice,
  isIssued,
  openDeductions,
} from "../closing/invoice";
import {
  createInvoice,
  invoicesOfSubmit,
  releaseInvoice,
} from "../closing/invoiceStore";
import IncomingInvoice, {
  type IncomingInvoiceInterface,
} from "../db/models/incomingInvoice";
import { dbConnect } from "../db/utils/mongodb";
import { personHours } from "../orders/workTime";
import { readExtraServices, readWorkTimes } from "../orders/workStore";
import { recordChanges } from "../platform/auditStore";
import { findCompany } from "../platform/companies";
import { runAsCompany } from "../platform/companyContext";
import { membersById } from "../platform/companyMembers";
import { loadCompany } from "../platform/companyStore";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { personAuthor } from "../platform/release";
import { GuestProblem, type StoredAssignment } from "./assignmentStore";
import { ASSIGNMENT_LIMITS, type AssignmentSide } from "./guestRules";
import { atOwner } from "./guestJobs";
import {
  INCOMING_STATES,
  type IncomingAction,
  incomingStep,
  settlementDraft,
  type SettlementKind,
} from "./settlement";

type Actor = Pick<AccessContext, "userId" | "dbUserId">;
export type StoredIncoming = IncomingInvoiceInterface;

/** Whoever did a job may bill it, also after it is over. */
export const mayBeBilled = (job: StoredAssignment): boolean =>
  job.kind !== "customer" && !!job.acceptedAt && !!job.guestCompanyId;

/** Does the other company take invoices here? */
export const takesInvoices = (
  job: Pick<StoredAssignment, "tenantId">
): Promise<boolean> =>
  runAsCompany(
    job.tenantId,
    async () =>
      (await findCompany(job.tenantId))?.state === "active" &&
      (await isFeatureOn("settlements"))
  );

/* In the Subfirma ---------------------------------------------------- */

/** Everything it wrote for this job, the newest first. */
export const invoicesOfJob = (job: StoredAssignment): Promise<Invoice[]> =>
  invoicesOfSubmit(String(job._id));

/** What arrived of it, by the id of the invoice. */
export async function arrivedOf(
  job: StoredAssignment
): Promise<Map<string, StoredIncoming>> {
  const found = await atOwner(job, () =>
    IncomingInvoice.find({
      assignmentId: job._id,
      guestCompanyId: job.guestCompanyId,
    }).lean<StoredIncoming[]>()
  );
  return new Map(found.map((entry) => [entry.invoiceId, entry]));
}

/**
 * What became of the invoices of many jobs, by the id of the invoice: once
 * for each company that gave them.
 */
export async function arrivedOfAll(
  jobs: readonly StoredAssignment[]
): Promise<Map<string, Pick<StoredIncoming, "state" | "paidOn">>> {
  const byOwner = new Map<string, StoredAssignment[]>();
  for (const job of jobs.filter(mayBeBilled)) {
    byOwner.set(job.tenantId, [...(byOwner.get(job.tenantId) ?? []), job]);
  }
  const arrived = new Map<string, StoredIncoming>();
  for (const own of Array.from(byOwner.values())) {
    const found = await atOwner(own[0], () =>
      IncomingInvoice.find(
        {
          guestCompanyId: own[0].guestCompanyId,
          assignmentId: { $in: own.map(({ _id }) => _id) },
        },
        "invoiceId state paidOn"
      ).lean<StoredIncoming[]>()
    );
    for (const entry of found) arrived.set(entry.invoiceId, entry);
  }
  return arrived;
}

/**
 * A draft out of what the own people wrote down and what was agreed. Only
 * their entries, and never what the other company charges for them.
 */
export async function startInvoice(
  job: StoredAssignment,
  kind: SettlementKind,
  actor: Actor
): Promise<Invoice> {
  const [before, { paymentDays }] = await Promise.all([
    invoicesOfJob(job),
    featureConfig("invoiceDrafts"),
  ]);
  const work = await atOwner(job, async () => {
    const [times, extras, company, summary] = await Promise.all([
      readWorkTimes(String(job.submitId)),
      readExtraServices(String(job.submitId)),
      loadCompany(),
      findCompany(job.tenantId),
    ]);
    return {
      times,
      extras: extras.filter(({ state }) => state === "checked"),
      company: { ...company, name: company.name || summary?.name || "" },
    };
  });
  const writers = [...work.times, ...work.extras].map(
    ({ createdBy }) => createdBy
  );
  const own = new Set([
    ...Array.from((await membersById(writers)).keys()),
    ...job.people.map(({ userId }) => String(userId)),
  ]);
  const { company } = work;
  const today = todayInVienna();
  const content = settlementDraft(
    kind,
    {
      scope: job.scope,
      from: job.from,
      to: job.to,
      amountCents: job.amountCents ?? null,
      agreedOn: todayInVienna(new Date(job.acceptedAt ?? Date.now())),
      hours: work.times
        .filter(({ createdBy }) => own.has(createdBy))
        .map((time) => ({ day: time.day, hours: personHours(time) })),
      extras: work.extras
        .filter(({ createdBy }) => own.has(createdBy))
        .map((extra) => ({
          id: extra._id,
          day: extra.day,
          what: extra.what,
          hours: extra.hours * extra.persons,
        })),
      recipient: [
        company.name,
        company.street,
        [company.postalCode, company.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join("\n"),
      customerUid: company.uid,
      paymentDays,
    },
    openDeductions(before),
    today
  );
  return createInvoice(String(job._id), content, personAuthor(actor), {
    isForJob: true,
  });
}

/** Gives it its number and brings it to the other company. */
export async function sendInvoice(
  job: StoredAssignment,
  invoiceId: string,
  revision: number,
  actor: Actor
): Promise<Invoice> {
  if (!(await takesInvoices(job))) throw new GuestProblem("NO_SETTLEMENTS");
  const [issuer, { numberPrefix }] = await Promise.all([
    loadCompany(),
    featureConfig("invoiceDrafts"),
  ]);
  const { invoice } = await releaseInvoice(
    { submitId: String(job._id), invoiceId },
    revision,
    {
      by: personAuthor(actor),
      issuer,
      prefix: numberPrefix,
      needsSecondPerson: false,
      isForJob: true,
    }
  );
  await deliverInvoice(job, invoice, actor);
  return invoice;
}

/** Once, however often it is asked for. */
export async function deliverInvoice(
  job: StoredAssignment,
  invoice: Invoice,
  actor: Actor
): Promise<void> {
  if (!isIssued(invoice) || !invoice.number || !invoice.issuedOn) {
    throw new GuestProblem("INVOICE_CHANGED");
  }
  const { number, issuedOn, content } = invoice;
  await atOwner(job, async () => {
    const { upsertedId } = await IncomingInvoice.updateOne(
      { invoiceId: invoice._id },
      {
        $setOnInsert: {
          submitId: job.submitId,
          assignmentId: job._id,
          guestCompanyId: job.guestCompanyId,
          number,
          issuedOn,
          dueOn: dueDay(issuedOn, content.paymentDays),
          // Where a price is from is nobody's business but the writer's.
          content: {
            ...content,
            lines: content.lines.map((line) => ({ ...line, price: null })),
          },
          issuer: invoice.issuer,
          state: "received",
          notes: [],
          paidOn: null,
          cancelledBy: null,
        },
      },
      { upsert: true }
    );
    if (!upsertedId) return;
    await recordIncoming(
      {
        _id: upsertedId,
        submitId: job.submitId,
        number,
        issuer: invoice.issuer,
      },
      actor,
      null,
      INCOMING_STATES.received.name
    );
  });
}

/* At both sides ------------------------------------------------------ */

const recordIncoming = (
  entry: Pick<StoredIncoming, "submitId" | "number"> & {
    _id: unknown;
    issuer: Pick<StoredIncoming["issuer"], "name"> | null;
  },
  actor: Actor,
  before: string | null,
  after: string
): Promise<void> =>
  recordChanges(
    actor,
    {
      entityType: "invoice",
      entityId: String(entry._id),
      submitId: String(entry.submitId),
    },
    before === null ? "create" : "update",
    "release",
    [{ key: "Eingangsrechnung", before, after }],
    `${entry.issuer?.name ?? ""} ${entry.number}`.trim()
  );

/**
 * Moves an incoming invoice on. In the company it arrived at; `filter` says
 * which one it is. Refused if somebody was faster.
 */
export async function moveIncoming(
  filter: Record<string, unknown>,
  action: IncomingAction,
  side: AssignmentSide,
  actor: Actor,
  more: { text?: string; paidOn?: string; cancelledBy?: string } = {}
): Promise<StoredIncoming> {
  await dbConnect();
  const step = incomingStep(action);
  const before = await IncomingInvoice.findOne(filter).lean<StoredIncoming>();
  if (!before || step.side !== side) {
    throw new GuestProblem("INVOICE_CHANGED");
  }
  if (more.text && before.notes.length >= ASSIGNMENT_LIMITS.notes) {
    throw new GuestProblem("TOO_MANY_NOTES");
  }
  const after = await IncomingInvoice.findOneAndUpdate(
    { ...filter, state: { $in: [...step.from] } },
    {
      $set: {
        state: step.to,
        ...(more.paidOn ? { paidOn: more.paidOn } : {}),
        ...(more.cancelledBy ? { cancelledBy: more.cancelledBy } : {}),
      },
      ...(more.text
        ? {
            $push: {
              notes: {
                side,
                text: more.text,
                at: new Date(),
                byUserId: new Types.ObjectId(actor.dbUserId),
              },
            },
          }
        : {}),
    },
    { new: true }
  ).lean<StoredIncoming>();
  if (!after) throw new GuestProblem("INVOICE_CHANGED");
  await recordIncoming(
    after,
    actor,
    INCOMING_STATES[before.state].name,
    INCOMING_STATES[after.state].name
  );
  return after;
}

export async function listIncoming(): Promise<StoredIncoming[]> {
  await dbConnect();
  return IncomingInvoice.find({})
    .sort({ createdAt: -1 })
    .limit(500)
    .lean<StoredIncoming[]>();
}

/** The paper, as an invoice of the company that wrote it. */
export const paperOf = (entry: StoredIncoming): Invoice => ({
  _id: entry.invoiceId,
  submitId: String(entry.assignmentId),
  number: entry.number,
  issuedOn: entry.issuedOn,
  release: {
    state: "released",
    version: 1,
    writtenBy: [],
    released: null,
    sent: null,
    withdrawn: null,
  },
  content: entry.content,
  issuer: entry.issuer,
  cancels: null,
  cancelledBy: null,
  pdf: null,
  revision: 0,
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
});
