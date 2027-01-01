/**
 * Takes back what an „Ablauf“ has done, as long as nobody has gone on with
 * it: what was changed since then stays. What was sent cannot be taken back.
 * Server only.
 */
import { loadSetup } from "../builder/setupStore";
import { type FieldValue, valueText } from "../builder/customFields";
import { loadValues, saveValues } from "../builder/customValueStore";
import ProcessStep, {
  type ProcessStepInterface,
} from "../db/models/processStep";
import StepModel from "../db/models/step";
import Submit from "../db/models/submit";
import { deleteTask, findTask } from "../daily/taskStore";
import {
  type AuditActor,
  recordChanges,
  setWithAudit,
} from "../platform/auditStore";
import { emitEvent } from "../platform/events";
import { findRequest, withdraw } from "../requests/requestStore";
import { moveFile } from "./folders";
import type { Undo } from "./run";
import { ProcessProblem } from "./problem";

const CHANGED =
  "Das wurde inzwischen weitergeführt und lässt sich nicht mehr zurücknehmen.";

async function undoField(
  { fieldId, before, after }: Extract<Undo, { kind: "field" }>,
  submitId: string,
  actor: AuditActor
): Promise<boolean> {
  const [{ fields }, values] = await Promise.all([
    loadSetup("customFields"),
    loadValues("project", submitId),
  ]);
  const field = fields.find(({ id }) => id === fieldId);
  const now = values[fieldId] ?? null;
  if (!field || JSON.stringify(now) !== JSON.stringify(after ?? null)) {
    return false;
  }
  await saveValues(
    { target: "project", targetId: submitId, submitId },
    { [fieldId]: (before ?? null) as FieldValue | null }
  );
  await recordChanges(
    actor,
    { entityType: "submit", entityId: submitId, submitId },
    "update",
    "value",
    [
      {
        key: field.label,
        before: valueText(field, after) || null,
        after: valueText(field, before) || null,
      },
    ]
  );
  return true;
}

async function undoStep(
  { from, to }: Extract<Undo, { kind: "step" }>,
  submitId: string,
  actor: AuditActor
): Promise<boolean> {
  if (from && !(await StepModel.exists({ _id: from, submitId }))) return false;
  const before = await setWithAudit(
    Submit,
    { _id: submitId, currentStepId: to },
    { currentStepId: from },
    actor,
    { entityType: "submit", entityId: submitId, submitId }
  );
  if (!before) return false;
  if (from) {
    await emitEvent("stepChanged", {
      submitId,
      byUserId: actor.dbUserId,
      stepId: from,
      previousStepId: to,
    });
  }
  return true;
}

async function takeBack(
  undo: Undo,
  submitId: string,
  actor: AuditActor
): Promise<boolean> {
  switch (undo.kind) {
    case "field":
      return undoField(undo, submitId, actor);
    case "step":
      return undoStep(undo, submitId, actor);
    case "task": {
      const task = await findTask(undo.taskId);
      const isOpen =
        task && String(task.submitId) === submitId && task.state === "open";
      if (!isOpen) return false;
      await deleteTask(undo.taskId);
      return true;
    }
    case "stepTask": {
      const open = { id: undo.taskId, done: { $ne: true } };
      const { matchedCount } = await StepModel.updateOne(
        { _id: undo.stepId, submitId, tasks: { $elemMatch: open } },
        { $pull: { tasks: { id: undo.taskId } } }
      );
      return matchedCount > 0;
    }
    case "requests": {
      const requests = await Promise.all(
        undo.ids.map((id) => findRequest(submitId, id))
      );
      // What somebody has sent meanwhile stays.
      const open = requests.flatMap((request) =>
        request && (request.state === "open" || request.state === "again")
          ? [request]
          : []
      );
      for (const request of open) await withdraw(request, actor.dbUserId);
      return open.length > 0;
    }
    case "files": {
      let moved = 0;
      for (const { assetId, from, to } of undo.moves) {
        if (await moveFile(submitId, assetId, to, from)) moved += 1;
      }
      return moved > 0;
    }
  }
}

export async function undoDeed(
  { submitId, runId }: { submitId: string; runId: string },
  blockId: string,
  key: string,
  actor: AuditActor,
  now: Date = new Date()
): Promise<void> {
  const where = { runId, submitId, blockId };
  const step = await ProcessStep.findOne(where).lean<ProcessStepInterface>();
  const deed = step?.deeds.find((entry) => entry.key === key);
  if (!deed?.undo) {
    throw new ProcessProblem("Das lässt sich nicht zurücknehmen.");
  }
  if (deed.undoneAt) return;
  const mark = (from: Date | null, to: Date | null) =>
    ProcessStep.updateOne(
      { ...where, deeds: { $elemMatch: { key, undoneAt: from } } },
      { $set: { "deeds.$.undoneAt": to } }
    );
  // Two clicks count once.
  if (!(await mark(null, now)).matchedCount) return;
  try {
    if (await takeBack(deed.undo, submitId, actor)) return;
  } catch (error) {
    await mark(now, null);
    throw error;
  }
  await mark(now, null);
  throw new ProcessProblem(CHANGED);
}
