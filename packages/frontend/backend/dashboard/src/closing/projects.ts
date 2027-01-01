/**
 * All Anfragen with what the Auswertung and the Prüfliste look at. Server
 * only. Reads, never writes.
 */
import mongoose from "mongoose";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import AuditLog from "../db/models/auditLog";
import Booking from "../db/models/booking";
import Message from "../db/models/message";
import ProjectClosing from "../db/models/projectClosing";
import Step from "../db/models/step";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import { dbConnect } from "../db/utils/mongodb";
import type { Offer } from "../offers/offer";
import { listOffers } from "../offers/offerStore";
import { todayInVienna } from "../platform/inputs";
import { extractSubmitFields } from "../scheduling/submitFields";
import { SubmitSource, submitSourceOf } from "../submits/submitSources";
import { loadValuesOf } from "../builder/customValueStore";
import { answersByKey } from "../builder/answerValues";
import { isFeatureOn } from "../platform/featureStore";
import type { Service } from "../services/definition";
import { isPlant, measureOf, serviceKeysOf } from "../services/ofProject";
import { loadServices } from "../services/serviceStore";
import type { ServiceFact } from "./evaluationServices";
import { offerKwp } from "../offers/plantSize";
import { isDoneStatusLabel } from "./doneLabel";

/** Days are "YYYY-MM-DD" in Vienna. */
export interface ProjectFacts {
  submitId: string;
  /** „Titel – Name“ */
  title: string;
  source: SubmitSource;
  createdDay: string;
  /** The current step; null: none is set. */
  step: string | null;
  /** When it came to this step, as far as the Protokoll knows. */
  stepSince: string | null;
  /** Closed, or on a step that says the work is over. */
  isDone: boolean;
  closedDay: string | null;
  /** Last change, message or offer. */
  lastChange: string;
  /** Last planned day of the Montage. */
  montageDay: string | null;
  /** 0: not known. */
  kwp: number;
  /**
   * What it is about; missing while „Leistungen“ is off. Without a choice it
   * counts as Photovoltaik, if the company offers that.
   */
  services?: ServiceFact[];
  /** All versions, the last changed first. */
  offers: Offer[];
}

const dayOf = (at: Date | string): string => todayInVienna(new Date(at));

/** The newest entry of each Anfrage. */
const newest = async (
  model: Pick<typeof AuditLog, "aggregate">,
  match: Record<string, unknown> = {}
): Promise<Map<string, Date>> => {
  const rows = await model.aggregate<{ _id: unknown; at: Date }>([
    { $match: { submitId: { $ne: null }, ...match } },
    { $group: { _id: "$submitId", at: { $max: "$createdAt" } } },
  ]);
  return new Map(rows.map(({ _id, at }) => [String(_id), at]));
};

interface StoredProject {
  _id: unknown;
  data?: unknown;
  manual?: unknown;
  services?: unknown;
}

/** Null while „Leistungen“ is off. Own fields are read for all at once. */
async function serviceReader(submits: readonly StoredProject[]) {
  const all: Service[] = await loadServices();
  if (!all.length) return null;
  const inFields = all.some(({ measure }) => measure.from === "field");
  const fields =
    inFields && (await isFeatureOn("ownFields"))
      ? await loadValuesOf(
          "project",
          submits.map(({ _id }) => _id)
        )
      : new Map<string, Record<string, unknown>>();
  return (
    submit: StoredProject,
    kwp: number,
    accepted: Offer | undefined
  ): ServiceFact[] => {
    const keys = serviceKeysOf(submit, all);
    return all
      .filter(({ key }) => keys.includes(key))
      .map((service) => {
        const measured = measureOf(service, submit, {
          answer: answersByKey(submit),
          field: fields.get(String(submit._id)) ?? {},
        });
        // What the customer agreed to counts more than the questionnaire.
        const promised = accepted?.content.calculation?.services?.find(
          ({ key }) => key === service.key
        );
        const size = isPlant(service)
          ? kwp || null
          : (promised?.units ?? measured?.value ?? null);
        return {
          key: service.key,
          name: service.name,
          isPlant: isPlant(service),
          // A „Kennzahl“ nobody has set up yet is not missing.
          label: service.measure.from === "none" ? "" : (measured?.label ?? ""),
          unit: measured?.unit ?? "",
          size,
        };
      });
  };
}

