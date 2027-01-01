/**
 * Everything the assistant of an „Ablauf“ gets to know: this one project,
 * and of it only what the office as a whole may read. Server only.
 */
import { descriptionText, shorten } from "../assistant/dashboard/shape";
import { submitHeading } from "../auth/invitations";
import {
  type CustomField,
  readValue,
  valueText,
} from "../builder/customFields";
import { loadValues } from "../builder/customValueStore";
import { loadSetup } from "../builder/setupStore";
import Booking from "../db/models/booking";
import Chat from "../db/models/chat";
import Message from "../db/models/message";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import { answersText } from "../documents/answersText";
import { isFeatureOn } from "../platform/featureStore";
import { findCustomerId } from "../portal/customerAccount";
import { REQUEST_STATES } from "../requests/request";
import { missingFor } from "../requests/missing";
import { requestsOf } from "../requests/requestStore";
import type { RequestSuggestion } from "../requests/suggestions";
import { activeBookings } from "../scheduling/bookingState";
import { servicesOf } from "../services/ofProject";
import { manualEntryOf } from "../submits/manualSubmit";
import { foldersOf, type ProjectFile, type ProjectFolder } from "./folders";
import { peopleOfProject, type ProjectPerson } from "./people";
import type { MemberAccessShape } from "../auth/access";

const MAX_ANSWERS = 8_000;
const MAX_MESSAGES = 30;
const MAX_FILES = 60;

export interface ProjectBrief {
  /** As Claude reads it. */
  data: Record<string, unknown>;
  missing: RequestSuggestion[];
  fields: CustomField[];
  values: Record<string, unknown>;
  people: ProjectPerson[];
  folders: ProjectFolder[];
  files: ProjectFile[];
  submitMembers: MemberAccessShape[];
}

/**
 * Only what everybody in the project can read anyway. A conversation between
 * two people stays theirs: what comes out of this is for the whole office.
 */
async function openMessages(submitId: string, customerId: string | null) {
  const chats = await Chat.find({ submitId, visibility: "public" }, "_id").lean<
    { _id: unknown }[]
  >();
  const messages = await Message.find(
    {
      submitId,
      chatId: { $in: chats.map(({ _id }) => _id) },
      deletedAt: null,
    },
    "message sentByUserId createdAt"
  )
    .sort({ createdAt: -1 })
    .limit(MAX_MESSAGES)
    .lean<{ message?: string; sentByUserId?: unknown; createdAt: Date }[]>();
  return messages.reverse().map(({ message, sentByUserId, createdAt }) => ({
    am: new Date(createdAt).toISOString().slice(0, 16),
    von: String(sentByUserId) === customerId ? "Kunde" : "Firma",
    text: shorten(message ?? "", 1_500),
  }));
}

const isFillable = (field: CustomField): boolean =>
  field.target === "project" && !field.isRetired && field.type !== "file";

/** Null: the project is gone. */
export async function projectBrief(
  submitId: string
): Promise<ProjectBrief | null> {
  const submit = await Submit.findById(
    submitId,
    "title data manual services emailAddress currentStepId createdAt"
  ).lean<{
    title?: string;
    data?: unknown;
    manual?: unknown;
    services?: unknown;
    emailAddress?: string;
    currentStepId?: unknown;
  }>();
  if (!submit) return null;
  const [customerId, hasFields, hasRequests] = await Promise.all([
    findCustomerId(submit.emailAddress),
    isFeatureOn("ownFields"),
    isFeatureOn("customerRequests"),
  ]);
  const [steps, setup, values, missing, requests, people, places, booking] =
    await Promise.all([
      Step.find({ submitId }, "title description order")
        .sort({ order: 1, _id: 1 })
        .lean<{ _id: unknown; title?: string; description?: unknown }[]>(),
      hasFields ? loadSetup("customFields") : null,
      hasFields
        ? loadValues("project", submitId)
        : ({} as Record<string, unknown>),
      hasRequests ? missingFor(submitId) : null,
      hasRequests ? requestsOf(submitId) : [],
      peopleOfProject(submitId),
      foldersOf(submitId),
      Booking.findOne(
        { inquiryId: submitId, ...activeBookings() },
        "startDate endDate status"
      ).lean<{ startDate: string; endDate?: string; status: string }>(),
    ]);
  const messages = await openMessages(submitId, customerId);
  const fields = (setup?.fields ?? []).filter(isFillable);
  const current = steps.findIndex(
    ({ _id }) => String(_id) === String(submit.currentStepId)
  );
  // What the questionnaire brought along is not missing.
  const open = (missing ?? []).filter(({ known }) => !known);
  const nameOf = (id: string) =>
    places.folders.find((folder) => folder.id === id)?.title ?? "";
  return {
    missing: open,
    fields,
    values,
    people,
    ...places,
    data: {
      projekt: submitHeading(submit),
      leistungen: servicesOf(submit).map(({ name }) => name),
      angaben: shorten(answersText(submit.data), MAX_ANSWERS),
      // An Anfrage from the phone often says it all in there.
      notizDesBueros: shorten(manualEntryOf(submit)?.note ?? "", MAX_ANSWERS),
      schritte: steps.map(({ title, description }, index) => ({
        titel: title ?? "",
        stand:
          index < current
            ? "erledigt"
            : index === current
              ? "aktuell"
              : "kommt noch",
        ...(index === current
          ? { text: shorten(descriptionText(description), 1_500) }
          : {}),
      })),
      termin: booking
        ? {
            von: booking.startDate,
            bis: booking.endDate,
            stand: booking.status,
          }
        : "noch keiner",
      fehlt: open.map(({ key, request, services }) => ({
        eintrag: key,
        was: request.title,
        von: request.to === "customer" ? "Kunde" : "Montageteam",
        pflicht: request.isRequired,
        fuer: services,
      })),
      angefordert: requests.map(({ title, state, answer }) => ({
        was: title,
        stand: REQUEST_STATES[state],
        antwort: answer?.text ? shorten(answer.text, 500) : undefined,
      })),
      felder: fields.map((field) => ({
        feld: field.id,
        name: field.label,
        art: field.type,
        einheit: field.unit || undefined,
        auswahl: field.options
          .filter(({ isRetired }) => !isRetired)
          .map(({ id, label }) => ({ wert: id, name: label })),
        jetzt: valueText(field, readValue(field, values[field.id])) || "leer",
      })),
      personen: people.map(({ userId, name, isOffice }) => ({
        person: userId,
        name,
        arbeitet: isOffice ? "im Büro" : "im Montageteam",
      })),
      ordner: places.folders.map(({ id, title, visibility }) => ({
        ordner: id,
        name: title,
        sehenAlleImProjekt: visibility === "public",
      })),
      dateien: places.files.slice(0, MAX_FILES).map((file) => ({
        datei: file.assetId,
        name: file.name,
        liegtIn: nameOf(file.vaultId),
        ...(file.isFixed ? { fest: true } : {}),
      })),
      nachrichten: messages,
    },
  };
}
