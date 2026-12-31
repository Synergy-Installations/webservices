import {
  canManageOrder,
  canReadContent,
  canReadSubmit,
  canSeeStepTasks,
  type AccessContext,
  type ContentAccessShape,
  isOfficeStaff,
  isSubmitOwner,
  orderRole,
  type SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  type CustomField,
  fieldPerson,
  fieldsFor,
  type FieldTarget,
  type FieldViewer,
  type FileValue,
  type ListFields,
  listFieldsOf,
  mayChangeField,
  readValue,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import {
  loadProjectValues,
  loadValuesOf,
  type StoredValues,
} from "@com.synergy/frontend-backend-dashboard/builder/customValueStore";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import type { StepTask } from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isFileOfCompany } from "@com.synergy/frontend-backend-dashboard/storage/companyFolder";
import { isPathOfSubmit } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import { requireFeature } from "./_features";
import { roleIn } from "./_order";
import type { FoundFile } from "./_submitFiles";
import { forbidden, type SubmitWriteGate } from "./_submitWrite";

/** What a page asks about: the project, a step, or the tasks of a step. */
export type FieldScope = Exclude<FieldTarget, "contact">;

type OpenedStep = ContentAccessShape & { _id: unknown; tasks?: StepTask[] };

/** What a person sees of „Eigene Felder“ in one place of a project. */
export interface FieldGate {
  person: FieldViewer;
  fields: CustomField[];
  /** The project, the step, or every task of the step. */
  targetIds: string[];
  mayChange: (field: CustomField) => boolean;
}

/** Null: this person may not see that place. */
export async function openFields(
  gate: SubmitWriteGate,
  scope: FieldScope,
  stepId: string | null
): Promise<FieldGate | null> {
  const { ctx, submit, submitId, getEmailAddresses } = gate;
  const mayReadSubmit = () => canReadSubmit(ctx, submit, getEmailAddresses);
  const role = await roleIn(gate);
  let targetIds = [submitId];
  if (scope === "project") {
    if (!(await mayReadSubmit())) return null;
  } else {
    const step = await Step.findOne(
      { _id: stepId, submitId },
      "visibility members tasks"
    ).lean<OpenedStep>();
    if (!step || !(await canReadContent(ctx, step, "steps", mayReadSubmit))) {
      return null;
    }
    targetIds = [String(step._id)];
    if (scope === "task") {
      const seesTasks =
        (await isFeatureOn("stepTasks")) &&
        canSeeStepTasks(ctx, step, role === "customer");
      if (!seesTasks) return null;
      targetIds = (step.tasks ?? []).map(({ id }) => id);
    }
  }
  const person = fieldPerson(role, ctx.isAdmin);
  const setup = await loadSetup("customFields");
  // The office writes where it may write everything else of a project;
  // somebody who was only let in for a look writes nothing.
  const mayWrite =
    role === "office" ? canManageOrder(ctx, submit) : role !== "guest";
  return {
    person,
    fields: fieldsFor(setup, scope, person),
    targetIds,
    mayChange: (field) => mayWrite && mayChangeField(field, person),
  };
}

/** The values as they leave the server: only what this person sees. */
export function visibleValues(
  fields: readonly CustomField[],
  stored: StoredValues | undefined
): StoredValues {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = readValue(field, stored?.[field.id]);
      return value === null ? [] : [[field.id, value]];
    })
  );
}

/** Was this file uploaded for this very project? */
export const isFileForSubmit =
  (submitId: string) =>
  (filePath: string): boolean =>
    isPathOfSubmit(filePath, submitId) &&
    isFileOfCompany(filePath, currentCompanyId());

/** A file of a field, if this person sees the field and the place it is in. */
export async function findFieldFile(
  gate: SubmitWriteGate,
  filePath: string
): Promise<FoundFile | null> {
  const setup = await loadSetup("customFields");
  const files = setup.fields.filter(({ type }) => type === "file");
  for (const { target, targetId, values } of await loadProjectValues(
    gate.submitId
  )) {
    if (target === "contact") continue;
    for (const field of files) {
      const file = (
        readValue(field, values[field.id]) as FileValue[] | null
      )?.find((entry) => entry.filePath === filePath);
      if (!file) continue;
      const stepId =
        target === "step"
          ? targetId
          : target === "task"
            ? await stepOfTask(gate.submitId, targetId)
            : null;
      if (target !== "project" && !stepId) continue;
      const opened = await openFields(gate, target, stepId);
      const sees =
        opened?.targetIds.includes(targetId) &&
        opened.fields.some(({ id }) => id === field.id);
      if (sees) return { name: file.name, filePath };
    }
  }
  return null;
}

/**
 * May this person upload a file for this field? Whoever may fill it in; the
 * right for documents is not needed. Returns the answer that refuses it.
 */
export async function refuseFieldUpload(
  gate: SubmitWriteGate,
  { stepId, fieldId }: { stepId?: string; fieldId?: string }
): Promise<Response | null> {
  const setup = await loadSetup("customFields");
  const target = setup.fields.find(({ id }) => id === fieldId)?.target;
  if (!target || target === "contact" || (target !== "project" && !stepId)) {
    return forbidden();
  }
  const opened = await openFields(gate, target, stepId ?? null);
  const field = opened?.fields.find(({ id }) => id === fieldId);
  if (!opened || field?.type !== "file" || !opened.mayChange(field)) {
    return forbidden();
  }
  return (await requireFeature("ownFields")) ?? null;
}

async function stepOfTask(
  submitId: string,
  taskId: string
): Promise<string | null> {
  const step = await Step.findOne(
    { submitId, "tasks.id": taskId },
    "_id"
  ).lean<{ _id: unknown }>();
  return step ? String(step._id) : null;
}

/**
 * Adds to each project of a list what this person sees of its own fields on
 * the card, as a filter and in the search. Without the function: nothing.
 */
export async function withListFields<
  T extends { _id?: unknown; emailAddress?: string | null },
>(
  submits: T[],
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]>
): Promise<(T & { own?: ListFields })[]> {
  if (!submits.length || !(await isFeatureOn("ownFields"))) return submits;
  const setup = await loadSetup("customFields");
  const inList = setup.fields.filter(
    ({ onCard, inFilter, inSearch }) => onCard || inFilter || inSearch
  );
  if (!inList.length) return submits;
  const values = await loadValuesOf(
    "project",
    submits.map(({ _id }) => _id)
  );
  return Promise.all(
    submits.map(async (submit) => {
      const stored = values.get(String(submit._id));
      if (!stored) return submit;
      const isCustomer =
        !isOfficeStaff(ctx) &&
        (await isSubmitOwner(submit as SubmitAccessShape, getEmailAddresses));
      const person = fieldPerson(orderRole(ctx, isCustomer), ctx.isAdmin);
      const own = listFieldsOf(
        fieldsFor({ fields: inList }, "project", person),
        stored
      );
      return own ? { ...submit, own } : submit;
    })
  );
}
