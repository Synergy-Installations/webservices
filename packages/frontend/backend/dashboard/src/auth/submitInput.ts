/**
 * What the dashboard may send when it writes into a Submit — pure helpers
 * that turn a request body into the fields a route stores.
 *
 * Where something belongs (Submit, step, chat, vault) and who wrote it always
 * come from the URL and the login, never from the body. Before, routes stored
 * `{ ...body }`, so a request could pick another sender, another Submit or
 * new members for itself.
 */

import {
  CONTENT_MEMBER_RIGHTS,
  LEGACY_MEMBER_WRITE_RIGHTS,
  MEMBER_RIGHTS,
  normalizeContentRights,
  SubmitUpdateRights,
} from "./access";
import { isPathOfSubmit } from "../storage/submitFiles";
import { pickClientId } from "../messages/message";
import { normalizeEmailAddress } from "./emailAddress";

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

/** 24-hex id from a string, an ObjectId or a populated document; else null. */
export function toObjectIdString(value: unknown): string | null {
  let current = value;
  // Populated documents carry their id in `_id`. Mongoose points `_id` of an
  // ObjectId at the ObjectId itself, hence the identity check and the limit.
  for (let depth = 0; depth < 3; depth++) {
    if (current == null || typeof current !== "object") break;
    const id = (current as { _id?: unknown })._id;
    if (id == null || id === current) break;
    current = id;
  }
  if (current == null) return null;
  const text = String(current);
  return OBJECT_ID_PATTERN.test(text) ? text.toLowerCase() : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, maxLength: number): string | undefined {
  return typeof value === "string" ? value.slice(0, maxLength) : undefined;
}

function validDate(value: unknown): Date | undefined {
  if (!(value instanceof Date) && typeof value !== "string") return undefined;
  const date = new Date(value as string | Date);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** One uploaded file as stored on messages, steps and vault assets. */
export interface StoredFile {
  name: string;
  filePath: string;
  size?: number;
  type?: string;
  status?: string;
  createdAt?: Date;
}

export const MAX_FILES_PER_ITEM = 50;

/**
 * Keeps the fields the dashboard writes for an uploaded file (name, path,
 * size, type, upload status, date) and drops everything else. Files without
 * name or path are dropped.
 */
export function sanitizeStoredFile(value: unknown): StoredFile | null {
  const input = asRecord(value);
  if (!input) return null;
  const name = text(input.name, 500);
  const filePath = text(input.filePath, 2000);
  if (!name || !filePath) return null;

  const file: StoredFile = { name, filePath };
  if (
    typeof input.size === "number" &&
    Number.isFinite(input.size) &&
    input.size >= 0
  ) {
    file.size = input.size;
  }
  const type = text(input.type, 200);
  if (type !== undefined) file.type = type;
  const status = text(input.status, 50);
  if (status !== undefined) file.status = status;
  const createdAt = validDate(input.createdAt);
  if (createdAt) file.createdAt = createdAt;
  return file;
}

/**
 * The files of a list that were uploaded for this Anfrage. A path of another
 * Anfrage is dropped: who may read the place it hangs in may open the file.
 */
export function sanitizeStoredFiles(
  value: unknown,
  submitId: string
): StoredFile[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_FILES_PER_ITEM)
    .map(sanitizeStoredFile)
    .filter(
      (file): file is StoredFile =>
        file !== null && isPathOfSubmit(file.filePath, submitId)
    );
}

export const MAX_MESSAGE_LENGTH = 20_000;

/**
 * Text and attached files of a new message; null if there is neither. A photo
 * needs no text: `message` is "" then.
 */
export function pickMessageInput(
  body: unknown,
  submitId: string
): { message: string; assets: StoredFile[]; clientId?: string } | null {
  const input = asRecord(body);
  if (!input) return null;
  const sent = text(input.message, MAX_MESSAGE_LENGTH) ?? "";
  const message = sent.trim() ? sent : "";
  const assets = sanitizeStoredFiles(input.assets, submitId);
  if (!message && !assets.length) return null;
  const clientId = pickClientId(input.clientId);
  return { message, assets, ...(clientId ? { clientId } : {}) };
}

