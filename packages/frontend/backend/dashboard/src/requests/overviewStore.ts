/** „Warten auf Kunden“ out of the database. Server only. */
import {
  type AccessContext,
  canManageOrder,
  type MemberAccessShape,
} from "../auth/access";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import ProjectClosing from "../db/models/projectClosing";
import ProjectRequest, {
  type ProjectRequestInterface,
} from "../db/models/projectRequest";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import { todayInVienna } from "../platform/inputs";
import { byWaiting, waitingProject, type WaitingProject } from "./overview";
import { isOpen, type StoredRequest } from "./request";
import { tellAsked } from "./requestNotices";
import { asRequest, noteReminder } from "./requestStore";

const MAX_PROJECTS = 300;

/** In the company of the frame, and only in the Anfragen the person may read. */
async function load(
  ctx: AccessContext,
  readable: Record<string, unknown>,
  onlyIds?: readonly string[]
) {
  const waiting = await ProjectRequest.distinct("submitId", {
    state: { $in: ["open", "again", "answered"] },
    ...(onlyIds ? { submitId: { $in: onlyIds } } : {}),
  });
  if (!waiting.length) return [];
  const closed = await ProjectClosing.distinct("submitId", {
    submitId: { $in: waiting },
    closedAt: { $ne: null },
  });
  const projects = await Submit.find(
    { $and: [{ _id: { $in: waiting, $nin: closed } }, readable, NOT_SAMPLE] },
    `${SUBMIT_HEADING_FIELDS} members`
  )
    .sort({ createdAt: -1 })
    .limit(MAX_PROJECTS)
    .lean<
      {
        _id: unknown;
        title?: string | null;
        data?: unknown;
        manual?: unknown;
        members?: MemberAccessShape[];
      }[]
    >();
  const docs = await ProjectRequest.find({
    submitId: { $in: projects.map(({ _id }) => _id) },
  }).lean<ProjectRequestInterface[]>();
  const bySubmit = new Map<string, StoredRequest[]>();
  for (const request of docs.map(asRequest)) {
    const { submitId } = request;
    bySubmit.set(submitId, [...(bySubmit.get(submitId) ?? []), request]);
  }
  return projects.map((project) => ({
    submitId: String(project._id),
    name: submitHeading(project),
    mayManage: canManageOrder(ctx, project),
    requests: bySubmit.get(String(project._id)) ?? [],
  }));
}

export async function waitingProjects(
  ctx: AccessContext,
  readable: Record<string, unknown>
): Promise<WaitingProject[]> {
  const today = todayInVienna();
  return (await load(ctx, readable))
    .flatMap(
      ({ requests, ...project }) =>
        waitingProject(project, requests, today) ?? []
    )
    .sort(byWaiting);
}

/**
 * Reminds of everything that is open in these projects, each once a day.
 * Null: none of them is theirs to look after.
 */
export async function remindProjects(
  ctx: AccessContext,
  readable: Record<string, unknown>,
  submitIds: readonly string[]
): Promise<{ projects: number; people: number; failed: number } | null> {
  const today = todayInVienna();
  const done = { projects: 0, people: 0, failed: 0 };
  const projects = (await load(ctx, readable, submitIds)).filter(
    ({ mayManage }) => mayManage
  );
  if (!projects.length) return null;
  for (const { requests } of projects) {
    const due: StoredRequest[] = [];
    for (const request of requests) {
      // Whoever was asked today has the mail of today.
      if (!isOpen(request.state) || request.askedOn >= today) continue;
      const isFirst = await noteReminder(request, today, {
        counts: false,
        byUserId: ctx.dbUserId,
      });
      if (isFirst) due.push(request);
    }
    if (!due.length) continue;
    const told = await tellAsked(due, "late");
    done.projects++;
    done.people += told.people;
    done.failed += told.failed;
  }
  return done;
}
