/**
 * Requests for access to an Anfrage ("Antrag auf Zugriff") — pure helpers, no
 * database.
 *
 * Someone who is logged in but may not open a project (`canReadSubmit` is
 * false) can ask for access. Who may hand out rights in that project — the
 * admin and members with "Rechte zuteilen" (`canManageSubmitMembers`) — gets
 * a mail and confirms or declines the request on the dashboard overview.
 * Confirmed, the person becomes a member with DEFAULT_MEMBER_RIGHTS (Lesen,
 * Schreiben) and gets the "added" mail of the invitations. Declined, nobody
 * is told; the person sees it when they open the project again.
 *
 * The routes live in apps/frontend …/api/dashboard/submits/[id]/access-request
 * (the person asking) and …/api/dashboard/access-requests (who decides).
 */
import { canManageSubmitMembers, type MemberIdentity } from "./access";

export const ACCESS_REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const;
export type AccessRequestStatus = (typeof ACCESS_REQUEST_STATUSES)[number];

export const ACCESS_REQUEST_LIMITS = {
  /** Characters of the note to the people who decide. */
  messageMaxLength: 500,
  /** Open requests per person, across all projects (each sends mails). */
  openPerUser: 10,
  /** Hours before someone may ask again after a "no". */
  cooldownHours: 24,
  /** People who get the mail about a new request. */
  maxRecipients: 20,
  /** Open requests shown to one person who decides. */
  listLimit: 100,
} as const;

/** Who decides: the same people who manage the members of the Anfrage. */
export const canDecideAccessRequest = canManageSubmitMembers;

/**
 * Body of POST …/access-request: `{ message? }`. The note is optional; line
 * breaks stay (at most one empty line in a row), it is cut at
 * ACCESS_REQUEST_LIMITS.messageMaxLength characters.
 */
export function parseAccessRequestInput(body: unknown): { message: string } {
  const input = (body && typeof body === "object" ? body : {}) as {
    message?: unknown;
  };
  if (typeof input.message !== "string") return { message: "" };
  const message = input.message
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, ACCESS_REQUEST_LIMITS.messageMaxLength)
    .trim();
  return { message };
}

export type AccessDecision = "approve" | "reject";

/** Body of POST …/access-requests/[requestId]: `{ decision }`. */
export function parseAccessDecision(
  body: unknown
): { decision: AccessDecision } | { error: string } {
  const decision =
    body && typeof body === "object"
      ? (body as { decision?: unknown }).decision
      : undefined;
  if (decision === "approve" || decision === "reject") return { decision };
  return { error: "Bitte „Bestätigen“ oder „Ablehnen“ wählen." };
}

/** What the routes read of a stored request. */
export interface StoredAccessRequest {
  status: string;
  requestedAt?: Date | string | null;
  decidedAt?: Date | string | null;
}

export type AccessRequestCheck =
  | { ok: true }
  | { ok: false; reason: "pending" }
  | { ok: false; reason: "cooldown"; retryAt: Date }
  | { ok: false; reason: "too-many" };

/**
 * May this person ask (again) for access to this Anfrage? `existing` is
 * their last request for it, `openRequests` the number of their open
 * requests in all Anfragen. After a "no" they wait
 * ACCESS_REQUEST_LIMITS.cooldownHours; a confirmed request that no longer
 * gives access (they were removed since) may be repeated.
 */
export function checkAccessRequest(input: {
  existing: StoredAccessRequest | null | undefined;
  openRequests: number;
  now: Date;
}): AccessRequestCheck {
  const { existing, now } = input;
  if (existing?.status === "pending") return { ok: false, reason: "pending" };
  const retryAt = cooldownEnd(existing);
  if (retryAt && retryAt.getTime() > now.getTime()) {
    return { ok: false, reason: "cooldown", retryAt };
  }
  if (input.openRequests >= ACCESS_REQUEST_LIMITS.openPerUser) {
    return { ok: false, reason: "too-many" };
  }
  return { ok: true };
}

/** End of the waiting time after a "no"; null if there is none. */
function cooldownEnd(
  existing: StoredAccessRequest | null | undefined
): Date | null {
  if (existing?.status !== "rejected" || !existing.decidedAt) return null;
  const decidedAt = new Date(existing.decidedAt).getTime();
  if (Number.isNaN(decidedAt)) return null;
  return new Date(
    decidedAt + ACCESS_REQUEST_LIMITS.cooldownHours * 60 * 60 * 1000
  );
}

