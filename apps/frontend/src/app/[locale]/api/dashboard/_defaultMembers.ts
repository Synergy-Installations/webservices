import { normalizeEmailAddress } from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  companyEmailsForSubmit,
  DefaultMemberUser,
  isAssignedCompanyEmail,
} from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import { ADMIN_RIGHTS } from "@com.synergy/frontend-backend-dashboard/access";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { membersWithRights } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { clerkTimeLimit, resolveInvitee } from "./_invitations";

export interface CustomerPerson {
  firstName: string | null;
  lastName: string | null;
  phoneNumber: string | null;
}

/**
 * Whom every new Anfrage of this company goes to, besides the customer: for
 * the operator its office by e-mail, for other companies their first admin.
 */
async function officeOfCompany(
  submit: unknown,
  resolve: (emailAddress: string | null) => Promise<DefaultMemberUser | null>
): Promise<DefaultMemberUser[]> {
  if (!isOperatorId(currentCompanyId())) {
    const user = await firstAdmin();
    return user
      ? [
          {
            userUid: String(user._id),
            userAuthId: user.createdUserAuthId ?? null,
          },
        ]
      : [];
  }
  const office: DefaultMemberUser[] = [];
  for (const email of companyEmailsForSubmit(submit)) {
    const user = await resolve(normalizeEmailAddress(email));
    if (user) office.push(user);
  }
  return office;
}

async function firstAdmin(): Promise<{
  _id: unknown;
  createdUserAuthId?: string | null;
} | null> {
  const [admin] = await membersWithRights(ADMIN_RIGHTS);
  return admin
    ? User.findById(admin.userId, "createdUserAuthId").lean<{
        _id: unknown;
        createdUserAuthId?: string | null;
      }>()
    : null;
}

/** Is this the one `officeOfCompany` stands for? For the list of people. */
export async function officeCheck(): Promise<
  (user: { _id: unknown; emailAddress?: string | null }) => boolean
> {
  if (isOperatorId(currentCompanyId())) {
    return (user) => isAssignedCompanyEmail(user.emailAddress);
  }
  const [admin] = await membersWithRights(ADMIN_RIGHTS);
  return (user) => String(user._id) === admin?.userId;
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
  const companies = await officeOfCompany(input.submit, (emailAddress) =>
    resolve(emailAddress, "company")
  ).catch((error) => {
    console.error("DEFAULT_MEMBERS_FAILED", "company", error);
    return [];
  });
  return { customer, companies };
}
