import {
  canReadContent,
  canReadSubmit,
  canSeeStepTasks,
  ContentAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { mayReadPaper } from "@com.synergy/frontend-backend-dashboard/documents/papers";
import {
  readHandover,
  readPapers,
} from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import {
  findAcceptance,
  findSigned,
} from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import { readProjectFiles } from "@com.synergy/frontend-backend-dashboard/documents/projectFileStore";
import type {
  OrderFileKind,
  PhotoPurpose,
} from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import type { StepTask } from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { readExtraServices } from "@com.synergy/frontend-backend-dashboard/orders/workStore";
import {
  isDocumentId,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { takesFiles } from "@com.synergy/frontend-backend-dashboard/requests/request";
import { findRequest } from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import {
  askedView,
  isAsked,
  mayHandOver,
  maySee,
} from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import { findFieldFile } from "./_customFields";
import { json } from "./_auth";
import { requireFeature } from "./_features";
import { roleIn } from "./_order";
import { filesForUser } from "./_projectFiles";
import type { FoundFile } from "./_submitFiles";
import {
  badRequest,
  forbidden,
  notFound,
  SubmitWriteGate,
} from "./_submitWrite";

/** The switch each kind of file belongs to. */
export const FILE_FEATURE: Record<OrderFileKind, FeatureKey> = {
  task: "stepTasks",
  extra: "extraServices",
  paper: "workDocuments",
  handover: "handoverFolder",
  field: "ownFields",
  acceptance: "signatures",
  signed: "signatures",
  request: "customerRequests",
};

type OpenedStep = ContentAccessShape & { tasks?: StepTask[] };

/** The step, if this user may see its tasks. */
export async function stepWithTasks(
  gate: SubmitWriteGate,
  stepId: string
): Promise<OpenedStep | null> {
  const step = await Step.findOne(
    { _id: stepId, submitId: gate.submitId },
    "visibility members tasks"
  ).lean<OpenedStep>();
  if (!step) return null;
  const mayRead = await canReadContent(gate.ctx, step, "steps", () =>
    canReadSubmit(gate.ctx, gate.submit, gate.getEmailAddresses)
  );
  const isCustomer = (await roleIn(gate)) === "customer";
  return mayRead && canSeeStepTasks(gate.ctx, step, isCustomer) ? step : null;
}

/**
 * The file, if it really hangs there and this user may see it there; null
 * otherwise. Call it only for people who may read the Anfrage.
 */
export async function findOrderFile(
  gate: SubmitWriteGate,
  kind: OrderFileKind,
  itemId: string,
  filePath: string
): Promise<FoundFile | null> {
  const find = (
    files: readonly { name?: string; filePath?: string }[]
  ): FoundFile | null => {
    const file = files.find((entry) => entry.filePath === filePath);
    return file ? { name: file.name || "Datei", filePath } : null;
  };
  if (kind === "field") return findFieldFile(gate, filePath);
  const role = await roleIn(gate);
  if (kind === "request") {
    const request = await findRequest(gate.submitId, itemId);
    const reader = { role, dbUserId: gate.ctx.dbUserId };
    if (!request || !maySee(request, reader)) return null;
    const { answer, drafts } = askedView(request, reader, todayInVienna());
    return find([...(answer?.files ?? []), ...drafts]);
  }
  if (role === "guest" && kind !== "task") return null;

  switch (kind) {
    case "task": {
      const step = await stepWithTasks(gate, itemId);
      return find((step?.tasks ?? []).flatMap((task) => task.photos ?? []));
    }
    case "extra": {
      const service = (await readExtraServices(gate.submitId)).find(
        (entry) => entry._id === itemId
      );
      const isHidden = role === "customer" && !service?.sharedAt;
      return isHidden ? null : find(service?.photos ?? []);
    }
    case "paper": {
      const papers = await readPapers(gate.submitId);
      const paper = papers.find((entry) => entry._id === itemId);
      return paper && mayReadPaper(role, paper, papers)
        ? find([
            ...paper.photos.map((photo) => photo.file),
            ...(paper.pdf ? [paper.pdf] : []),
          ])
        : null;
    }
    case "acceptance": {
      const acceptance =
        role === "customer"
          ? null
          : await findAcceptance(gate.submitId, itemId);
      return find((acceptance?.defects ?? []).flatMap(({ photos }) => photos));
    }
    case "signed": {
      const signed = await findSigned(gate.submitId, itemId);
      return find(signed?.pdf ? [signed.pdf] : []);
    }
    case "handover": {
      const folder = await readHandover(gate.submitId);
      const isIn = folder?.items.some((item) => item.filePath === filePath);
      if (!isIn || role === "crew") return null;
      if (role === "office") {
        return find(await filesForUser({ ...gate, role }));
      }
      // The release makes a file readable for the customer, nothing else.
      return folder?.release.state === "released"
        ? find(await readProjectFiles(gate.submitId))
        : null;
    }
  }
}

/**
 * May this user upload a photo for a task or for extra work? The same people
 * who may tick the task or write the work down; they do not need the right
 * for documents. Returns the answer that refuses it, or null.
 */
export async function refusePhotoUpload(
  gate: SubmitWriteGate,
  purpose: PhotoPurpose | "request",
  {
    stepId,
    contentType,
    requestId,
  }: { stepId?: string; contentType?: string; requestId?: string }
): Promise<Response | null> {
  if (purpose === "request") {
    const off = await requireFeature(FILE_FEATURE.request);
    if (off) return off;
    return (await openAsked(gate, requestId ?? "", contentType)) ?? null;
  }
  if (!/^image\//i.test(contentType ?? "")) {
    return badRequest("Hier gehen nur Fotos.");
  }
  if (purpose === "task") {
    const off = await requireFeature(FILE_FEATURE.task);
    if (off) return off;
    if (!stepId) return badRequest();
    return (await stepWithTasks(gate, stepId)) ? null : notFound();
  }
  const role = await roleIn(gate);
  const isOnTeam = role === "office" || role === "crew";
  const mayRead = await canReadSubmit(
    gate.ctx,
    gate.submit,
    gate.getEmailAddresses
  );
  if (!isOnTeam || !mayRead) return forbidden();
  const kind = purpose === "defect" ? "acceptance" : "extra";
  return (await requireFeature(FILE_FEATURE[kind])) ?? null;
}

/** Only who was asked may upload for it, and only as long as it is open. */
async function openAsked(
  gate: SubmitWriteGate,
  requestId: string,
  contentType = ""
): Promise<Response | null> {
  const { ctx, submit, submitId, getEmailAddresses } = gate;
  if (!isDocumentId(requestId)) return badRequest();
  const mayRead = await canReadSubmit(ctx, submit, getEmailAddresses);
  const request = mayRead ? await findRequest(submitId, requestId) : null;
  const reader = { role: await roleIn(gate), dbUserId: ctx.dbUserId };
  if (!request || !isAsked(request, reader)) return notFound();
  if (!takesFiles(request.kind) || !mayHandOver(request, reader)) {
    return json(
      { success: false, error: "Das wird nicht mehr gebraucht." },
      409
    );
  }
  return request.kind === "photo" && !/^image\//i.test(contentType)
    ? badRequest("Hier gehen nur Fotos.")
    : null;
}
