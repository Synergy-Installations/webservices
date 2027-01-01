import { NextRequest } from "next/server";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import {
  canReadSubmit,
  isOfficeStaff,
  readableContentFilter,
} from "@com.synergy/frontend-backend-dashboard/access";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import {
  countUnread,
  placeOf,
  type UnreadMessage,
  unreadSince,
} from "@com.synergy/frontend-backend-dashboard/messages/unread";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { membersById } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import type {
  FeatureConfig,
  FeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { StoredAssignment } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { customerCompanyOf } from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { activeBookings } from "@com.synergy/frontend-backend-dashboard/scheduling/bookingState";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { openExtrasFor, openOffersFor } from "./_customerNeeds";
import { requireFeature } from "./_features";
import { findCustomerId, toObjectId } from "./_memberAccounts";
import { roleIn } from "./_order";
import {
  forbidden,
  openSubmitForWrite,
  type SubmitWriteGate,
} from "./_submitWrite";

/** What both pages for customers show: customer-view and progress. */

/** Whose eyes: the customer themselves, for the office as well. */
export interface Reader {
  userId: string;
  dbUserId: string;
}

export interface CustomerPage {
  gate: SubmitWriteGate;
  /** Somebody of the office looks at what the customer sees. */
  isPreview: boolean;
  reader: Reader;
  /** The company that is the customer, if it is one. */
  link: StoredAssignment | null;
}

/** The customer of the project, or the office as a preview. Nobody else. */
export async function openCustomerPage(
  req: NextRequest,
  submitId: string,
  feature: FeatureKey
): Promise<CustomerPage | { error: Response }> {
  const gate = await openSubmitForWrite(req, submitId);
  if ("error" in gate) return gate;
  const { ctx, submit, getEmailAddresses } = gate;
  if (!(await canReadSubmit(ctx, submit, getEmailAddresses))) {
    return { error: forbidden() };
  }
  const isPreview = isOfficeStaff(ctx) || ctx.isMontageAdmin;
  if (!isPreview && (await roleIn(gate)) !== "customer") {
    return { error: forbidden() };
  }
  const off = await requireFeature(feature);
  if (off) return { error: off };
  return {
    gate,
    isPreview,
    reader: isPreview
      ? await readerOf(await findCustomerId(submit.emailAddress))
      : { userId: ctx.userId, dbUserId: ctx.dbUserId },
    link: await customerCompanyOf(gate.submitId),
  };
}

/** What the company switched off is not even read. */
export async function partsFor(
  { gate, reader, link }: CustomerPage,
  show: FeatureConfig<"customerView">
) {
  const { submitId } = gate;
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
  return { offers, extras, unread, appointment, contact, documents, messages };
}

export async function servicesOfStep(stepId: unknown): Promise<string[]> {
  const step = stepId
    ? await Step.findById(stepId, "serviceKeys").lean<{
        serviceKeys?: string[];
      }>()
    : null;
  return step?.serviceKeys ?? [];
}

async function readerOf(customerId: string | null): Promise<Reader> {
  const user = customerId
    ? await User.findById(customerId, "createdUserAuthId").lean<{
        createdUserAuthId?: string | null;
      }>()
    : null;
  return { userId: user?.createdUserAuthId ?? "", dbUserId: customerId ?? "" };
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

export async function contentOf(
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
    title: entry.title?.trim() || say("Ohne Namen"),
  }));
}
