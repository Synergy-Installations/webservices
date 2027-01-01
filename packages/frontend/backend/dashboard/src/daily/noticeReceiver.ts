/** Turns what happens (platform/events.ts) into „Mitteilungen“. Server only. */
import {
  canSeePrices,
  hasAnyRight,
  isOfficeStaff,
  type MemberAccessShape,
} from "../auth/access";
import { messageRecipientIds } from "../auth/participants";
import BookingModel from "../db/models/booking";
import InvoiceModel from "../db/models/invoice";
import OfferModel from "../db/models/offer";
import ProjectRequestModel from "../db/models/projectRequest";
import StepModel from "../db/models/step";
import SubmitModel from "../db/models/submit";
import VaultModel from "../db/models/vault";
import { listMembers, membersOfTeams } from "../platform/companyMembers";
import type { EventName, PlatformEvent } from "../platform/eventNames";
import { formatDay } from "../platform/inputs";
import type { NoticeText } from "./notices";
import { announce } from "./notify";

type Event<N extends EventName> = Extract<PlatformEvent, { name: N }>;
interface News {
  notice: Omit<NoticeText, "submitId">;
  to: readonly string[];
  /**
   * People who are told although they may not open the Anfrage: a
   * Montageteam sees its appointments in the calendar. They get no name.
   */
  outside?: readonly string[];
  /** Montagetermine: push/bookingNotices.ts tells the phones, and exactly. */
  withoutPhones?: true;
}

const membersOfSubmit = async (
  submitId: string
): Promise<MemberAccessShape[]> =>
  (
    await SubmitModel.findById(submitId, "members").lean<{
      members?: MemberAccessShape[];
    }>()
  )?.members ?? [];

/** The people of the office who may open this Anfrage. */
export async function officeOf(
  submitId: string | null,
  { seesPrices = false } = {}
): Promise<string[]> {
  const [people, members] = await Promise.all([
    listMembers(),
    submitId ? membersOfSubmit(submitId) : [],
  ]);
  const readers = new Set(
    members
      .filter(({ rights }) => rights?.includes("read"))
      .map(({ userUid }) => String(userUid))
  );
  return people
    .filter(
      (person) =>
        (seesPrices ? canSeePrices(person) : isOfficeStaff(person)) &&
        (hasAnyRight(person.accessRights, ["all:*", "all:submits"]) ||
          (submitId !== null && readers.has(person.userId)))
    )
    .map(({ userId }) => userId);
}

const projectPath = (submitId: string, rest = "") =>
  `/dashboard/submits/${submitId}${rest}`;

async function offerNews(
  { submitId, offerId }: Event<"offerAccepted" | "offerDeclined">,
  answer: string
): Promise<News | null> {
  const offer = await OfferModel.findOne(
    { _id: offerId, submitId },
    "number"
  ).lean<{ number?: string }>();
  return (
    offer && {
      notice: {
        occasion: "offerAnswer",
        text: `Angebot ${offer.number ?? ""} ${answer}`.replace(/ {2,}/g, " "),
        path: projectPath(submitId, "/angebot"),
        key: `offer:${offerId}`,
      },
      to: await officeOf(submitId, { seesPrices: true }),
    }
  );
}

async function invoiceNews(
  { submitId, invoiceId }: Event<"invoiceReleased" | "invoicePaid">,
  what: string
): Promise<News | null> {
  const invoice = await InvoiceModel.findOne(
    { _id: invoiceId, submitId },
    "number"
  ).lean<{ number?: string | null }>();
  return (
    invoice && {
      notice: {
        occasion: "invoice",
        text: `Rechnung ${invoice.number ?? ""} ${what}`.replace(/ {2,}/g, " "),
        path: projectPath(submitId, "/abschluss"),
        key: `invoice:${invoiceId}`,
      },
      to: await officeOf(submitId, { seesPrices: true }),
    }
  );
}

