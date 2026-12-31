import type { Model } from "mongoose";
import { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  AccessContext,
  canCreateSteps,
  canDoInContent,
  canManageContentAccess,
  canWriteAllSubmitContent,
  canWriteSubmit,
  ContentAccessShape,
  ContentAction,
  creatorContentRights,
  isOfficeStaff,
  isSubmitOwner,
  MemberAccessShape,
  memberRightsFor,
  SubmitAccessShape,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  addedMemberIds,
  idsOutsideProject,
  membersChangedSince,
} from "@com.synergy/frontend-backend-dashboard/participants";
import {
  pickContentAccess,
  pickContentFields,
  StoredMember,
  SubmitContentPart,
  toObjectIdString,
} from "@com.synergy/frontend-backend-dashboard/submitInput";
import {
  askForRemoval,
  pathsOf,
} from "@com.synergy/frontend-backend-dashboard/storage/fileRemoval";
import {
  pickStepFileChanges,
  StepFileChanges,
  stepFileUpdates,
} from "@com.synergy/frontend-backend-dashboard/storage/stepFiles";
import type { AuditEntityType } from "@com.synergy/frontend-backend-dashboard/audit";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
  json,
} from "./_auth";
import { normalizeEmailAddress } from "@com.synergy/frontend-backend-dashboard/invitations";
import { recordAudit, setWithAudit } from "./_audit";
import { linkLocale } from "./_invitations";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { dropLostAssignees, findCustomerId } from "./_memberAccounts";
import { sendStepAssignmentMails } from "./_stepAssignments";
import { stepForUser } from "./_stepView";
import { takesPartAs } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";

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
export const forbidden = (error = "Unauthorized or not enough rights") =>
  json({ success: false, error }, 403);
export const notFound = () => json({ success: false, error: "Not found" }, 404);
/** 403 text when a message with files lacks "Dokumente". */
export const NO_DOCUMENTS_RIGHT =
  "Zum Anhängen von Dateien fehlt das Recht „Dokumente“.";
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
/**
 * Takes part for another company (portal/assignmentStore.ts): as a worker of
 * a Subfirma, or for the company that is the customer. Null for everybody
 * who is here on their own.
 */
