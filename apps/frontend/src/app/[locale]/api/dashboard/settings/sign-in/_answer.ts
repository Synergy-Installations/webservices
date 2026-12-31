import User from "@com.synergy/frontend-backend-dashboard/user";
import { ADMIN_RIGHTS } from "@com.synergy/frontend-backend-dashboard/access";
import { companyLimits } from "@com.synergy/frontend-backend-dashboard/billing/limits";
import {
  listMembers,
  membersComingViaCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import {
  signInProof,
  signInStage,
  type SignInView,
} from "@com.synergy/frontend-backend-dashboard/portal/signInRules";
import { loadSignIn } from "@com.synergy/frontend-backend-dashboard/portal/signInStore";
import { json } from "../../_auth";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

interface StoredName {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
}

const nameOf = (user: StoredName | undefined): string =>
  [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
  user?.emailAddress ||
  say("Unbekannt");

/** What the card „Anmeldung“ shows. */
async function loadSignInView(): Promise<SignInView> {
  const [{ signIn }, limits, members, viaCompany] = await Promise.all([
    loadSignIn(),
    companyLimits(),
    listMembers(),
    membersComingViaCompany(),
  ]);
  const users = await User.find(
    { _id: { $in: members.map(({ userId }) => userId) } },
    "firstName lastName emailAddress"
  ).lean<StoredName[]>();
  const known = new Map(users.map((user) => [String(user._id), user]));
  const isAdmin = (rights: readonly string[]) =>
    rights.some((right) => (ADMIN_RIGHTS as readonly string[]).includes(right));
  return {
    isInPlan: limits.singleSignOn,
    stage: signInStage(signIn),
    domain: signIn?.domain ?? "",
    entry: signIn ? signInProof(signIn) : null,
    provider: signIn?.provider ?? null,
    acsUrl: signIn?.acsUrl ?? "",
    entityId: signIn?.entityId ?? "",
    metadataUrl: signIn?.metadataUrl ?? "",
    role: signIn?.role ?? "installer",
    only: !!signIn?.only,
    emergencyIds: (signIn?.emergencyIds ?? []).map(String),
    admins: members
      .filter(({ accessRights }) => isAdmin(accessRights))
      .map(({ userId }) => {
        const user = known.get(userId);
        return {
          id: userId,
          name: nameOf(user),
          hasCompanyAddress:
            !!signIn?.domain &&
            !!user?.emailAddress?.toLowerCase().endsWith(`@${signIn.domain}`),
        };
      }),
    viaCompany: members.filter(({ userId }) => viaCompany.has(userId)).length,
    others: members
      .filter(({ userId }) => !viaCompany.has(userId))
      .map(({ userId }) => ({ id: userId, name: nameOf(known.get(userId)) })),
  };
}

export const answerSignIn = async (status = 200): Promise<Response> =>
  json({ success: true, data: await loadSignInView() }, status);
