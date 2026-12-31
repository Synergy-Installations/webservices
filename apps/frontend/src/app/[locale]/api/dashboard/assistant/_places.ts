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
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { findCustomerId } from "../_memberAccounts";
import { FILE_FEATURE, stepWithTasks } from "../_orderFiles";
import { mayDoInContent } from "../_submitWrite";
import type { ProjectGate } from "./_open";

/** Where this person may put a file. */
export type FilePlace = {
  /** How Claude names it: "ordner:…", "schritt:…", "aufgabe:…". */
  key: string;
  title: string;
  /** Only told to the office and the Montageteam. */
  customerSees?: boolean;
} & (
  | { kind: "folder"; vaultId: string }
  | { kind: "step"; stepId: string }
  /** Still open, and asks for a photo. */
  | { kind: "task"; stepId: string; taskId: string }
);

type Holder = ContentAccessShape & { _id: unknown; title?: string };

const needsPhoto = ({ done, needsPhoto: isNeeded, photos }: StepTask) =>
  isNeeded && !done && (photos?.length ?? 0) < TASK_LIMITS.photos;

/**
 * Folders, steps and tasks that take a file of this person, by the same
 * checks as the routes that store it. The first one also decides whether they
 * may upload at all.
 */
export async function placesFor(gate: ProjectGate): Promise<FilePlace[]> {
  const { submitId, submit, role } = gate;
  const [vaults, steps, customerId, hasTasks] = await Promise.all([
    Vault.find({ submitId }, "title visibility members")
      .sort({ order: 1, _id: 1 })
      .lean<Holder[]>(),
    Step.find({ submitId }, "title visibility members")
      .sort({ order: 1 })
      .lean<Holder[]>(),
    findCustomerId(submit.emailAddress),
    isFeatureOn(FILE_FEATURE.task),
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
  }
};
