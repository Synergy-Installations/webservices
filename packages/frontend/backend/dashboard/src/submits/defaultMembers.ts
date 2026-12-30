/**
 * Who takes part in every Anfrage from the start — pure helpers, no database.
 *
 * - The customer: the person whose e-mail address sent the Anfrage. They see
 *   it anyway (e-mail match in canReadSubmit / canBookSubmit); as a member
 *   they also show up under „Personen“.
 * - The company that handles it. For now every Anfrage goes to one company,
 *   SYNERGIE Montagen (the user with DEFAULT_COMPANY_EMAIL).
 *   `companyEmailsForSubmit` is where real matching of Anfragen and companies
 *   replaces this later.
 *
 * The server resolves the e-mail addresses to users (api/dashboard/
 * _defaultMembers.ts); the backfill script (scripts/
 * assign-default-submit-members.ts) does the same for old Anfragen.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import { CONTENT_MEMBER_RIGHTS, type MemberAccessShape } from "../auth/access";
import type { StoredMember } from "../auth/submitInput";
import { addMemberRights, DEFAULT_MEMBER_RIGHTS } from "../auth/invitations";
import { MANUAL_CREATOR_RIGHTS } from "./manualSubmit";

/** The company that gets every Anfrage for now. */
export const DEFAULT_COMPANY_EMAIL = "office@synergie.cc";

/** The company runs the Anfrage: read, write and hand out rights. */
export const COMPANY_RIGHTS: readonly string[] = MANUAL_CREATOR_RIGHTS;

/** The customer, like an invited participant: read and write. */
export const CUSTOMER_RIGHTS: readonly string[] = DEFAULT_MEMBER_RIGHTS;

/** In steps, chats and vaults the company may do everything, too. */
export const COMPANY_CONTENT_RIGHTS: readonly string[] = CONTENT_MEMBER_RIGHTS;

/** A user resolved for an e-mail address (Mongo id, Clerk id if any). */
export interface DefaultMemberUser {
  userUid: string;
  userAuthId: string | null;
}

/**
 * E-mail addresses of the companies an Anfrage goes to. Today always
 * SYNERGIE Montagen; the Anfrage is passed for the matching to come.
 */
export function companyEmailsForSubmit(_submit?: unknown): string[] {
  return [DEFAULT_COMPANY_EMAIL];
}

/** True for the address of a company that gets Anfragen automatically. */
export function isAssignedCompanyEmail(value: unknown): boolean {
  const email = normalizeEmailAddress(value);
  if (!email) return false;
  return companyEmailsForSubmit().some(
    (company) => normalizeEmailAddress(company) === email
  );
}

/**
 * The members of an Anfrage with the companies and the customer added.
 * Existing entries keep their rights (addMemberRights only adds), so this
 * can run any number of times. The companies come first; if the customer
 * is a company's user too, they keep the company's rights.
 */
export function withDefaultMembers(
  members: MemberAccessShape[] | null | undefined,
  people: {
    customer?: DefaultMemberUser | null;
    companies: readonly DefaultMemberUser[];
  },
  now: Date
): Record<string, unknown>[] {
  let result: Record<string, unknown>[] = (members ?? []).map((entry) => ({
    ...entry,
  }));
  for (const company of people.companies) {
    result = addMemberRights(
      result,
      { ...company, rights: [...COMPANY_RIGHTS] },
      now
    );
  }
  if (people.customer) {
    result = addMemberRights(
      result,
      { ...people.customer, rights: [...CUSTOMER_RIGHTS] },
      now
    );
  }
  return result;
}

/** True if `withDefaultMembers` would change nothing. */
export function hasDefaultMembers(
  members: MemberAccessShape[] | null | undefined,
  people: {
    customer?: DefaultMemberUser | null;
    companies: readonly DefaultMemberUser[];
  }
): boolean {
  const has = (person: DefaultMemberUser, rights: readonly string[]) => {
    const entry = (members ?? []).find(
      (member) =>
        (member.userUid != null && String(member.userUid) === person.userUid) ||
        (!!person.userAuthId && member.userAuthId === person.userAuthId)
    );
    return (
      !!entry &&
      String(entry.userUid) === person.userUid &&
      (!person.userAuthId || entry.userAuthId === person.userAuthId) &&
      rights.every((right) => (entry.rights ?? []).includes(right))
    );
  };
  return (
    people.companies.every((company) => has(company, COMPANY_RIGHTS)) &&
    (!people.customer || has(people.customer, CUSTOMER_RIGHTS))
  );
}

/**
 * The companies as members of a new step, chat or vault (e.g. the steps of
 * the templates), so they get the mails of its chat.
 */
export function companyContentMembers(
  companies: readonly DefaultMemberUser[],
  now: Date
): StoredMember[] {
  return companies.map((company) => ({
    userUid: company.userUid,
    ...(company.userAuthId ? { userAuthId: company.userAuthId } : {}),
    rights: [...COMPANY_CONTENT_RIGHTS],
    modifiedAt: now,
  }));
}