async function bookingNews(
  { submitId, bookingId }: { submitId: string; bookingId: string },
  what: (day: string) => string,
  previousId?: string
): Promise<News | null> {
  const [booking, previous] = await Promise.all(
    [bookingId, previousId].map((id) =>
      id
        ? BookingModel.findOne(
            { _id: id, inquiryId: submitId },
            "teamIds startDate"
          ).lean<{
            teamIds?: unknown[];
            startDate: string;
          }>()
        : null
    )
  );
  if (!booking) return null;
  const teamIds = [...(booking.teamIds ?? []), ...(previous?.teamIds ?? [])];
  const [crew, office] = await Promise.all([
    membersOfTeams(teamIds),
    officeOf(submitId),
  ]);
  return {
    notice: {
      occasion: "booking",
      text: what(formatDay(booking.startDate)),
      path: "/dashboard/montagekalender",
      key: `booking:${submitId}`,
    },
    to: office,
    outside: crew
      .map(({ userId }) => userId)
      .filter((userId) => !office.includes(userId)),
    withoutPhones: true,
  };
}

/** What a kind of event says, and to whom. Null: nothing to tell. */
const NEWS: {
  [N in EventName]?: (event: Event<N>) => Promise<News | null>;
} = {
  submitCreated: async ({ submitId }) => ({
    notice: {
      occasion: "submitCreated",
      text: "Neue Anfrage",
      path: projectPath(submitId),
      key: `submit:${submitId}`,
    },
    to: await officeOf(null),
  }),
  stepChanged: async ({ submitId, stepId }) => {
    const step = await StepModel.findOne(
      { _id: stepId, submitId },
      "title assigneeId"
    ).lean<{ title?: string; assigneeId?: unknown }>();
    return step?.assigneeId
      ? {
          notice: {
            occasion: "myTurn",
            text: `Jetzt ist „${step.title?.trim() || "Ihr Schritt"}“ an der Reihe`,
            path: projectPath(submitId, `/steps/${stepId}/general`),
            about: stepId,
            key: `turn:${stepId}`,
          },
          to: [String(step.assigneeId)],
        }
      : null;
  },
  fileAdded: async ({ submitId, vaultId, byUserId }) => {
    const vault = await VaultModel.findOne(
      { _id: vaultId, submitId },
      "title visibility members"
    ).lean<{
      title?: string;
      visibility?: string;
      members?: MemberAccessShape[];
    }>();
    return (
      vault && {
        notice: {
          occasion: "file",
          text: `Neue Dateien in „${vault.title?.trim() || "Ordner"}“`,
          path: projectPath(submitId, `/vaults/${vaultId}`),
          key: `file:${vaultId}`,
        },
        to: messageRecipientIds({
          content: vault,
          submitMembers: await membersOfSubmit(submitId),
          senderDbUserId: byUserId,
        }),
      }
    );
  },
  offerAccepted: (event) => offerNews(event, "angenommen"),
  offerDeclined: (event) => offerNews(event, "abgelehnt"),
  bookingCreated: (event) =>
    bookingNews(event, (day) => `Neuer Montagetermin am ${day}`),
  bookingMoved: (event) =>
    bookingNews(
      event,
      (day) => `Montagetermin verschoben auf ${day}`,
      event.previousId
    ),
  bookingCancelled: (event) =>
    bookingNews(event, (day) => `Montagetermin am ${day} abgesagt`),
  requestAnswered: async ({ submitId, requestId }) => {
    const request = await ProjectRequestModel.findOne(
      { _id: requestId, submitId },
      "title"
    ).lean<{ title: string }>();
    return (
      request && {
        notice: {
          occasion: "requestAnswer",
          text: `Ist da: „${request.title}“`,
          path: projectPath(submitId, `?anforderung=${requestId}`),
          key: `requestAnswer:${requestId}`,
        },
        to: await officeOf(submitId),
      }
    );
  },
  invoiceReleased: (event) => invoiceNews(event, "freigegeben"),
  invoicePaid: (event) => invoiceNews(event, "bezahlt"),
};

export const NOTICE_EVENTS = Object.keys(NEWS) as EventName[];

export async function receiveNotice(event: PlatformEvent): Promise<void> {
  if (event.viaImport) return;
  const make = NEWS[event.name] as
    | ((event: PlatformEvent) => Promise<News | null>)
    | undefined;
  const news = await make?.(event);
  if (!news) return;
  // Nobody is told what they did themselves.
  const others = (people: readonly string[]) =>
    people.filter((userId) => userId !== event.byUserId);
  const { withoutPhones } = news;
  await announce({
    withoutPhones,
    notices: [{ ...news.notice, submitId: event.submitId }],
    to: others(news.to),
  });
  await announce({
    withoutPhones,
    notices: [{ ...news.notice, submitId: null }],
    to: others(news.outside ?? []),
  });
}