export async function guestPart(
  ctx: AccessContext,
  submitId: string,
  { members, emailAddress }: SubmitAccessShape
): Promise<"job" | "customer" | null> {
  if (
    ctx.montageTeamId ||
    ctx.worksHere ||
    ctx.isMontageAdmin ||
    isOfficeStaff(ctx)
  ) {
    return null;
  }
  const rights = memberRightsFor(members, ctx);
  if (!rights.includes("read")) return null;
  const part = await takesPartAs(submitId, ctx.dbUserId);
  if (part?.kind === "customer") {
    // Only as long as it is the same customer.
    return part.emailAddress === normalizeEmailAddress(emailAddress)
      ? "customer"
      : null;
  }
  // Only looking on is no work on site.
  return part && rights.includes("write") ? "job" : null;
}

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

  const plain = await getAccessContextForUserId(userId);
  const part = await guestPart(plain, submitId, submit);
  const ctx: AccessContext =
    // People of a Subfirma see the project like a Monteur, as long as the
    // job runs. Whatever they are elsewhere, here they are nothing else.
    part === "job" ? { ...plain, worksHere: true, role: "monteur" } : plain;
  let emailAddresses: Promise<string[]> | null = null;
  const getEmailAddresses = () => {
    if (!emailAddresses) {
      emailAddresses = getClerkEmailAddresses(userId).then((own) =>
        // For the company that is the customer: they count as the customer.
        part === "customer" && submit.emailAddress
          ? [...own, submit.emailAddress]
          : own
      );
    }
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

/**
 * `canDoInContent` with this request's lazy Submit check: post messages,
 * upload files or edit a step, chat or vault.
 */
export function mayDoInContent(
  gate: SubmitWriteGate,
  content: ContentAccessShape | null | undefined,
  action: ContentAction,
  kind: SubmitContentKind
): Promise<boolean> {
  return canDoInContent(gate.ctx, content, action, kind, () =>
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
 * The creator as member of a new step, chat or vault: they take part (and so
 * get the mails of its chat) with the rights of `creatorContentRights`.
 */
export function creatorAsMember(
  ctx: SubmitWriteGate["ctx"],
  submit: Parameters<typeof creatorContentRights>[1]
): StoredMember[] {
  if (!ctx.dbUserId) return [];
  return [
    {
      userUid: ctx.dbUserId,
      userAuthId: ctx.userId,
      rights: creatorContentRights(ctx, submit),
      modifiedAt: new Date(),
    },
  ];
}

/**
 * Visibility and members for a new step, chat or vault. The creator always
 * takes part (`creatorAsMember`). Admins (and the old per-kind rights) may add
 * further members right away. Everyone else may choose public or private and
 * is the only member; "Rechte zuteilen" only for who may hand out rights in
 * the Submit, so the customer cannot share it with others.
 */
export async function initialContentAccess(
  gate: SubmitWriteGate,
  body: unknown,
  kind: SubmitContentKind
): Promise<
  | { visibility: "public" | "private"; members: StoredMember[] }
  | { error: Response }
> {
  const sent = pickContentAccess(body);
  const visibility = sent.visibility ?? "private";
  const creator = creatorAsMember(gate.ctx, gate.submit);
  if (canWriteAllSubmitContent(gate.ctx, kind)) {
    const members = (await attachAccountIds(sent.members ?? [])).filter(
      (member) => member.userUid !== gate.ctx.dbUserId
    );
    if (await addsOutsiders(gate, [], members)) {
      return { error: badRequest(NOT_IN_PROJECT) };
    }
    return { visibility, members: [...creator, ...members] };
  }
  return { visibility, members: creator };
}

/**
 * The changes a user may make to an existing step, chat or vault: title,
 * description, status and order with "Bearbeiten" (edit), the files of a
 * step with "Dokumente", visibility and members for those who manage
 * access. Fields the user may not change are dropped. Ends with 403 if the user may do
 * none of it.
 */
export async function buildContentUpdate(
  gate: SubmitWriteGate,
  content: ContentAccessShape,
  body: unknown,
  kind: SubmitContentKind,
  part: SubmitContentPart
): Promise<
  | { update: Record<string, unknown>; files: StepFileChanges | null }
  | { error: Response }
> {
  const mayEdit = await mayDoInContent(gate, content, "edit", kind);
  const mayUpload =
    part === "steps" &&
    (mayEdit || (await mayDoInContent(gate, content, "documents", kind)));
  const mayManage = canManageContentAccess(gate.ctx, content, kind);
  if (!mayEdit && !mayUpload && !mayManage) return { error: forbidden() };

  const fields = pickContentFields(body, part);
  const update: Record<string, unknown> = mayEdit ? { ...fields } : {};
  const sentFiles =
    part === "steps" ? pickStepFileChanges(body, gate.submitId) : null;
  const files = mayUpload ? sentFiles : null;
  if (mayManage) {
    const access = pickContentAccess(body);
    if (access.visibility) update.visibility = access.visibility;
    if (access.members) {
      if (membersChangedSince(body, content.members)) {
        return {
          error: json({ success: false, error: MEMBERS_CHANGED }, 409),
        };
      }
      const members = await attachAccountIds(access.members);
      if (await addsOutsiders(gate, content.members, members)) {
        return { error: badRequest(NOT_IN_PROJECT) };
      }
      update.members = members;
    }
  }
  // Only title, text, status or order sent, without "Bearbeiten": say so
  // instead of answering "saved" for a change that did not happen.
  if (!files && !Object.keys(update).length) {
    if (Object.keys(fields).length) return { error: forbidden(NO_EDIT_RIGHT) };
    if (sentFiles) return { error: forbidden(NO_DOCUMENTS_RIGHT) };
  }
  return { update, files };
}

/** 409 text when somebody else changed the people of it meanwhile. */
export const MEMBERS_CHANGED =
  "Die Personen wurden inzwischen von jemand anderem geändert. Bitte brechen Sie ab und machen Sie Ihre Änderung noch einmal.";

/** 403 text when title, text, status or order change without the right. */
export const NO_EDIT_RIGHT =
  "Zum Ändern von Titel, Beschreibung, Status und Reihenfolge fehlt das Recht „Bearbeiten“.";

/** 400 text when someone outside the project gets a step, chat or vault. */
export const NOT_IN_PROJECT =
  "Nur Teilnehmer des Projekts können zugewiesen werden. Wer fehlt, wird zuerst bei „Personen“ eingeladen.";

/**
 * Does the new member list add someone who is not part of the project (see
 * idsOutsideProject)? Members already listed stay. Looks up the customer
 * only when someone was added.
 */
async function addsOutsiders(
  gate: SubmitWriteGate,
  before: MemberAccessShape[] | null | undefined,
  after: StoredMember[]
): Promise<boolean> {
  const added = addedMemberIds(before, after);
  if (!added.length) return false;
  const outside = idsOutsideProject(added, {
    submitMembers: gate.submit.members,
    customerId: await findCustomerId(gate.submit.emailAddress),
    assignedByDbUserId: gate.ctx.dbUserId,
  });
  return outside.length > 0;
}

/** Change-log entity of each part of a Submit. */
const CONTENT_ENTITY: Record<SubmitContentPart, AuditEntityType> = {
  steps: "step",
  chats: "chat",
  vaults: "vault",
};

/**
 * The place after the last step. Counting the steps is not enough: some may
 * be deleted, and not everybody sees all of them.
 */
async function nextOrder(model: Model<any>, submitId: string): Promise<number> {
  const last = await model
    .findOne({ submitId }, "order")
    .sort({ order: -1 })
    .lean<{ order?: number }>();
  return Math.floor(last?.order ?? 0) + 1;
}

/** 403 text for the customer and members without "Schreiben". */
export const NO_STEP_RIGHT =
  "Schritte legt das Büro an. Dafür fehlt Ihnen bei dieser Anfrage das Recht.";

/** `canCreateSteps`; looks up the e-mail addresses only if they matter. */
async function mayCreateSteps(gate: SubmitWriteGate): Promise<boolean> {
  const isCustomer =
    !canWriteAllSubmitContent(gate.ctx, "steps") &&
    (await isSubmitOwner(gate.submit, gate.getEmailAddresses));
  return canCreateSteps(gate.ctx, gate.submit, isCustomer);
}

/**
 * POST for a new step (`canCreateSteps`), chat or vault (`canWriteSubmit`;
 * nobody but admins gives it to other people right away); only title,
 * text, position (and a step's status) come from the body.
 */
export async function createSubmitContent(
  req: NextRequest,
  submitId: string,
  model: Model<any>,
  part: SubmitContentPart,
  locale?: string
): Promise<Response> {
  const gate = await openSubmitForWrite(req, submitId);
  if ("error" in gate) return gate.error;

  try {
    if (part === "steps") {
      if (!(await mayCreateSteps(gate))) return forbidden(NO_STEP_RIGHT);
    } else if (!(await gate.mayWriteSubmit(part))) {
      return forbidden();
    }

    const body = await readJsonBody(req);
    // Chats and vaults may hang below a step of this Submit; steps may not.
    const step =
      part === "steps"
        ? { stepId: null }
        : await resolveStepId(req, body, gate.submitId);
    if ("error" in step) return step.error;

    const access = await initialContentAccess(gate, body, part);
    if ("error" in access) return access.error;
    const content = await model.create({
      ...pickContentFields(body, part),
      ...(part === "steps" ? { order: await nextOrder(model, submitId) } : {}),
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
    // Who is given the new step right away gets a mail (not its creator).
    if (part === "steps") {
      await sendStepAssignmentMails({
        origin: await linkOrigin(req.nextUrl.origin),
        locale: linkLocale(locale),
        submitId: gate.submitId,
        stepId: String(content._id),
        before: [],
        after: access.members,
        assignedByDbUserId: gate.ctx.dbUserId,
      });
    }
    return json(
      {
        success: true,
        data: part === "steps" ? await stepForUser(gate, content) : content,
      },
      201
    );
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
  part: SubmitContentPart,
  locale?: string
): Promise<Response> {
  const gate = await openSubmitForWrite(req, submitId, [contentId]);
  if ("error" in gate) return gate.error;

  try {
    const filter = { _id: contentId, submitId: gate.submitId };
    const content = await model
      .findOne(filter, "visibility members")
      .lean<ContentAccessShape>();
    if (!content) return notFound();
    const membersBefore = content.members ?? [];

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
    const membersChanged =
      part === "steps" && Array.isArray(result.update.members);
    if (membersChanged) {
      await dropLostAssignees(gate.submitId, gate.submit.emailAddress);
    }
    if (result.files?.remove.length) {
      const taken = result.files.remove;
      const before = await model
        .findOne(filter, "assets")
        .lean<{ assets?: unknown }>();
      await askForRemoval(
        pathsOf(before?.assets).filter((path) => taken.includes(path))
      );
    }
    for (const step of result.files ? stepFileUpdates(result.files) : []) {
      await model.updateOne({ ...step.filter, ...filter }, step.update);
    }
    const updated = await model.findOne(filter);
    if (!updated) return notFound();

    // Who is new in a step gets a mail with the link to it.
    if (membersChanged) {
      await sendStepAssignmentMails({
        origin: await linkOrigin(req.nextUrl.origin),
        locale: linkLocale(locale),
        submitId: gate.submitId,
        stepId: contentId,
        before: membersBefore,
        after: result.update.members as StoredMember[],
        assignedByDbUserId: gate.ctx.dbUserId,
      });
    }
    return json({
      success: true,
      data: part === "steps" ? await stepForUser(gate, updated) : updated,
    });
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