export async function loadProjects(
  /** Mongo filter for the Anfragen the user may read; {}: all. */
  readable: Record<string, unknown> = {}
): Promise<ProjectFacts[]> {
  await dbConnect();
  const submits = await Submit.find(
    { $and: [readable, NOT_SAMPLE] },
    `${SUBMIT_HEADING_FIELDS} emailAddress source createdAt currentStepId services`
  )
    .sort({ createdAt: -1 })
    .lean<
      {
        _id: mongoose.Types.ObjectId;
        createdAt: Date;
        currentStepId?: mongoose.Types.ObjectId | null;
        title?: string | null;
        data?: unknown;
        manual?: unknown;
        services?: unknown;
      }[]
    >();
  const [steps, changes, moves, messages, closings, bookings, offers] =
    await Promise.all([
      Step.find(
        {
          _id: {
            $in: submits.flatMap(({ currentStepId }) => currentStepId ?? []),
          },
        },
        "title"
      ).lean<{ _id: unknown; title?: string }[]>(),
      newest(AuditLog),
      newest(AuditLog, {
        entityType: "submit",
        "changes.field": "currentStepId",
      }),
      newest(Message),
      ProjectClosing.find(
        { closedAt: { $ne: null } },
        "submitId closedAt"
      ).lean<{ submitId: unknown; closedAt: Date }[]>(),
      Booking.find({ status: "confirmed" }, "inquiryId endDate").lean<
        { inquiryId: unknown; endDate: string }[]
      >(),
      listOffers(),
    ]);
  const titles = new Map(
    steps.map(({ _id, title }) => [String(_id), title?.trim() ?? ""])
  );
  const closed = new Map(
    closings.map(({ submitId, closedAt }) => [
      String(submitId),
      dayOf(closedAt),
    ])
  );
  const ends = new Map<string, string>();
  for (const { inquiryId, endDate } of bookings) {
    const key = String(inquiryId);
    if (endDate > (ends.get(key) ?? "")) ends.set(key, endDate);
  }
  const offersOf = new Map<string, Offer[]>();
  for (const offer of offers) {
    offersOf.set(offer.submitId, [
      ...(offersOf.get(offer.submitId) ?? []),
      offer,
    ]);
  }

  const servicesIn = await serviceReader(submits);

  return submits.map((submit) => {
    const submitId = String(submit._id);
    const createdDay = dayOf(submit.createdAt);
    const step = titles.get(String(submit.currentStepId ?? "")) || null;
    const own = offersOf.get(submitId) ?? [];
    const moved = moves.get(submitId);
    const closedDay = closed.get(submitId) ?? null;
    const accepted = own.find(({ answer }) => answer?.accepted);
    const kwp =
      (accepted && offerKwp(accepted.content)) ||
      extractSubmitFields(submit).kWp;
    const services = servicesIn?.(submit, kwp, accepted);
    return {
      submitId,
      title: submitHeading(submit),
      source: submitSourceOf(submit),
      createdDay,
      step,
      stepSince: step && moved ? dayOf(moved) : null,
      isDone: !!closedDay || (!!step && isDoneStatusLabel(step)),
      closedDay,
      lastChange: [
        createdDay,
        ...[changes.get(submitId), messages.get(submitId)].flatMap((at) =>
          at ? dayOf(at) : []
        ),
        ...own.map(({ updatedAt }) => dayOf(updatedAt)),
      ].reduce((a, b) => (a > b ? a : b)),
      montageDay: ends.get(submitId) ?? null,
      kwp,
      ...(services ? { services } : {}),
      offers: own,
    };
  });
}