/** German message for a refused request. */
export function accessRequestRefusal(
  check: Exclude<AccessRequestCheck, { ok: true }>,
  now: Date
): string {
  if (check.reason === "pending") {
    return "Ihr Antrag ist schon gestellt. Sie bekommen eine E-Mail, sobald er bestätigt ist.";
  }
  if (check.reason === "too-many") {
    return `Sie haben schon ${ACCESS_REQUEST_LIMITS.openPerUser} offene Anträge. Bitte warten Sie, bis sie entschieden sind.`;
  }
  return `Ihr Antrag wurde abgelehnt. Sie können ${waitingTime(check.retryAt, now)} einen neuen Antrag stellen.`;
}

/** "in 3 Stunden", "in 20 Minuten" */
function waitingTime(until: Date, now: Date): string {
  const minutes = Math.max(
    1,
    Math.ceil((until.getTime() - now.getTime()) / 60000)
  );
  if (minutes < 60) {
    return minutes === 1 ? "in 1 Minute" : `in ${minutes} Minuten`;
  }
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "in 1 Stunde" : `in ${hours} Stunden`;
}

/** What the person asking sees about their own request. */
export interface OwnAccessRequestView {
  /** "none": never asked (or the request is gone). */
  status: "none" | AccessRequestStatus;
  requestedAt: string | null;
  decidedAt: string | null;
  /** May send a (new) request now (the open-requests limit aside). */
  canRequest: boolean;
  /** After a "no": from when a new request is possible. */
  retryAt: string | null;
}

export function ownAccessRequestView(
  existing: StoredAccessRequest | null | undefined,
  now: Date
): OwnAccessRequestView {
  const status = (ACCESS_REQUEST_STATUSES as readonly string[]).includes(
    existing?.status ?? ""
  )
    ? (existing!.status as AccessRequestStatus)
    : "none";
  const check = checkAccessRequest({ existing, openRequests: 0, now });
  return {
    status,
    requestedAt: isoOrNull(existing?.requestedAt),
    decidedAt: isoOrNull(existing?.decidedAt),
    canRequest: check.ok,
    retryAt:
      !check.ok && check.reason === "cooldown"
        ? check.retryAt.toISOString()
        : null,
  };
}

function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** A person who might get the mail about a new request. */
export interface AccessRequestRecipient {
  emailAddress?: string | null;
  /** Clerk id: only people who can log in can decide. */
  createdUserAuthId?: string | null;
}

/**
 * Mail addresses for a new request: people with an account and an e-mail
 * address, each address once (any case), never the person asking, at most
 * ACCESS_REQUEST_LIMITS.maxRecipients.
 */
export function accessRequestRecipients(
  people: AccessRequestRecipient[],
  requesterEmail: string | null | undefined
): string[] {
  const skip = (requesterEmail ?? "").trim().toLowerCase();
  const addresses: string[] = [];
  for (const person of people) {
    if (!person?.createdUserAuthId) continue;
    const address = (person.emailAddress ?? "").trim().toLowerCase();
    if (!address || address === skip || addresses.includes(address)) continue;
    addresses.push(address);
    if (addresses.length >= ACCESS_REQUEST_LIMITS.maxRecipients) break;
  }
  return addresses;
}

/**
 * Mongo filter for the Anfragen in which this user hands out rights (member
 * with "assignRights", by Clerk id or Mongo user id). Matches nothing
 * without an id. Pass `toObjectId` to match user ids stored as ObjectId too.
 */
export function decidableSubmitsFilter(
  who: Exclude<MemberIdentity, string | null | undefined>,
  toObjectId?: (id: string) => unknown
): Record<string, unknown> {
  const ids: Record<string, unknown>[] = [];
  if (who.userId) ids.push({ userAuthId: who.userId });
  if (who.dbUserId) {
    ids.push({
      userUid: {
        $in: toObjectId
          ? [who.dbUserId, toObjectId(who.dbUserId)]
          : [who.dbUserId],
      },
    });
  }
  if (!ids.length) return { _id: { $in: [] } };
  return {
    members: { $elemMatch: { rights: "assignRights", $or: ids } },
  };
}

/**
 * Link in the mail: the dashboard overview, where the request waits. It
 * starts at the address the person asking used, like the invitation links.
 */
export function accessRequestReviewUrl(input: {
  origin: string;
  locale: string;
}): string {
  return `${input.origin.replace(/\/+$/, "")}/${input.locale}/dashboard`;
}

/** One open request as the people who decide see it on the dashboard. */
export interface AccessRequestListItem {
  _id: string;
  submitId: string;
  /** As the project page shows it on top ("Titel – Name"). */
  projectName: string;
  requester: {
    /** "Anna Berger"; empty if unknown. */
    name: string;
    emailAddress: string;
  };
  message: string;
  /** ISO date. */
  requestedAt: string;
  /** Only if the project belongs to another company. */
  company?: { id: string; name: string };
}

/** What the person asking gets back from GET/POST …/access-request. */
export interface OwnAccessRequestResponse extends OwnAccessRequestView {
  /** They may open the project already (nothing to ask). */
  hasAccess: boolean;
}
