import { NextRequest } from "next/server";
import {
  type AccessContext,
  canReadSubmit,
  deriveAccess,
  isOfficeStaff,
  type SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { announce } from "@com.synergy/frontend-backend-dashboard/daily/notify";
import type { TaskInput } from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import type { TaskViewer } from "@com.synergy/frontend-backend-dashboard/daily/taskStore";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isSampleProject } from "@com.synergy/frontend-backend-dashboard/portal/isSample";
import { NOT_IN_SAMPLE } from "@com.synergy/frontend-backend-dashboard/portal/sampleRules";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getClerkEmailAddresses, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { findCustomerId } from "../_memberAccounts";
import { loadPeople } from "../_people";
import { readableSubmitsFilter } from "../_readableSubmits";
import { forbidden } from "../_submitWrite";

/** The office and the Montageteams; never customers. */
const worksHere = (ctx: AccessContext): boolean =>
  isOfficeStaff(ctx) || ctx.isMontageAdmin || !!ctx.montageTeamId;

export async function openTasks(
  req: NextRequest
): Promise<TaskViewer | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const { ctx } = gate;
  if (!worksHere(ctx)) return { error: forbidden() };
  const off = await requireFeature("allTasks");
  if (off) return { error: off };
  let addresses: Promise<string[]> | null = null;
  const getEmailAddresses = () =>
    (addresses ??= getClerkEmailAddresses(ctx.userId));
  return {
    ctx,
    getEmailAddresses,
    readable: await readableSubmitsFilter(ctx, getEmailAddresses),
  };
}

type Project = SubmitAccessShape & { _id: unknown };

/** An Anfrage this person may read; null for every other id. */
export const readableProject = (
  { readable }: TaskViewer,
  submitId: string
): Promise<Project | null> =>
  Submit.findOne(
    { $and: [{ _id: submitId }, readable] },
    "emailAddress members visibility"
  ).lean<Project>();

export interface TaskPerson {
  _id: string;
  name: string;
}

/**
 * Who can be responsible: for the office everybody who works in the company
 * and may open the Anfrage, for others only they themselves.
 */
export async function peopleForTask(
  { ctx }: TaskViewer,
  project: Project | null
): Promise<TaskPerson[]> {
  const [people, company, customerId] = await Promise.all([
    loadPeople(),
    findCompany(currentCompanyId()),
    project ? findCustomerId(project.emailAddress) : null,
  ]);
  if (!company) return [];
  const allowed: TaskPerson[] = [];
  for (const person of people) {
    if (person._id !== ctx.dbUserId && !isOfficeStaff(ctx)) continue;
    const them = deriveAccess({
      // Nobody is a member by an empty id.
      userId: "",
      dbUserId: person._id,
      accessRights: person.accessRights,
      montageTeamId: person.montageTeamId,
      company,
    });
    if (!worksHere(them) || person._id === customerId) continue;
    if (project && !(await canReadSubmit(them, project, async () => []))) {
      continue;
    }
    allowed.push({ _id: person._id, name: personLabel(person) });
  }
  return allowed;
}

/** Tells somebody that a task is theirs now; not who wrote it themselves. */
export const tellAssignee = (
  { ctx }: TaskViewer,
  taskId: string,
  { title, submitId, assigneeId }: TaskInput
): Promise<void> =>
  announce({
    to: assigneeId && assigneeId !== ctx.dbUserId ? [assigneeId] : [],
    notices: [
      {
        occasion: "taskAssigned",
        text: `Für Sie: ${title}`,
        path: `/dashboard/aufgaben?aufgabe=${taskId}`,
        submitId,
        key: `task:${taskId}`,
      },
    ],
  }).catch((error) => console.error("TASK_NOT_TOLD", error));

/** What is wrong with project or person, else null. */
export async function refuseTask(
  viewer: TaskViewer,
  input: TaskInput,
  /** What was stored before may stay. */
  before: { submitId: string | null; assigneeId: string | null } | null = null
): Promise<Record<string, string> | null> {
  const project = input.submitId
    ? await readableProject(viewer, input.submitId)
    : null;
  if (input.submitId && !project && input.submitId !== before?.submitId) {
    return { submitId: "Diese Anfrage gibt es nicht." };
  }
  // It would stand among the real ones, and remind somebody.
  if (await isSampleProject(input.submitId)) {
    return { submitId: NOT_IN_SAMPLE };
  }
  if (
    input.assigneeId &&
    !(
      input.assigneeId === before?.assigneeId &&
      input.submitId === before.submitId
    ) &&
    !(await peopleForTask(viewer, project)).some(
      ({ _id }) => _id === input.assigneeId
    )
  ) {
    return {
      assigneeId: input.submitId
        ? "Diese Person kann die Anfrage nicht öffnen. Bitte zuerst bei „Personen“ hinzufügen."
        : "Diese Person arbeitet nicht mit.",
    };
  }
  return null;
}
