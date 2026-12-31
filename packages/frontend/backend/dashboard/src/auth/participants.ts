/**
 * Who takes part in a step or chat — pure helpers for the mails, no
 * database. Rules for what each participant may do: access.ts.
 */
import { hasAnyRight, MemberAccessShape, STAFF_RIGHTS } from "./access";
import { toObjectIdString } from "./submitInput";

/** Members who may read it, by Mongo user id. */
export function readerIds(
  members: MemberAccessShape[] | null | undefined
): string[] {
  const ids: string[] = [];
  for (const member of members ?? []) {
    const id = toObjectIdString(member.userUid);
    if (id && (member.rights ?? []).includes("read")) ids.push(id);
  }
  return ids;
}

/**
 * Who gets a mail about a new message in a step or chat: its members who
 * may read it and, if it is public, the members of the Anfrage who may read
 * it. Never the sender. Mongo user ids, each once.
 */
export function messageRecipientIds(input: {
  content: { visibility?: string; members?: MemberAccessShape[] | null };
  submitMembers?: MemberAccessShape[] | null;
  senderDbUserId?: string | null;
}): string[] {
  const ids = new Set(readerIds(input.content.members));
  if (input.content.visibility === "public") {
    for (const id of readerIds(input.submitMembers)) ids.add(id);
  }
  const sender = toObjectIdString(input.senderDbUserId);
  if (sender) ids.delete(sender);
  return Array.from(ids);
}

/** The same people with the same rights, in any order. */
export function sameMembers(
  one: readonly MemberAccessShape[] | null | undefined,
  other: readonly MemberAccessShape[] | null | undefined
): boolean {
  const written = (members: typeof one) =>
    (members ?? [])
      .map(
        ({ userUid, userAuthId, rights }) =>
          `${toObjectIdString(userUid) ?? userAuthId}:${[...(rights ?? [])].sort()}`
      )
      .sort()
      .join("|");
  return written(one) === written(other);
}

/**
 * „Personen bearbeiten“ sends the whole list, and as `previousMembers` the
 * list it started from. True if somebody else changed it since.
 */
export function membersChangedSince(
  body: unknown,
  stored: readonly MemberAccessShape[] | null | undefined
): boolean {
  const seen = (body as { previousMembers?: unknown } | null)?.previousMembers;
  return Array.isArray(seen) && !sameMembers(seen, stored);
}

/**
 * Would the office miss this message? Steps from a template have no members
 * until someone is added, so what a customer or Subfirma writes there could
 * reach nobody in the office. True if neither the sender nor anyone who gets
 * the mail belongs to it (STAFF_RIGHTS); then the admins get it.
 */
export function officeMissesMessage(input: {
  sender: { accessRights?: unknown } | null | undefined;
  recipients: { accessRights?: unknown }[];
}): boolean {
  return ![input.sender, ...input.recipients].some((person) =>
    hasAnyRight(person?.accessRights, STAFF_RIGHTS)
  );
}

/**
 * Members newly added to a step (by user id), e.g. for the mail "Sie wurden
 * dem Schritt … zugewiesen". Not who added them.
 */
export function addedMemberIds(
  before: MemberAccessShape[] | null | undefined,
  after: MemberAccessShape[] | null | undefined,
  addedByDbUserId?: string | null
): string[] {
  const known = new Set(
    (before ?? [])
      .map((member) => toObjectIdString(member.userUid))
      .filter(Boolean)
  );
  const self = toObjectIdString(addedByDbUserId);
  const added = new Set<string>();
  for (const member of after ?? []) {
    const id = toObjectIdString(member.userUid);
    if (id && !known.has(id) && id !== self) added.add(id);
  }
  return Array.from(added);
}

/** Whether an entry is one of `people`, by Mongo user id or Clerk id. */
const isOneOf = (people: MemberAccessShape[], entry: MemberAccessShape) =>
  people.some(
    (person) =>
      (person.userUid != null &&
        String(person.userUid) === String(entry.userUid)) ||
      (!!person.userAuthId && person.userAuthId === entry.userAuthId)
  );

/**
 * Members a save takes off the Anfrage. Never the customer, who stays part of
 * the project through the e-mail address.
 */
export function removedMembers(
  before: MemberAccessShape[] | null | undefined,
  after: MemberAccessShape[] | null | undefined,
  customerId?: string | null
): MemberAccessShape[] {
  const staying = [
    ...(after ?? []),
    ...(customerId ? [{ userUid: customerId }] : []),
  ];
  return (before ?? []).filter((member) => !isOneOf(staying, member));
}

/**
 * The members of a step, chat or vault without these people; null if none of
 * them is in it.
 */
export function withoutMembers<T extends MemberAccessShape>(
  members: T[] | null | undefined,
  people: MemberAccessShape[]
): T[] | null {
  const rest = (members ?? []).filter((member) => !isOneOf(people, member));
  return rest.length === (members ?? []).length ? null : rest;
}

/**
 * Steps, chats and vaults are given to people of the project only: the
 * members of the Anfrage, its customer and who assigns them (e.g. the admin,
 * for the mails). Returns the ids in `added` that are none of these.
 */
export function idsOutsideProject(
  added: string[],
  project: {
    submitMembers?: MemberAccessShape[] | null;
    customerId?: string | null;
    assignedByDbUserId?: string | null;
  }
): string[] {
  const allowed = new Set<string>();
  for (const member of project.submitMembers ?? []) {
    const id = toObjectIdString(member.userUid);
    if (id) allowed.add(id);
  }
  for (const value of [project.customerId, project.assignedByDbUserId]) {
    const id = toObjectIdString(value);
    if (id) allowed.add(id);
  }
  return added.filter((id) => !allowed.has(id));
}

/**
 * Links in the dashboard mails. They start at the address the request came
 * from, so a mail sent from a preview stays in that preview.
 */
export function dashboardLinks(input: {
  origin: string;
  locale: string;
  submitId: string;
}) {
  const origin = input.origin.replace(/\/+$/, "");
  const project = `${origin}/${input.locale}/dashboard/submits/${input.submitId}`;
  return {
    /** The Anfrage itself. */
    projectUrl: project,
    stepUrl: (stepId: string) => `${project}/steps/${stepId}/general`,
    stepChatUrl: (stepId: string) => `${project}/steps/${stepId}/chat`,
    chatUrl: (chatId: string) => `${project}/chats/${chatId}/messages`,
    membersUrl: `${project}/members`,
    /** Registration, then on to `target` (for people without an account). */
    signUpUrl: (target: string) =>
      `${origin}/${input.locale}/sign-up?redirect_url=${encodeURIComponent(target)}`,
  };
}
