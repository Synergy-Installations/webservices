/** „Wartet auf Sie“ out of the database. Server only, reads only. */
import {
  type AccessContext,
  canManageOrder,
  canRelease,
  canSeePrices,
  isOfficeStaff,
  type MemberAccessShape,
} from "../auth/access";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import { invoiceName } from "../closing/invoice";
import { toInvoice } from "../closing/invoiceStore";
import { LETTERS } from "../closing/payments";
import { paymentRows } from "../closing/paymentStore";
import BookingModel, { type BookingInterface } from "../db/models/booking";
import ExtraServiceModel, {
  type ExtraServiceInterface,
} from "../db/models/extraService";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import OfferModel, { type OfferInterface } from "../db/models/offer";
import ProjectRequestModel, {
  type ProjectRequestInterface,
} from "../db/models/projectRequest";
import SubmitModel, { NOT_SAMPLE } from "../db/models/submit";
import { dbConnect } from "../db/utils/mongodb";
import { offerName } from "../offers/offer";
import { toOffer } from "../offers/offerStore";
import type { FeatureKey } from "../platform/features";
import { isFeatureOn } from "../platform/featureStore";
import { formatDay, todayInVienna } from "../platform/inputs";
import { formatCents } from "../platform/money";
import { activeBookings } from "../scheduling/bookingState";
import {
  oneLine,
  sortWaiting,
  WAITING_LIMIT,
  type WaitingEntry,
} from "./waiting";
import { say } from "../language/serverLanguage";

interface Project {
  _id: unknown;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  members?: MemberAccessShape[];
}

const iso = (at: Date | string | undefined): string =>
  at ? new Date(at).toISOString() : "";

/**
 * In the company of the frame, and only in the Anfragen the person may read.
 * Offers and invoices only for who may release them.
 */