/** A vault file: the file itself and an optional description. */
export function pickAssetInput(
  body: unknown,
  submitId: string
): { asset: StoredFile; description?: string } | null {
  const input = asRecord(body);
  if (!input) return null;
  const [asset] = sanitizeStoredFiles([input.asset], submitId);
  if (!asset) return null;
  const description = text(input.description, 5_000);
  return description === undefined ? { asset } : { asset, description };
}

export type SubmitContentPart = "steps" | "chats" | "vaults";

/**
 * Title, text and position of a step, chat or vault; steps also carry a
 * status badge. They need "edit" (Bearbeiten). The files of a step are
 * separate (`pickStepFileChanges`), visibility and members too
 * (`pickContentAccess`).
 */
export function pickContentFields(
  body: unknown,
  part: SubmitContentPart
): Record<string, unknown> {
  const input = asRecord(body);
  if (!input) return {};
  const fields: Record<string, unknown> = {};

  const title = text(input.title, 300);
  if (title !== undefined) fields.title = title;
  if (typeof input.order === "number" && Number.isFinite(input.order)) {
    fields.order = input.order;
  }

  if (part === "steps") {
    // Rich text from the editor (JSON) or plain text.
    if ("description" in input) fields.description = input.description;
    const status = asRecord(input.status);
    if (status) {
      const badge: Record<string, string> = {};
      for (const key of ["message", "code", "color"] as const) {
        const value = text(status[key], 200);
        if (value !== undefined) badge[key] = value;
      }
      fields.status = badge;
    }
  } else {
    const description = text(input.description, 10_000);
    if (description !== undefined) fields.description = description;
  }
  return fields;
}

const LEGACY_RIGHTS = Object.values(LEGACY_MEMBER_WRITE_RIGHTS).flat();

/** Rights a member of the Anfrage itself can carry. */
const KNOWN_MEMBER_RIGHTS: readonly string[] = Array.from(
  new Set<string>([...MEMBER_RIGHTS, ...LEGACY_RIGHTS])
);

/**
 * Rights a member of a step, chat or vault can carry: the new ones and the
 * old "write" rights of existing entries (still read, see
 * contentCapabilities).
 */
const KNOWN_CONTENT_MEMBER_RIGHTS: readonly string[] = Array.from(
  new Set<string>([...CONTENT_MEMBER_RIGHTS, "write", ...LEGACY_RIGHTS])
);

export interface StoredMember {
  userUid: string;
  userAuthId?: string;
  rights: string[];
  modifiedAt: Date;
}

export const MAX_MEMBERS = 200;

/**
 * Members as the dashboard sends them (`userUid` may be populated): only
 * entries with a valid user id, only known rights. `userAuthId` is taken
 * as sent; routes for non-admins replace it with the account of `userUid`.
 * Members of a step, chat or vault ("content") have their own rights, stored
 * with the rights they include (`normalizeContentRights`).
 */
export function sanitizeMembers(
  value: unknown,
  level: "submit" | "content" = "submit"
): StoredMember[] {
  const known =
    level === "content" ? KNOWN_CONTENT_MEMBER_RIGHTS : KNOWN_MEMBER_RIGHTS;
  if (!Array.isArray(value)) return [];
  const members: StoredMember[] = [];
  const seen = new Set<string>();
  for (const raw of value.slice(0, MAX_MEMBERS)) {
    const input = asRecord(raw);
    if (!input) continue;
    const userUid = toObjectIdString(input.userUid);
    if (!userUid || seen.has(userUid)) continue;
    seen.add(userUid);
    const sent = Array.isArray(input.rights)
      ? Array.from(
          new Set(
            input.rights.filter(
              (right): right is string =>
                typeof right === "string" && known.includes(right)
            )
          )
        )
      : [];
    const rights = level === "content" ? normalizeContentRights(sent) : sent;
    const member: StoredMember = {
      userUid,
      rights,
      modifiedAt: validDate(input.modifiedAt) ?? new Date(),
    };
    if (typeof input.userAuthId === "string" && input.userAuthId) {
      member.userAuthId = input.userAuthId;
    }
    members.push(member);
  }
  return members;
}

/**
 * Visibility and members of a step, chat or vault, for users who may manage
 * them (`canManageContentAccess`).
 */
