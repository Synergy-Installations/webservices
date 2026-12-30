import type { Model } from "mongoose";
import { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  AccessContext,
  canManageContentAccess,
  canWriteAllSubmitContent,
  canWriteContent,
  canWriteSubmit,
  ContentAccessShape,
  creatorContentRights,
  SubmitAccessShape,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  pickContentAccess,
  pickContentFields,
  StoredMember,
  SubmitContentPart,
  toObjectIdString,
} from "@com.synergy/frontend-backend-dashboard/submitInput";
import type { AuditEntityType } from "@com.synergy/frontend-backend-dashboard/audit";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
  json,
} from "./_auth";
import { recordAudit, setWithAudit } from "./_audit";

/**
 * Shared checks for every route that writes into a Submit (the Submit
 * itself, steps, chats, vaults, messages, files). The rules live in
 * `@com.synergy/frontend-backend-dashboard/access` and are unit-tested there.
 *
 * Every write is bound to the ids in the URL: the step, chat, vault or file
 * must belong to the Submit of the URL, and Submit, sender and parent ids
 * are set here, never taken from the request body.
 */

export const unauthorized = () =>
  json({ success: false, error: "Unauthorized" }, 401);
export const forbidden = () =>
  json({ success: false, error: "Unauthorized or not enough rights" }, 403);
export const notFound = () => json({ success: false, error: "Not found" }, 404);
export const badRequest = (error = "Invalid request") =>
  json({ success: false, error }, 400);

/**
 * Logs the error and answers without its details (before, routes sent the
 * raw error object, including database internals, to the browser).
 */
export function failed(error: unknown): Response {
  console.error(error);
  const name = (error as { name?: unknown } | null)?.name;
  return name === "ValidationError" || name === "CastError"
    ? badRequest()
    : json({ success: false, error: "Server error" }, 500);
}

export async function readJsonBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export interface SubmitWriteGate {
  ctx: AccessContext;
  submitId: string;
  submit: SubmitAccessShape;
  /** Verified e-mail addresses of the user (Clerk), loaded once on demand. */
  getEmailAddresses: () => Promise<string[]>;
  /** `canWriteSubmit` for this user and Submit, computed once per kind. */
  mayWriteSubmit: (kind: SubmitContentKind) => Promise<boolean>;
}

/**
 * Logged in, every id a valid ObjectId, and the Submit from the URL exists.
 * Anything else ends the request with 401 or 404.
 */
export async function openSubmitForWrite(
  req: NextRequest,
  submitId: string,
  otherIds: string[] = []
): Promise<SubmitWriteGate | { error: Response }> {
  const { userId } = getAuth(req);
  if (!userId) return { error: unauthorized() };
  if (![submitId, ...otherIds].every((id) => toObjectIdString(id) !== null)) {
    return { error: notFound() };
  }

  await dbConnect();
  const submit = await Submit.findById(
    submitId,
    "emailAddress visibility members"
  ).lean<SubmitAccessShape>();
  if (!submit) return { error: notFound() };

  const ctx = await getAccessContextForUserId(userId);
  let emailAddresses: Promise<string[]> | null = null;
  const getEmailAddresses = () => {
    if (!emailAddresses) emailAddresses = getClerkEmailAddresses(userId);
    return emailAddresses;
  };
  const writeChecks = new Map<SubmitContentKind, Promise<boolean>>();
  const mayWriteSubmit = (kind: SubmitContentKind) => {
    let check = writeChecks.get(kind);
    if (!check) {
      check = canWriteSubmit(ctx, submit, kind, getEmailAddresses);
      writeChecks.set(kind, check);
    }
    return check;
  };

  return { ctx, submitId, submit, getEmailAddresses, mayWriteSubmit };
}

/** `canWriteContent` with this request's lazy Submit check. */
export function mayWriteContent(
  gate: SubmitWriteGate,
  content: ContentAccessShape | null | undefined,
  kind: SubmitContentKind
): Promise<boolean> {
  return canWriteContent(gate.ctx, content, kind, () =>
    gate.mayWriteSubmit(kind)
  );
}

/**
 * Sets each member's `userAuthId` from the account of its `userUid` and drops
 * members whose user does not exist, so no entry can pair one user's id with
 * another user's login.
 */
export async function attachAccountIds(
  members: StoredMember[]
): Promise<StoredMember[]> {
  if (!members.length) return members;
  const users = await User.find(
    { _id: { $in: members.map((member) => member.userUid) } },
    "createdUserAuthId"
  ).lean<{ _id: unknown; createdUserAuthId?: string | null }[]>();
  const accountByUser = new Map(
    users.map((user) => [String(user._id), user.createdUserAuthId ?? null])
  );
  return members
    .filter((member) => accountByUser.has(member.userUid))
    .map(({ userUid, rights, modifiedAt }) => {
      const account = accountByUser.get(userUid);
      return account
        ? { userUid, userAuthId: account, rights, modifiedAt }
        : { userUid, rights, modifiedAt };
    });
}

/**
 * Visibility and members for a new step, chat or vault. Admins (and the old
 * per-kind rights) set them as sent. Everyone else may choose public or
 * private and becomes the only member, so they can see and write what they
 * created. "Rechte zuteilen" only for who may hand out rights in the Submit
 * (`creatorContentRights`): the customer cannot share it with others.
 */