export async function waitingFor(
  ctx: AccessContext,
  /** Mongo filter for the Anfragen the person may read; {}: all. */
  readable: Record<string, unknown>
): Promise<WaitingEntry[]> {
  await dbConnect();
  const seesAll = !Object.keys(readable).length;
  const inReadable = seesAll
    ? {}
    : { submitId: { $in: await SubmitModel.distinct("_id", readable) } };
  const releases = canRelease(ctx) && canSeePrices(ctx);
  const when = async <T>(
    allowed: boolean,
    feature: FeatureKey,
    read: () => Promise<T[]>
  ): Promise<T[]> => (allowed && (await isFeatureOn(feature)) ? read() : []);

  const [bookings, extras, offers, invoices, payments, answered] =
    await Promise.all([
      when(
        ctx.isMontageAdmin || !!ctx.montageTeamId,
        "teamConfirmation",
        async () =>
          BookingModel.find({
            ...activeBookings(),
            endDate: { $gte: todayInVienna() },
            teamResponses: {
              $elemMatch: ctx.isMontageAdmin
                ? { status: "declined" }
                : { status: "pending", teamId: ctx.montageTeamId },
            },
          })
            .sort({ startDate: 1 })
            .limit(WAITING_LIMIT)
            .lean<BookingInterface[]>()
      ),
      when(true, "extraServices", async () =>
        ExtraServiceModel.find({
          ...inReadable,
          $or: [
            { state: "open", sharedAt: null },
            { state: "returned", createdBy: ctx.dbUserId },
          ],
        })
          .sort({ createdAt: 1 })
          .limit(200)
          .lean<ExtraServiceInterface[]>()
      ),
      when(releases, "offers", async () =>
        OfferModel.find({ ...inReadable, "release.state": "draft" })
          .sort({ updatedAt: -1 })
          .limit(WAITING_LIMIT)
          .lean<OfferInterface[]>()
      ),
      when(releases, "invoiceDrafts", async () =>
        InvoiceModel.find({
          ...inReadable,
          "release.state": "draft",
          // Those are at „Aufträge“.
          isForJob: { $ne: true },
        })
          .sort({ updatedAt: -1 })
          .limit(WAITING_LIMIT)
          .lean<InvoiceInterface[]>()
      ),
      when(releases, "paymentTracking", async () =>
        (await paymentRows(ctx, readable, { onlyOpen: true })).filter(
          ({ balance, next }) => balance.state === "overdue" && next?.isDue
        )
      ),
      when(isOfficeStaff(ctx), "customerRequests", async () =>
        ProjectRequestModel.find(
          { ...inReadable, state: "answered" },
          "submitId title updatedAt"
        )
          .sort({ updatedAt: 1 })
          .limit(200)
          .lean<ProjectRequestInterface[]>()
      ),
    ]);

  const ids = [
    ...bookings.map(({ inquiryId }) => inquiryId),
    ...[...extras, ...offers, ...invoices, ...answered].map(
      ({ submitId }) => submitId
    ),
  ];
  const projects = ids.length
    ? await SubmitModel.find(
        { _id: { $in: ids }, ...NOT_SAMPLE },
        `${SUBMIT_HEADING_FIELDS} members`
      ).lean<Project[]>()
    : [];
  const byId = new Map(
    projects.map((project) => [String(project._id), project])
  );
  const entries: WaitingEntry[] = [];
  const add = (
    {
      kind,
      id,
      submitId,
    }: { kind: WaitingEntry["kind"]; id: unknown; submitId: unknown },
    entry: Pick<WaitingEntry, "detail" | "path" | "since">,
    /** What the booking itself says; not everybody may read its Anfrage. */
    title?: string
  ) => {
    const project = byId.get(String(submitId));
    if (!project && !title) return;
    entries.push({
      key: `${kind}:${id}`,
      kind,
      title: title ?? submitHeading(project!),
      ...entry,
    });
  };

  for (const booking of bookings) {
    const kind = ctx.isMontageAdmin ? "teamDeclined" : "teamAnswer";
    const { _id: id, inquiryId: submitId } = booking;
    const day = formatDay(booking.startDate);
    add(
      { kind, id, submitId },
      {
        detail:
          booking.endDate === booking.startDate
            ? day
            : say(`${day} bis ${formatDay(booking.endDate)}`),
        path: ctx.isMontageAdmin
          ? `/dashboard/submits/${submitId}/montagekalender`
          : "/dashboard/montagekalender",
        since: iso(booking.createdAt),
      },
      booking.customerName || say("Montage")
    );
  }
  for (const extra of extras) {
    const project = byId.get(String(extra.submitId));
    const isMine = extra.state === "returned";
    if (!project || !(isMine || canManageOrder(ctx, project))) continue;
    add(
      {
        kind: isMine ? "extraReturned" : "extraCheck",
        id: extra._id,
        submitId: extra.submitId,
      },
      {
        detail: oneLine(isMine ? extra.reason || extra.what : extra.what),
        path: `/dashboard/submits/${extra.submitId}/vor-ort`,
        since: iso(extra.updatedAt),
      }
    );
  }
  for (const request of answered) {
    const project = byId.get(String(request.submitId));
    if (!project || !canManageOrder(ctx, project)) continue;
    add(
      {
        kind: "requestCheck",
        id: request._id,
        submitId: request.submitId,
      },
      {
        detail: oneLine(request.title),
        path: `/dashboard/submits/${request.submitId}?anforderung=${request._id}`,
        since: iso(request.updatedAt),
      }
    );
  }
  for (const doc of offers) {
    const offer = toOffer(doc);
    // An empty draft waits for whoever writes it.
    if (!offer.content.lines?.length) continue;
    add(
      { kind: "offerRelease", id: offer._id, submitId: offer.submitId },
      {
        detail: say(offerName(offer)),
        path: `/dashboard/submits/${offer.submitId}/angebot`,
        since: iso(offer.updatedAt),
      }
    );
  }
  for (const doc of invoices) {
    const invoice = toInvoice(doc);
    add(
      { kind: "invoiceRelease", id: invoice._id, submitId: invoice.submitId },
      {
        detail: invoiceName(invoice, say),
        path: `/dashboard/submits/${invoice.submitId}/abschluss`,
        since: iso(invoice.updatedAt),
      }
    );
  }
  for (const {
    submitId,
    invoiceId,
    number,
    balance,
    next,
    project,
  } of payments) {
    add(
      { kind: "paymentReminder", id: invoiceId, submitId },
      {
        detail: say(
          `${LETTERS[next!.kind]} zu ${number}, offen ${formatCents(balance.openCents)}`
        ),
        path: `/dashboard/submits/${submitId}/abschluss?rechnung=${invoiceId}`,
        since: `${next!.from}T00:00:00.000Z`,
      },
      project
    );
  }
  return sortWaiting(entries).slice(0, WAITING_LIMIT);
}