export function pickContentAccess(body: unknown): {
  visibility?: "public" | "private";
  members?: StoredMember[];
} {
  const input = asRecord(body);
  if (!input) return {};
  const access: {
    visibility?: "public" | "private";
    members?: StoredMember[];
  } = {};
  if (input.visibility === "public" || input.visibility === "private") {
    access.visibility = input.visibility;
  }
  if (Array.isArray(input.members)) {
    access.members = sanitizeMembers(input.members, "content");
  }
  return access;
}

/**
 * Fields that never come from a request body. An Anfrage is never public
 * (see canReadSubmit), so nobody sets its visibility — not even admins. The
 * old free-text `status` is gone: the status of an Anfrage is its current
 * step (`currentStepId`), so nobody writes `status` any more either.
 */
const SUBMIT_FIXED_FIELDS = [
  "_id",
  "__v",
  "createdAt",
  "currentStep",
  "visibility",
  "status",
  // Not a field: asks for a mail to the customer (PUT …/submits/[id]).
  "notifyCustomer",
  // Neither: what the members were when somebody began to change them.
  "previousMembers",
  // Has a route of its own that keeps who entered it (submits/[id]/manual).
  "manual",
  // Has one too: making it shorter asks first (submits/[id]/assistant-keeping).
  "assistantKeep",
  // What the visitor was promised (storage/uploadNotice.ts).
  "keptUploads",
];

/**
 * `currentStepId` of a Submit PUT body: a step id, or null / "" to clear it.
 * Anything else (or no value) is ignored (undefined).
 */
export function parseCurrentStepId(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  return toObjectIdString(value) ?? undefined;
}

/**
 * The part of a Submit PUT body this user may apply. Fields the user may not
 * change are dropped, not rejected: the dashboard sends the whole Submit when
 * it saves members, and those unchanged fields must not block the save.
 * Only full admins may change the customer's e-mail address (it decides who
 * owns the Submit) or any other field. Members are cleaned for everyone
 * (`sanitizeMembers`).
 */
export function pickSubmitUpdate(
  body: unknown,
  flags: SubmitUpdateRights
): Record<string, unknown> {
  const input = asRecord(body);
  if (!input) return {};
  const update: Record<string, unknown> = {};

  if (flags.all) {
    for (const [key, value] of Object.entries(input)) {
      if (SUBMIT_FIXED_FIELDS.includes(key)) continue;
      if (key === "currentStepId") {
        const stepId = parseCurrentStepId(value);
        if (stepId !== undefined) update.currentStepId = stepId;
        continue;
      }
      update[key] = key === "members" ? sanitizeMembers(value) : value;
    }
    return update;
  }

  if (flags.content) {
    if ("data" in input) update.data = input.data;
    const title = text(input.title, 300);
    if (title !== undefined) update.title = title;
  }
  if (flags.status) {
    // The current step is the status of the Anfrage ("all:status"). The
    // route checks that the step belongs to this Anfrage.
    const stepId = parseCurrentStepId(input.currentStepId);
    if (stepId !== undefined) update.currentStepId = stepId;
  }
  if (flags.members && Array.isArray(input.members)) {
    update.members = sanitizeMembers(input.members);
  }
  return update;
}

/** The e-mail answer of the questionnaire, if it is a valid address. */
function emailAnswer(data: unknown): string | undefined {
  const form = asRecord(asRecord(asRecord(data)?.submit)?.form);
  const answer = Object.values(form ?? {})
    .map(asRecord)
    .find((element) => element?.uid === "submit-form-email");
  const value = asRecord(answer?.selected)?.inputValue;
  return normalizeEmailAddress(value) ? String(value).trim() : undefined;
}

/**
 * The customer's e-mail address as an admin saves it: `emailAddress`, else
 * the e-mail answer of the form if this save changes it (`storedData`: the
 * answers as they are stored). An empty answer changes nothing, because an
 * Anfrage entered by hand has an address but an empty questionnaire. Nor does
 * an answer that somebody else saved before: the address decides who the
 * customer is, and only admins may change that.
 */
export function emailAddressFromBody(
  body: unknown,
  storedData: unknown
): string | undefined {
  const input = asRecord(body);
  if (typeof input?.emailAddress === "string" && input.emailAddress) {
    return input.emailAddress;
  }
  const answer = emailAnswer(input?.data);
  return answer?.toLowerCase() === emailAnswer(storedData)?.toLowerCase()
    ? undefined
    : answer;
}
