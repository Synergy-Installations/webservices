import {
  type ContentAccessShape,
  canReadContent,
  canReadSubmit,
  isReadableContent,
  type SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  type StepTask,
  TASK_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { takesFiles } from "@com.synergy/frontend-backend-dashboard/requests/request";
import { requestsOf } from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import { mayHandOver } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { findCustomerId } from "../_memberAccounts";
import { FILE_FEATURE, stepWithTasks } from "../_orderFiles";
import { mayDoInContent } from "../_submitWrite";
import type { ProjectGate } from "./_open";

/** Where this person may put a file. */
export type FilePlace = {
  /**
   * How Claude names it: "ordner:…", "schritt:…", "aufgabe:…",
   * "anforderung:…".
   */
  key: string;
  title: string;
  /** Only told to the office and the Montageteam. */
  customerSees?: boolean;
} & (
  | { kind: "folder"; vaultId: string }
  | { kind: "step"; stepId: string }
  /** Still open, and asks for a photo. */
  | { kind: "task"; stepId: string; taskId: string }
  /** Was asked for, and nobody has accepted it yet. */
  | { kind: "request"; requestId: string; photosOnly: boolean }
);

type Holder = ContentAccessShape & { _id: unknown; title?: string };

const needsPhoto = ({ done, needsPhoto: isNeeded, photos }: StepTask) =>
  isNeeded && !done && (photos?.length ?? 0) < TASK_LIMITS.photos;

/** What this person was asked for and can hand over with a file. */
async function askedPlaces({
  submitId,
  role,
  ctx,
}: ProjectGate): Promise<FilePlace[]> {
  if (!(await isFeatureOn(FILE_FEATURE.request))) return [];
  const reader = { role, dbUserId: ctx.dbUserId };
  const isInside = role === "office" || role === "crew";
  return (await requestsOf(submitId))
    .filter(
      (request) => takesFiles(request.kind) && mayHandOver(request, reader)
    )
    .map(
      (request): FilePlace => ({
        kind: "request",
        key: `anforderung:${request._id}`,
        title: request.title,
        requestId: request._id,
        photosOnly: request.kind === "photo",
        ...(isInside ? { customerSees: false } : {}),
      })
    )
    .sort((a, b) => Number(isPhotoPlace(a)) - Number(isPhotoPlace(b)));
}

/** There is only room for a photo. */
export const isPhotoPlace = (place: FilePlace): boolean =>
  place.kind === "task" || (place.kind === "request" && place.photosOnly);

/**
 * Folders, steps and tasks that take a file of this person, by the same
 * checks as the routes that store it. The first one also decides whether they
 * may upload at all.
 */
export async function placesFor(gate: ProjectGate): Promise<FilePlace[]> {
  const { submitId, submit, role } = gate;
  const [vaults, steps, customerId, hasTasks, asked] = await Promise.all([
    Vault.find({ submitId }, "title visibility members")
      .sort({ order: 1, _id: 1 })
      .lean<Holder[]>(),
    Step.find({ submitId }, "title visibility members")
      .sort({ order: 1 })
      .lean<Holder[]>(),
    findCustomerId(submit.emailAddress),
    isFeatureOn(FILE_FEATURE.task),
    askedPlaces(gate),
  ]);
  const isInside = role === "office" || role === "crew";
  const seenBy = (content: ContentAccessShape) =>
    isInside
      ? {
          customerSees: isReadableContent(content, {
            userId: null,
            dbUserId: customerId,
          }),
        }
      : {};
  const mayRead = (content: Holder, kind: SubmitContentKind) =>
    canReadContent(gate.ctx, content, kind, () =>
      canReadSubmit(gate.ctx, submit, gate.getEmailAddresses)
    );
  const takesFiles = async (content: Holder, kind: SubmitContentKind) =>
    (await mayRead(content, kind)) &&
    (await mayDoInContent(gate, content, "documents", kind));

  const folders = await Promise.all(
    vaults.map(async (vault): Promise<FilePlace[]> => {
      if (!(await takesFiles(vault, "assets"))) return [];
      const vaultId = String(vault._id);
      return [
        {
          kind: "folder",
          key: `ordner:${vaultId}`,
          title: vault.title?.trim() || "Ohne Titel",
          vaultId,
          ...seenBy(vault),
        },
      ];
    })
  );
  const inSteps = await Promise.all(
    steps.map(async (step): Promise<FilePlace[]> => {
      const stepId = String(step._id);
      const title = step.title?.trim() || "Ohne Titel";
      const [takes, opened] = await Promise.all([
        takesFiles(step, "steps"),
        hasTasks ? stepWithTasks(gate, stepId) : null,
      ]);
      return [
        ...(takes
          ? [
              {
                kind: "step" as const,
                key: `schritt:${stepId}`,
                title,
                stepId,
                ...seenBy(step),
              },
            ]
          : []),
        ...(opened?.tasks ?? []).filter(needsPhoto).map((task) => ({
          kind: "task" as const,
          key: `aufgabe:${stepId}:${task.id}`,
          title: `${task.title} (${title})`,
          stepId,
          taskId: task.id,
          ...(isInside ? { customerSees: false } : {}),
        })),
      ];
    })
  );
  const steppy = inSteps.flat();
  return [
    ...folders.flat(),
    ...steppy.filter(({ kind }) => kind === "step"),
    // The first one decides what may be uploaded: photos only comes last.
    ...asked,
    ...steppy.filter(({ kind }) => kind === "task"),
  ];
}

/** What the route for upload tokens is asked with, for this place. */
export const uploadBodyFor = (place: FilePlace): Record<string, string> => {
  switch (place.kind) {
    case "folder":
      return { vaultId: place.vaultId };
    case "step":
      return { stepId: place.stepId };
    case "task":
      return { stepId: place.stepId, purpose: "task" };
    case "request":
      return { requestId: place.requestId, purpose: "request" };
  }
};
