import { NextRequest } from "next/server";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import AuditLog from "@com.synergy/frontend-backend-dashboard/auditLog";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import { isDoneStatusLabel } from "@com.synergy/frontend-backend-dashboard/closing/doneLabel";
import { offersForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { offersOfSubmit } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  type CustomerProgress,
  newsFrom,
  type ProgressFacts,
  progressLines,
} from "@com.synergy/frontend-backend-dashboard/portal/customerProgress";
import { customerView } from "@com.synergy/frontend-backend-dashboard/portal/customerView";
import { isThere } from "@com.synergy/frontend-backend-dashboard/requests/request";
import { requestsOf } from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import { activeBookings } from "@com.synergy/frontend-backend-dashboard/scheduling/bookingState";
import {
  servicesOf,
  textForServices,
} from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { chosenServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { loadStepTexts } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import {
  contentOf,
  type CustomerPage,
  openCustomerPage,
  partsFor,
} from "../../../_customerPage";
import { failed, notFound } from "../../../_submitWrite";

interface Project {
  createdAt: Date;
  currentStepId?: unknown;
  services?: unknown;
}
interface StoredStep {
  _id: unknown;
  title?: string;
  serviceKeys?: string[];
}
interface Move {
  at: Date;
  stepId: string | null;
}

/** When the project came to which step, the oldest first. */
async function movesOf(submitId: string): Promise<Move[]> {
  const entries = await AuditLog.find(
    { submitId, entityType: "submit", "changes.field": "currentStepId" },
    "changes createdAt"
  )
    .sort({ createdAt: 1 })
    .lean<
      { createdAt: Date; changes: { field: string; after?: unknown }[] }[]
    >();
  return entries.flatMap(({ createdAt, changes }) => {
    const change = changes.find(({ field }) => field === "currentStepId");
    return change
      ? [{ at: createdAt, stepId: change.after ? String(change.after) : null }]
      : [];
  });
}

/** What happened that the customer may know: see `newsFrom`. */
async function loadNews(
  { gate, reader }: CustomerPage,
  project: Project,
  facts: ProgressFacts,
  moves: readonly Move[]
) {
  const { submitId } = gate;
  const [hasOffers, hasRequests, folders, booking] = await Promise.all([
    isFeatureOn("offers"),
    isFeatureOn("customerRequests"),
    contentOf(Vault, submitId, reader),
    Booking.findOne(
      { inquiryId: submitId, ...activeBookings() },
      "startDate status createdAt"
    ).lean<{ startDate: string; status: string; createdAt: Date }>(),
  ]);
  const [offers, files, requests] = await Promise.all([
    hasOffers ? offersOfSubmit(submitId) : [],
    folders.length
      ? Asset.find(
          {
            submitId,
            vaultId: { $in: folders.map(({ id }) => id) },
            createdByUserId: { $ne: reader.dbUserId },
          },
          "_id vaultId"
        )
          .sort({ _id: -1 })
          .limit(200)
          .lean<{ _id: { getTimestamp(): Date }; vaultId: unknown }[]>()
      : [],
    hasRequests ? requestsOf(submitId) : [],
  ]);
  const shown = offersForCustomer(offers, { acceptOnline: false }).offers;
  const nameOf = new Map(folders.map(({ id, title }) => [id, title]));
  const phaseOf = new Map(facts.steps.map(({ id, phase }) => [id, phase]));
  let last = 0;
  return newsFrom({
    createdAt: project.createdAt,
    phases: moves.flatMap(({ at, stepId }) => {
      const phase = phaseOf.get(stepId ?? "") ?? null;
      if (phase === null || phase === last) return [];
      last = phase;
      return [{ at, phase }];
    }),
    offers: shown.map(({ _id, number, answer }) => ({
      number,
      sentAt:
        offers.find((offer) => offer._id === _id)?.release.sent?.at ?? null,
      answer,
    })),
    appointment: booking && {
      createdAt: booking.createdAt,
      from: booking.startDate,
      isReserved: booking.status === "reserved",
    },
    files: files.map(({ _id, vaultId }) => ({
      at: _id.getTimestamp(),
      folderId: String(vaultId),
      folder: nameOf.get(String(vaultId)) ?? "",
    })),
    requests: requests
      .filter(({ to, state }) => to === "customer" && isThere(state))
      .map(({ title, answer, state, history }) => ({
        title,
        answeredAt: answer?.at ?? null,
        acceptedAt:
          state === "accepted"
            ? ([...history].reverse().find(({ what }) => what === "accepted")
                ?.at ?? null)
            : null,
      })),
  });
}

/**
 * „Neue Projektseite für Kunden“ (portal/customerProgress.ts). The office
 * gets the same as a preview, never more than the customer sees. What is
 * asked for comes from `submits/[id]/requests`.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const opened = await openCustomerPage(req, params.id, "customerProgress");
  if ("error" in opened) return opened.error;
  const { gate, isPreview } = opened;
  const { submitId } = gate;
  try {
    const project = await Submit.findById(
      submitId,
      "createdAt currentStepId services"
    ).lean<Project>();
    if (!project) return notFound();
    const [show, { showNews }, { textOf }, steps, services, moves] =
      await Promise.all([
        featureConfig("customerView"),
        featureConfig("customerProgress"),
        loadStepTexts(),
        Step.find({ submitId }, "title serviceKeys")
          .sort({ order: 1, _id: 1 })
          .lean<StoredStep[]>(),
        chosenServices(project),
        movesOf(submitId),
      ]);
    const currentStepId = project.currentStepId
      ? String(project.currentStepId)
      : null;
    const current = steps.find(({ _id }) => String(_id) === currentStepId);
    const step = current?.title?.trim() ?? "";
    const text = textForServices(
      textOf(step),
      services,
      current?.serviceKeys ?? []
    );
    const isDone = !!step && isDoneStatusLabel(step);
    const parts = await partsFor(opened, show);
    const facts: ProgressFacts = {
      steps: steps.map(({ _id, title, serviceKeys }) => ({
        id: String(_id),
        phase: textOf(title).phase,
        services: serviceKeys ?? [],
      })),
      currentStepId,
      isDone,
      services: servicesOf(project),
      createdDay: todayInVienna(new Date(project.createdAt)),
      moves: moves.map(({ at, stepId }) => ({
        day: todayInVienna(new Date(at)),
        stepId,
      })),
      montageDay: parts.appointment?.from ?? null,
    };
    const [news, hasUpdates] = await Promise.all([
      showNews ? loadNews(opened, project, facts, moves) : null,
      isFeatureOn("notificationCenter"),
    ]);
    const {
      state: _state,
      next: _next,
      ...rest
    } = customerView(show, {
      isPreview,
      step,
      isDone,
      text,
      ...parts,
    });
    const data: CustomerProgress = {
      ...rest,
      lines: progressLines(facts),
      now: text.meaning,
      services: servicesOf(project).map(({ name }) => name),
      isDone,
      hasUpdates,
      ...(news ? { news } : {}),
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
