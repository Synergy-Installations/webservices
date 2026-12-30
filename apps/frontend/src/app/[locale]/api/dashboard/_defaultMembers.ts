import { normalizeEmailAddress } from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  companyEmailsForSubmit,
  DefaultMemberUser,
} from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import { clerkTimeLimit, resolveInvitee } from "./_invitations";

export interface CustomerPerson {
  firstName: string | null;
  lastName: string | null;
  phoneNumber: string | null;
}

/**
 * The users behind the default members of a new Anfrage (see
 * `defaultMembers.ts`): the customer by the Anfrage's e-mail address and the
 * company it goes to. Each one is found like an invitee: their account,
 * else the user the funnel created for the address, else a new user without
 * account (taken over at sign-up by linkMemberEntries).
 *
 * `person` is what the customer or the office typed; it is only stored with
 * a new user, an existing one stays as it is.
 *
 * Never throws and never waits long for Clerk: the Anfrage is saved either
 * way, a person who cannot be resolved is left out and only logged.
 */
export async function resolveDefaultMembers(input: {
  emailAddress?: string | null;
  submit?: unknown;
  person?: CustomerPerson;
}): Promise<{
  customer: DefaultMemberUser | null;
  companies: DefaultMemberUser[];
}> {
  const within = clerkTimeLimit();
  const resolve = async (
    emailAddress: string | null,
    who: "customer" | "company"
  ): Promise<DefaultMemberUser | null> => {
    if (!emailAddress) return null;
    try {
      const { user, userAuthId } = await resolveInvitee(
        {
          emailAddress,
          firstName: null,
          lastName: null,
          ...(who === "customer" ? input.person : {}),
        },
        within
      );
      return { userUid: String(user._id), userAuthId };
    } catch (error) {
      console.error("DEFAULT_MEMBERS_FAILED", who, error);
      return null;
    }
  };

  const customer = await resolve(
    normalizeEmailAddress(input.emailAddress),
    "customer"
  );
  const companies: DefaultMemberUser[] = [];
  for (const email of companyEmailsForSubmit(input.submit)) {
    const company = await resolve(normalizeEmailAddress(email), "company");
    if (company) companies.push(company);
  }
  return { customer, companies };
}
