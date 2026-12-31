import { clerkClient } from "@clerk/nextjs/server";
import {
  type AccessContext,
  ADMIN_RIGHTS,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  companyLimits,
  requireRoom,
} from "@com.synergy/frontend-backend-dashboard/billing/limits";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  currentCompanyId,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import {
  comesViaCompany,
  companiesByAccount,
  hasOtherAdmin,
  joinViaCompany,
  membersById,
  removeMember,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { leaveJobs } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import {
  type CompanyAccount,
  type CompanySignIn,
  isAccountOf,
  type Metadata,
  newcomerRights,
  SIGN_IN_PROVIDERS,
  type SignInProvider,
} from "@com.synergy/frontend-backend-dashboard/portal/signInRules";
import {
  companiesOfOrganizations,
  forgetSignIn,
  keepOrganization,
  loadSignIn,
  saveConnection,
} from "@com.synergy/frontend-backend-dashboard/portal/signInStore";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { recordAudit, recordChanges } from "./_audit";
import { loadDbUser } from "./_auth";
import { leaveProjects } from "./_memberAccounts";

/**
 * „Anmelden mit dem Firmenkonto“ at Clerk: one organization for each company
 * that sets it up, with one SAML connection. The organization only says who
 * came through the connection; nobody gets a role there.
 *
 * Read on 31.12.2026: clerk.com/docs/guides/organizations/add-members/sso,
 * …/enterprise-connections/directory-sync and …/account-linking.
 */

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/** Clerk said no: not switched on there, or it does not like the values. */
export class SignInRefused extends Error {
  constructor(readonly status: unknown) {
    super(`The login service refused: ${String(status)}`);
    this.name = "SignInRefused";
  }
}

async function atClerk<T>(
  work: (client: Awaited<ReturnType<typeof clerkClient>>) => Promise<T>
): Promise<T> {
  try {
    return await work(await clerkClient());
  } catch (error) {
    const status = (error as { status?: unknown } | null)?.status;
    console.error("COMPANY_SIGN_IN_REFUSED", status, error);
    throw new SignInRefused(status);
  }
}

/** The organization of the company, made the first time it is needed. */
async function organizationOf(name: string): Promise<string> {
  const { organizationId } = await loadSignIn();
  if (organizationId) return organizationId;
  const created = await atClerk((client) =>
    client.organizations.createOrganization({ name })
  );
  if (await keepOrganization(created.id)) return created.id;
  // Somebody else was faster: theirs counts, this one goes again.
  await atClerk((client) =>
    client.organizations.deleteOrganization(created.id)
  );
  return (await loadSignIn()).organizationId!;
}

/** Makes the connection; nobody signs in with it before it is switched on. */
export async function createConnection(
  companyName: string,
  domain: string,
  provider: SignInProvider
): Promise<void> {
  const organizationId = await organizationOf(companyName);
  const connection = await atClerk((client) =>
    client.samlConnections.createSamlConnection({
      name: companyName,
      provider: SIGN_IN_PROVIDERS[provider].slug,
      domain,
      organizationId,
    })
  );
  await saveConnection({
    provider,
    connectionId: connection.id,
    acsUrl: connection.acsUrl,
    entityId: connection.spEntityId,
  });
}

export async function changeConnection(
  connectionId: string,
  change: Metadata | { isActive: boolean }
): Promise<void> {
  await atClerk((client) =>
    client.samlConnections.updateSamlConnection(
      connectionId,
      "isActive" in change
        ? { active: change.isActive }
        : "metadata" in change
          ? { idpMetadata: change.metadata }
          : { idpMetadataUrl: change.metadataUrl }
    )
  );
  await saveConnection(
    "isActive" in change
      ? change
      : {
          hasMetadata: true,
          metadataUrl: "metadataUrl" in change ? change.metadataUrl : "",
        }
  );
}

/**
 * Ends it for good. First at Clerk: if that fails nothing changed, and
 * nobody is left with a way in that no longer works.
 */
export async function endCompanySignIn(): Promise<void> {
  const { organizationId, signIn } = await loadSignIn();
  const connectionId = signIn?.connectionId;
  if (connectionId) {
    await goneIsFine(() =>
      atClerk((client) =>
        client.samlConnections.deleteSamlConnection(connectionId)
      )
    );
  }
  await forgetSignIn();
  if (organizationId) {
    await goneIsFine(() =>
      atClerk((client) =>
        client.organizations.deleteOrganization(organizationId)
      )
    );
  }
}

const isGone = (error: unknown): boolean =>
  (error as { status?: unknown } | null)?.status === 404;

async function goneIsFine(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (!isGone(error)) throw error;
  }
}

/* Who comes and goes --------------------------------------------------- */

/** Every kind of company account, also from a newer version of Clerk. */
function accountsOf(user: {
  samlAccounts?: {
    active: boolean;
    samlConnection: { id: string; domain: string } | null;
  }[];
  raw?: unknown;
}): CompanyAccount[] {
  const enterprise = (
    user.raw as {
      enterprise_accounts?: {
        active?: boolean;
        enterprise_connection?: { id?: string; domain?: string } | null;
      }[];
    } | null
  )?.enterprise_accounts;
  return [
    ...(user.samlAccounts ?? []).map(({ active, samlConnection }) => ({
      connectionId: samlConnection?.id ?? null,
      domain: samlConnection?.domain ?? null,
      isActive: active,
    })),
    ...(enterprise ?? []).map(({ active, enterprise_connection }) => ({
      connectionId: enterprise_connection?.id ?? null,
      domain: enterprise_connection?.domain ?? null,
      isActive: active !== false,
    })),
  ];
}