export async function initialContentAccess(
  gate: SubmitWriteGate,
  body: unknown,
  kind: SubmitContentKind
): Promise<{ visibility: "public" | "private"; members: StoredMember[] }> {
  const sent = pickContentAccess(body);
  const visibility = sent.visibility ?? "private";
  if (canWriteAllSubmitContent(gate.ctx, kind)) {
    return { visibility, members: await attachAccountIds(sent.members ?? []) };
  }
  return {
    visibility,
    members: [
      {
        userUid: gate.ctx.dbUserId,
        userAuthId: gate.ctx.userId,
        rights: creatorContentRights(gate.ctx, gate.submit),
        modifiedAt: new Date(),
      },
    ],
  };
}

/**
 * The changes a user may make to an existing step, chat or vault: title and
 * text for writers, visibility and members for those who manage access.
 * Ends with 403 if the user may do neither.
 */
export async function buildContentUpdate(
  gate: SubmitWriteGate,
  content: ContentAccessShape,
  body: unknown,
  kind: SubmitContentKind,
  part: SubmitContentPart
): Promise<{ update: Record<string, unknown> } | { error: Response }> {
  const mayWrite = await mayWriteContent(gate, content, kind);
  const mayManage = canManageContentAccess(gate.ctx, content, kind);
  if (!mayWrite && !mayManage) return { error: forbidden() };

  const update: Record<string, unknown> = mayWrite
    ? pickContentFields(body, part)
    : {};
  if (mayManage) {
    const access = pickContentAccess(body);
    if (access.visibility) update.visibility = access.visibility;
    if (access.members) {
      update.members = await attachAccountIds(access.members);
    }
  }
  return { update };
}

/** Change-log entity of each part of a Submit. */
const CONTENT_ENTITY: Record<SubmitContentPart, AuditEntityType> = {
  steps: "step",
  chats: "chat",
  vaults: "vault",
};

/**
 * POST for a new step, chat or vault: needs `canWriteSubmit`; only title,
 * text, position (and a step's status and files) come from the body.
 */
export async function createSubmitContent(
  req: NextRequest,
  submitId: string,
  model: Model<any>,
  part: SubmitContentPart
): Promise<Response> {
  const gate = await openSubmitForWrite(req, submitId);
  if ("error" in gate) return gate.error;

  try {
    if (!(await gate.mayWriteSubmit(part))) return forbidden();

    const body = await readJsonBody(req);
    // Chats and vaults may hang below a step of this Submit; steps may not.
    const step =
      part === "steps"
        ? { stepId: null }
        : await resolveStepId(req, body, gate.submitId);
    if ("error" in step) return step.error;

    const access = await initialContentAccess(gate, body, part);
    const content = await model.create({
      ...pickContentFields(body, part),
      ...access,
      submitId: gate.submitId,
      ...(step.stepId ? { stepId: step.stepId } : {}),
    });
    // Who was given access to the new step, chat or vault (Freigaben).
    await recordAudit(
      gate.ctx,
      {
        entityType: CONTENT_ENTITY[part],
        entityId: String(content._id),
        submitId: gate.submitId,
      },
      "create",
      null,
      access
    );
    return json({ success: true, data: content }, 201);
  } catch (error) {
    return failed(error);
  }
}

/**
 * PUT for a step, chat or vault of the Submit in the URL (`buildContentUpdate`
 * decides which fields the user may change). Before, the id was not checked
 * against the Submit, so rights on one Submit allowed changes in another.
 */
export async function updateSubmitContent(
  req: NextRequest,
  submitId: string,
  contentId: string,
  model: Model<any>,
  part: SubmitContentPart
): Promise<Response> {
  const gate = await openSubmitForWrite(req, submitId, [contentId]);
  if ("error" in gate) return gate.error;

  try {
    const filter = { _id: contentId, submitId: gate.submitId };
    const content = await model
      .findOne(filter, "visibility members")
      .lean<ContentAccessShape>();
    if (!content) return notFound();

    const result = await buildContentUpdate(
      gate,
      content,
      await readJsonBody(req),
      part,
      part
    );
    if ("error" in result) return result.error;

    // Visibility and members go into the change log.
    if (
      Object.keys(result.update).length &&
      !(await setWithAudit(model, filter, result.update, gate.ctx, {
        entityType: CONTENT_ENTITY[part],
        entityId: contentId,
        submitId: gate.submitId,
      }))
    ) {
      return notFound();
    }
    const updated = await model.findOne(filter);
    if (!updated) return notFound();
    return json({ success: true, data: updated });
  } catch (error) {
    return failed(error);
  }
}

/**
 * Step of a new chat or vault: from `?stepId=` (must be a step of this
 * Submit, else 404) or, for older clients, from the body (ignored unless it
 * is a step of this Submit).
 */
export async function resolveStepId(
  req: NextRequest,
  body: unknown,
  submitId: string
): Promise<{ stepId: string | null } | { error: Response }> {
  const isStepOfSubmit = async (stepId: string) =>
    !!(await Step.exists({ _id: stepId, submitId }));

  const fromQuery = new URL(req.url).searchParams.get("stepId");
  if (fromQuery) {
    const stepId = toObjectIdString(fromQuery);
    if (!stepId || !(await isStepOfSubmit(stepId))) {
      return { error: notFound() };
    }
    return { stepId };
  }
  const fromBody =
    body && typeof body === "object"
      ? toObjectIdString((body as { stepId?: unknown }).stepId)
      : null;
  if (fromBody && (await isStepOfSubmit(fromBody))) {
    return { stepId: fromBody };
  }
  return { stepId: null };
}
