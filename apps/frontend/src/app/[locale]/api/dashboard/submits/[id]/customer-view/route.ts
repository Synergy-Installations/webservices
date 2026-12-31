import { NextRequest } from "next/server";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import { isDoneStatusLabel } from "@com.synergy/frontend-backend-dashboard/closing/doneLabel";
import {
  canReadSubmit,
  isOfficeStaff,
  readableContentFilter,
} from "@com.synergy/frontend-backend-dashboard/access";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import {
  countUnread,
  placeOf,
  type UnreadMessage,
  unreadSince,
} from "@com.synergy/frontend-backend-dashboard/messages/unread";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import { offersForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { offersOfSubmit } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { readExtraServices } from "@com.synergy/frontend-backend-dashboard/orders/workStore";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { membersById } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { StoredAssignment } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  approvalState,
  customerCompanyOf,
  extraRef,
  offerRef,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { customerView } from "@com.synergy/frontend-backend-dashboard/portal/customerView";
import { activeBookings } from "@com.synergy/frontend-backend-dashboard/scheduling/bookingState";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { loadStepTexts } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { withCurrentStep } from "../../../_currentStep";
import { requireFeature } from "../../../_features";
import { findCustomerId, toObjectId } from "../../../_memberAccounts";
import { roleIn } from "../../../_order";
import {
  failed,
  forbidden,
  notFound,
  openSubmitForWrite,
  type SubmitWriteGate,
} from "../../../_submitWrite";

/** Whose eyes: the customer themselves, for the office as well. */
interface Reader {
  userId: string;
  dbUserId: string;
}

/**
 * The start page of a project for its customer (portal/customerView.ts). The
 * office gets the same as a preview, never more than the customer sees.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, submit, submitId, getEmailAddresses } = gate;
  if (!(await canReadSubmit(ctx, submit, getEmailAddresses))) {
    return forbidden();
  }
  const isPreview = isOfficeStaff(ctx) || ctx.isMontageAdmin;
  if (!isPreview && (await roleIn(gate)) !== "customer") return forbidden();
  const off = await requireFeature("customerView");
  if (off) return off;
  try {
    const project = await Submit.findById(submitId, "currentStepId");
    if (!project) return notFound();
    const customerId = await findCustomerId(submit.emailAddress);
    const link = await customerCompanyOf(submitId);
    const reader = isPreview
      ? await readerOf(customerId)
      : { userId: ctx.userId, dbUserId: ctx.dbUserId };

    const [show, { currentStep }, { textOf }] = await Promise.all([
      featureConfig("customerView"),
      withCurrentStep(project),
      loadStepTexts(),
    ]);
    const step = currentStep?.title?.trim() ?? "";
    const [offers, extras, unread, appointment, contact, documents, messages] =
      await Promise.all([
        show.showNeeds ? openOffersFor(submitId, link, reader) : [],
        show.showNeeds ? openExtrasFor(submitId, link, reader) : [],
        show.showNeeds ? unreadFor(submitId, reader) : 0,
        show.showAppointment ? nextAppointment(submitId) : null,
        contactOf(gate),
        show.showDocuments ? contentOf(Vault, submitId, reader) : [],
        show.showMessages ? contentOf(Chat, submitId, reader) : [],
      ]);
    return json({
      success: true,
      data: customerView(show, {
        isPreview,
        step,
        isDone: !!step && isDoneStatusLabel(step),
        text: textOf(step),
        offers,
        extras,
        unread,
        appointment,
        contact,
        documents,
        messages,
      }),
    });
  } catch (error) {
    return failed(error);
  }
}

async function readerOf(customerId: string | null): Promise<Reader> {
  const user = customerId
    ? await User.findById(customerId, "createdUserAuthId").lean<{
        createdUserAuthId?: string | null;
      }>()
    : null;
  return { userId: user?.createdUserAuthId ?? "", dbUserId: customerId ?? "" };
}

async function openOffersFor(
  submitId: string,
  link: StoredAssignment | null,
  { dbUserId }: Reader
) {
  if (!(await isFeatureOn("offers"))) return [];
  const [offers, acceptOnline] = await Promise.all([
    offersOfSubmit(submitId),
    isFeatureOn("offerAcceptOnline"),
  ]);
  return offersForCustomer(offers, { acceptOnline }).offers.flatMap((offer) =>
    offer.canAnswer
      ? [
          {
            title: offer.title || `Angebot ${offer.number ?? ""}`.trim(),
            ...approvalState(
              link,
              offerRef(offer._id, offer.version),
              dbUserId
            ),
          },
        ]
      : []
  );
}

async function openExtrasFor(
  submitId: string,
  link: StoredAssignment | null,
  { dbUserId }: Reader
) {
  if (!(await isFeatureOn("extraServices"))) return [];
  return (await readExtraServices(submitId))
    .filter(({ sharedAt, confirmed }) => sharedAt && !confirmed)
    .map((service) => approvalState(link, extraRef(service), dbUserId));
}

async function unreadFor(submitId: string, reader: Reader): Promise<number> {
  if (!reader.dbUserId || !(await isFeatureOn("unreadMessages"))) return 0;
  const messages = await Message.find(
    {
      submitId: toObjectId(submitId),
      createdAt: { $gt: unreadSince(new Date()) },
      sentByUserId: { $ne: reader.dbUserId },
      deletedAt: null,
      stepId: null,
    },
    "submitId stepId chatId createdAt"
  ).lean<UnreadMessage[]>();
  const places = Array.from(new Set(messages.map(placeOf)));
  if (!places.length) return 0;
  const [reads, readable] = await Promise.all([
    MessageRead.find(
      { dbUserId: reader.dbUserId, placeId: { $in: places } },
      "placeId readAt"
    ).lean<{ placeId: unknown; readAt: Date }[]>(),
    contentOf(Chat, submitId, reader),
  ]);
  const counts = countUnread(
    messages,
    reads,
    new Set(readable.map(({ id }) => id))
  );
  return counts[submitId]?.chats ?? 0;
}

async function nextAppointment(submitId: string) {
  const booking = await Booking.findOne(
    {
      inquiryId: submitId,
      endDate: { $gte: todayInVienna() },
      ...activeBookings(),
    },
    "startDate endDate status"
  ).lean<{ startDate: string; endDate: string; status: string }>();
  return booking
    ? {
        from: booking.startDate,
        to: booking.endDate,
        isReserved: booking.status === "reserved",
      }
    : null;
}

/** Whoever manages the project for the company, with the company's numbers. */
async function contactOf({ submit }: SubmitWriteGate) {
  const managers = (submit.members ?? []).filter((member) =>
    member.rights?.includes("assignRights")
  );
  const [own, identity, letterhead] = await Promise.all([
    membersById(managers.map(({ userUid }) => userUid)),
    companyIdentity(),
    loadCompany(),
  ]);
  const manager = managers.find(({ userUid }) => own.has(String(userUid)));
  const person = manager
    ? await User.findById(manager.userUid, "firstName lastName").lean()
    : null;
  return {
    person: person ? personLabel(person as never) : "",
    company: identity.name,
    phone: letterhead.phone,
    email: letterhead.email || identity.office || "",
  };
}

async function contentOf(
  model: typeof Vault | typeof Chat,
  submitId: string,
  reader: Reader
): Promise<{ id: string; title: string }[]> {
  const found = await (model as any)
    .find(
      {
        submitId,
        stepId: null,
        ...readableContentFilter(reader, toObjectId),
      },
      "title"
    )
    .sort({ order: 1 })
    .lean();
  return found.map((entry: { _id: unknown; title?: string }) => ({
    id: String(entry._id),
    title: entry.title?.trim() || "Ohne Namen",
  }));
}

export const GET = projectRoute(handleGet);
