/**
 * Inviting people into an Anfrage (Submit) by e-mail — pure helpers, no
 * database.
 *
 * The admin of a project (or a member with "Rechte zuteilen", see
 * `canManageSubmitMembers`) enters an e-mail address and the rights. People
 * who already have an account become members right away and get a notice.
 * Everyone else is pre-created as a user without a login (like the funnel
 * does), becomes a member by Mongo user id and gets a link to sign up. Once
 * they sign up with that e-mail address, their account takes the
 * pre-created user over, and `memberLinkUpdate` adds their Clerk id to the
 * member entries.
 *
 * The routes live in apps/frontend …/api/dashboard/submits/[id]/invitations.
 */
import {
  canManageSubmitMembers,
  MEMBER_RIGHTS,
  MemberAccessShape,
} from "./access";
import { normalizeEmailAddress } from "./emailAddress";
import { manualCustomerName } from "../submits/manualSubmit";

/** "invite": no account yet, sign-up link. "added": account, notice only. */
export const INVITATION_KINDS = ["invite", "added"] as const;
export type InvitationKind = (typeof INVITATION_KINDS)[number];

/** "pending" until the person signs up; "revoked" once removed. */
export const INVITATION_STATUSES = ["pending", "accepted", "revoked"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** Who may invite: the same people who manage the members of the Submit. */
export const canInviteToSubmit = canManageSubmitMembers;

/**
 * Rights a new person gets in an Anfrage unless chosen otherwise: reading
 * and writing. Read alone confused people ("why can't I write here?"), so
 * invitations, new members and confirmed access requests start with both.
 */
export const DEFAULT_MEMBER_RIGHTS: readonly string[] = ["read", "write"];

/** Limits against mass mailing. */
export const INVITATION_LIMITS = {
  /** Mails (invitations and resends) per Submit and hour. */
  perSubmitPerHour: 30,
  /** Minutes between two mails to the same address, across all Submits. */
  sameAddressMinutes: 10,
  /** Send times kept per invitation (enough for the hourly limit). */
  keptSends: 30,
} as const;

const MAX_NAME_LENGTH = 100;

export interface InvitationInput {
  /** Trimmed and lower-case. */
  emailAddress: string;
  firstName: string | null;
  lastName: string | null;
  /** Rights for the Submit; always includes "read". */
  rights: string[];
}

export { normalizeEmailAddress };

/** Mongo regex for one e-mail address, any upper/lower case. */
export function emailAddressRegex(email: string): {
  $regex: string;
  $options: string;
} {
  return {
    $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
    $options: "i",
  };
}

/** "Anna Maria Berger" → first name "Anna", last name "Maria Berger". */
export function splitName(value: unknown): {
  firstName: string | null;
  lastName: string | null;
} {
  if (typeof value !== "string") return { firstName: null, lastName: null };
  const name = value.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
  if (!name) return { firstName: null, lastName: null };
  const space = name.indexOf(" ");
  return space === -1
    ? { firstName: name, lastName: null }
    : { firstName: name.slice(0, space), lastName: name.slice(space + 1) };
}

/** Name and phone as the customer typed them into the questionnaire. */
export function customerFromForm(data: unknown): {
  firstName: string | null;
  lastName: string | null;
  phoneNumber: string | null;
} {
  return {
    ...splitName(formInputValue(data, "submit-form-name")),
    phoneNumber:
      formInputValue(data, "submit-form-telephone").slice(0, 50) || null,
  };
}

/**
 * Rights an invitation may carry: the member rights of the dashboard
 * (Lesen, Schreiben, Rechte zuteilen). Whoever is invited may at least read
 * the Submit, so "read" is always added. Unknown values are dropped.
 */
export function normalizeInvitationRights(value: unknown): string[] {
  const wanted = new Set(
    (Array.isArray(value) ? value : []).filter(
      (right): right is string =>
        typeof right === "string" &&
        (MEMBER_RIGHTS as readonly string[]).includes(right)
    )
  );
  wanted.add("read");
  return MEMBER_RIGHTS.filter((right) => wanted.has(right));
}

/**
 * Body of POST …/invitations: `{ emailAddress, name?, rights? }`. Without
 * `rights` the person gets DEFAULT_MEMBER_RIGHTS.
 */
export function parseInvitationInput(
  body: unknown
): InvitationInput | { error: string } {
  const input = (body && typeof body === "object" ? body : {}) as {
    emailAddress?: unknown;
    name?: unknown;
    rights?: unknown;
  };
  const emailAddress = normalizeEmailAddress(input.emailAddress);
  if (!emailAddress) {
    return { error: "Bitte eine gültige E-Mail-Adresse angeben." };
  }
  return {
    emailAddress,
    ...splitName(input.name),
    rights: normalizeInvitationRights(
      input.rights === undefined ? DEFAULT_MEMBER_RIGHTS : input.rights
    ),
  };
}

export type InvitationLimitResult =
  | { ok: true }
  | {
      ok: false;
      /** "submit": too many mails in this Submit; "address": too soon again. */
      reason: "submit" | "address";
      retryAfterSeconds: number;
    };

/**
 * May another mail go out now? `submitSends` are the send times of every
 * invitation of this Submit, `addressSends` those to this e-mail address in
 * any Submit.
 */
export function checkInvitationLimits(input: {
  now: Date;
  submitSends: Date[];
  addressSends: Date[];
}): InvitationLimitResult {
  const now = input.now.getTime();
  const hour = 60 * 60 * 1000;
  const addressWindow = INVITATION_LIMITS.sameAddressMinutes * 60 * 1000;

  const lastToAddress = Math.max(
    -Infinity,
    ...input.addressSends.map((date) => new Date(date).getTime())
  );
  if (now - lastToAddress < addressWindow) {
    return {
      ok: false,
      reason: "address",
      retryAfterSeconds: Math.ceil(
        (lastToAddress + addressWindow - now) / 1000
      ),
    };
  }

  const recent = input.submitSends
    .map((date) => new Date(date).getTime())
    .filter((time) => now - time < hour)
    .sort((a, b) => a - b);
  if (recent.length >= INVITATION_LIMITS.perSubmitPerHour) {
    // Free again once the oldest of the counted mails is an hour old.
    const oldestCounted =
      recent[recent.length - INVITATION_LIMITS.perSubmitPerHour];
    return {
      ok: false,
      reason: "submit",
      retryAfterSeconds: Math.ceil((oldestCounted + hour - now) / 1000),
    };
  }
  return { ok: true };
}

/** German message for a refused mail. */
export function invitationLimitMessage(
  result: Extract<InvitationLimitResult, { ok: false }>
): string {
  const minutes = Math.max(1, Math.ceil(result.retryAfterSeconds / 60));
  return result.reason === "address"
    ? `An diese Adresse ging gerade erst eine E-Mail. Bitte in ${minutes} Minuten noch einmal versuchen.`
    : `In diesem Projekt gingen in der letzten Stunde schon ${INVITATION_LIMITS.perSubmitPerHour} Einladungen hinaus. Bitte in ${minutes} Minuten noch einmal versuchen.`;
}

/**
 * The members of a Submit with this user added, or with the invited rights
 * added to the ones they already have (rights are never taken away here).
 * A user is found by Mongo user id, or by Clerk id for old entries without
 * one. All other entries stay exactly as they are.
 */
export function addMemberRights(
  members: MemberAccessShape[] | null | undefined,
  member: { userUid: string; userAuthId: string | null; rights: string[] },
  now: Date
): Record<string, unknown>[] {
  let found = false;
  const result: Record<string, unknown>[] = (members ?? []).map((entry) => {
    const sameUser =
      (entry.userUid != null && String(entry.userUid) === member.userUid) ||
      (!!member.userAuthId && entry.userAuthId === member.userAuthId);
    if (!sameUser || found) return { ...entry };
    found = true;
    return {
      ...entry,
      userUid: member.userUid,
      ...(member.userAuthId ? { userAuthId: member.userAuthId } : {}),
      rights: orderRights([...(entry.rights ?? []), ...member.rights]),
      modifiedAt: now,
    };
  });
  if (!found) {
    result.push({
      userUid: member.userUid,
      ...(member.userAuthId ? { userAuthId: member.userAuthId } : {}),
      rights: orderRights(member.rights),
      modifiedAt: now,
    });
  }
  return result;
}

/** True if `addMemberRights` would add nothing for this user. */
export function hasAllRights(
  members: MemberAccessShape[] | null | undefined,
  userUid: string,
  rights: string[]
): boolean {
  const entry = (members ?? []).find(
    (member) => member.userUid != null && String(member.userUid) === userUid
  );
  return (
    !!entry && rights.every((right) => (entry.rights ?? []).includes(right))
  );
}

/** The members without this user (matched by Mongo user id). */
export function removeMember(
  members: MemberAccessShape[] | null | undefined,
  userUid: string
): Record<string, unknown>[] {
  return (members ?? [])
    .filter(
      (member) =>
        !(member.userUid != null && String(member.userUid) === userUid)
    )
    .map((member) => ({ ...member }));
}

/** Without duplicates, the dashboard rights first (old rights are kept). */
function orderRights(rights: string[]): string[] {
  const unique = Array.from(new Set(rights));
  const known = MEMBER_RIGHTS as readonly string[];
  return [
    ...known.filter((right) => unique.includes(right)),
    ...unique.filter((right) => !known.includes(right)),
  ];
}

/**
 * Mongo update that adds a Clerk id to the member entries of these users
 * that have none yet (Submits, steps, chats and vaults all store members the
 * same way). Used when an account takes over users that were pre-created by
 * an invitation or the funnel. Member lists are free-form, so a user id may
 * be stored as string or ObjectId: pass `toObjectId` to match both.
 */
export function memberLinkUpdate(
  dbUserIds: string[],
  clerkUserId: string,
  toObjectId?: (id: string) => unknown
): {
  filter: Record<string, unknown>;
  update: Record<string, unknown>;
  options: { arrayFilters: Record<string, unknown>[] };
} {
  const ids = Array.from(new Set(dbUserIds.filter(Boolean))).flatMap((id) =>
    toObjectId ? [id, toObjectId(id)] : [id]
  );
  const withoutAccount = { $in: [null, ""] };
  return {
    filter: {
      members: {
        $elemMatch: { userUid: { $in: ids }, userAuthId: withoutAccount },
      },
    },
    update: { $set: { "members.$[member].userAuthId": clerkUserId } },
    options: {
      arrayFilters: [
        {
          "member.userUid": { $in: ids },
          "member.userAuthId": withoutAccount,
        },
      ],
    },
  };
}

/**
 * Links in the mails. They start at the address the inviter used, so an
 * invitation sent from a preview stays in that preview.
 */
export function invitationLinks(input: {
  origin: string;
  locale: string;
  submitId: string;
}): { projectUrl: string; signUpUrl: string } {
  const origin = input.origin.replace(/\/+$/, "");
  const projectUrl = `${origin}/${input.locale}/dashboard/submits/${input.submitId}/steps`;
  const signUpUrl = `${origin}/${input.locale}/sign-up?redirect_url=${encodeURIComponent(projectUrl)}`;
  return { projectUrl, signUpUrl };
}

/** The same for somebody who becomes the admin of a company. */
export function companyInvitationLinks(input: {
  origin: string;
  locale: string;
}): { dashboardUrl: string; signUpUrl: string } {
  const start = `${input.origin.replace(/\/+$/, "")}/${input.locale}`;
  const dashboardUrl = `${start}/dashboard`;
  return {
    dashboardUrl,
    signUpUrl: `${start}/sign-up?redirect_url=${encodeURIComponent(dashboardUrl)}`,
  };
}

/** Fields `submitHeading` reads: load them wherever it is used. */
export const SUBMIT_HEADING_FIELDS = "title data manual";

/**
 * Name of a Submit as the project page shows it on top ("Titel – Name", see
 * getSubmitTitle in the dashboard UI): the title and the customer's name
 * from the form (or as entered by hand), else the name alone.
 */
export function submitHeading(submit: {
  title?: string | null;
  data?: unknown;
  manual?: unknown;
}): string {
  const customerName =
    formInputValue(submit?.data, "submit-form-name") ||
    manualCustomerName(submit);
  if (submit?.title) {
    return customerName ? `${submit.title} – ${customerName}` : submit.title;
  }
  return customerName || "Projekt";
}

function formInputValue(data: unknown, formUid: string): string {
  const questions = Object.values(
    (data && typeof data === "object" ? data : {}) as Record<
      string,
      { form?: Record<string, unknown> }
    >
  );
  for (const question of questions) {
    const form = Object.values(
      (question?.form ?? {}) as Record<
        string,
        { uid?: string; selected?: { inputValue?: unknown } }
      >
    ).find((entry) => entry?.uid === formUid);
    const value = form?.selected?.inputValue;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** "Anna Berger", else the e-mail address. */
export function personLabel(
  person:
    | {
        firstName?: string | null;
        lastName?: string | null;
        emailAddress?: string | null;
      }
    | null
    | undefined
): string {
  const name = [person?.firstName, person?.lastName]
    .filter((part) => part && part.trim())
    .join(" ")
    .trim();
  return name || person?.emailAddress || "";
}