/**
 * Brings the companies of a person in line with their accounts there. Always
 * by what Clerk says now, never by what a message claims: so a message may
 * come twice, late or in the wrong order. Throws if Clerk does not answer;
 * then the message is sent again.
 */
export async function settleAccount(clerkUserId: string): Promise<void> {
  const client = await clerkClient();
  let organizationIds: string[] = [];
  let accounts: CompanyAccount[] = [];
  try {
    const [memberships, account] = await Promise.all([
      client.users.getOrganizationMembershipList({
        userId: clerkUserId,
        limit: 100,
      }),
      client.users.getUser(clerkUserId),
    ]);
    organizationIds = memberships.data.map(
      ({ organization }) => organization.id
    );
    accounts = accountsOf(account);
  } catch (error) {
    // Deleted there: what they had through it ends as well.
    if (!isGone(error)) throw error;
  }
  const found = await companiesOfOrganizations(organizationIds);
  const comesFrom = Array.from(found).filter(([, signIn]) =>
    isAccountOf(signIn, accounts)
  );
  const user = await findUser(clerkUserId, comesFrom.length > 0);
  if (!user) return;
  const actor = { userId: clerkUserId, dbUserId: String(user._id) };
  // Only who is no longer in the organization is out: when a connection is
  // replaced everybody loses the account for a while.
  const before = await companiesByAccount(user._id, "viaCompany");
  for (const companyId of before.filter((id) => !found.has(id))) {
    await runAsCompany(companyId, () => letOut(actor));
  }
  for (const [companyId, signIn] of comesFrom) {
    await runAsCompany(companyId, () => letIn(actor, signIn));
  }
}

/**
 * Somebody was invited who may have an account of the company already. Never
 * stops the invitation: signing in settles it as well.
 */
export async function noticeCompanyAccount(clerkUserId: string): Promise<void> {
  try {
    if ((await loadSignIn()).organizationId) await settleAccount(clerkUserId);
  } catch (error) {
    console.error("COMPANY_ACCOUNT_NOT_ASKED", error);
  }
}

/** Only made if there is a company to put them into. */
async function findUser(
  clerkUserId: string,
  mayCreate: boolean
): Promise<{ _id: unknown } | null> {
  if (mayCreate) return loadDbUser(clerkUserId);
  return User.findOne({ createdUserAuthId: clerkUserId }, "_id").lean<{
    _id: unknown;
  }>();
}

async function letIn(actor: Actor, signIn: CompanySignIn): Promise<void> {
  const accessRights = newcomerRights(signIn.role);
  const outcome = await joinViaCompany(
    actor.dbUserId,
    accessRights,
    // Somebody new only as long as the company may use it and is running.
    async () => (await mayUseSignIn()) && !(await requireRoom("users"))
  );
  if (outcome === "joined") {
    await recordAudit(
      actor,
      { entityType: "user", entityId: actor.dbUserId },
      "update",
      { accessRights: [], montageTeamId: null },
      { accessRights, montageTeamId: null }
    );
  }
  if (outcome === "noRoom") {
    await note(
      actor,
      "Nicht aufgenommen: Im Paket ist kein Platz, oder es enthält diese Anmeldung nicht"
    );
  }
}

/** The plan and the switch of the company of the frame. */
export async function mayUseSignIn(): Promise<boolean> {
  const [company, isOn, limits] = await Promise.all([
    findCompany(currentCompanyId()),
    isFeatureOn("singleSignOn"),
    companyLimits(),
  ]);
  return company?.state === "active" && isOn && limits.singleSignOn;
}

/** Lost the account of the company: out at once, also of its projects. */
async function letOut(actor: Actor): Promise<void> {
  const { dbUserId } = actor;
  const { organizationId } = await loadSignIn();
  if (!organizationId || !(await comesViaCompany(dbUserId))) return;
  // The whole organization was deleted: nobody of the company goes for that.
  if (!(await isThere(organizationId))) return forgetSignIn();
  const member = (await membersById([dbUserId])).get(dbUserId);
  if (!member) return;
  if (
    member.accessRights.some((right) =>
      (ADMIN_RIGHTS as readonly string[]).includes(right)
    ) &&
    !(await hasOtherAdmin(dbUserId))
  ) {
    // Nobody could look after the company any more.
    await note(actor, "Bleibt: Sonst hätte die Firma keinen Administrator");
    return;
  }
  await removeMember(dbUserId, { mayReturn: true });
  await recordAudit(
    actor,
    { entityType: "user", entityId: dbUserId },
    "update",
    { accessRights: member.accessRights, montageTeamId: member.montageTeamId },
    { accessRights: [], montageTeamId: null }
  );
  await leaveJobs(dbUserId, actor);
  await leaveProjects({ userUid: dbUserId, userAuthId: actor.userId }, actor);
}

async function isThere(organizationId: string): Promise<boolean> {
  const client = await clerkClient();
  try {
    await client.organizations.getOrganization({ organizationId });
    return true;
  } catch (error) {
    if (isGone(error)) return false;
    throw error;
  }
}

const note = (actor: Actor, after: string): Promise<void> =>
  recordChanges(
    actor,
    { entityType: "user", entityId: actor.dbUserId },
    "update",
    "value",
    [{ key: "Firmenkonto", before: null, after }]
  );

/** The organization was deleted at Clerk: back to how it was before. */
export async function organizationGone(organizationId: string): Promise<void> {
  const found = await companiesOfOrganizations([organizationId]);
  for (const companyId of Array.from(found.keys())) {
    await runAsCompany(companyId, forgetSignIn);
  }
}
