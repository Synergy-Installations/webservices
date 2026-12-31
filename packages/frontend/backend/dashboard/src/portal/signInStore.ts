/**
 * „Anmelden mit dem Firmenkonto“ in the database, in the company of the
 * frame. The calls to Clerk are in api/dashboard/_companySignIn.ts. Server
 * only.
 */
import { randomBytes } from "node:crypto";
import CompanyModel, { type CompanyInterface } from "../db/models/company";
import { dns, type Dns } from "../companies/outside";
import { clearCompanyCache } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import {
  forgetCompanyAccounts,
  letEverybodyIn,
  settleSignIn,
} from "../platform/companyMembers";
import {
  type CompanySignIn,
  signInProof,
  type SignInRulesInput,
} from "./signInRules";

export interface StoredSignIn {
  organizationId: string | null;
  signIn: CompanySignIn | null;
}

const read = (doc: CompanyInterface | null): StoredSignIn => ({
  organizationId: doc?.clerkOrganizationId ?? null,
  signIn: doc?.signIn ?? null,
});

export async function loadSignIn(): Promise<StoredSignIn> {
  return read(
    await CompanyModel.findById(
      currentCompanyId(),
      "clerkOrganizationId signIn"
    ).lean<CompanyInterface>()
  );
}

/** Another domain; what was proved for the one before no longer counts. */
export async function saveMailDomain(domain: string): Promise<void> {
  await CompanyModel.updateOne(
    { _id: currentCompanyId() },
    {
      $set: {
        signIn: {
          domain,
          token: randomBytes(16).toString("hex"),
          provenAt: null,
          provider: null,
          connectionId: null,
          acsUrl: "",
          entityId: "",
          metadataUrl: "",
          hasMetadata: false,
          isActive: false,
          role: "installer",
          only: false,
          emergencyIds: [],
        } satisfies CompanySignIn,
      },
    }
  );
}

/** Looks for the DNS entry. "taken": another company proved it before. */
export async function proveMailDomain(
  signIn: CompanySignIn,
  /** Tests look into their own list. */
  lookUp: Pick<Dns, "txt"> = dns
): Promise<"proven" | "missing" | "taken"> {
  const { name, value } = signInProof(signIn);
  const entries = await lookUp.txt(name);
  if (!entries.some((entry) => entry.trim() === value)) return "missing";
  try {
    await CompanyModel.updateOne(
      { _id: currentCompanyId(), "signIn.token": signIn.token },
      { $set: { "signIn.provenAt": new Date() } }
    );
    return "proven";
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return "taken";
    throw error;
  }
}

/** False if the company got one at the same moment. */
export async function keepOrganization(
  organizationId: string
): Promise<boolean> {
  const { matchedCount } = await CompanyModel.updateOne(
    {
      _id: currentCompanyId(),
      clerkOrganizationId: null,
    },
    { $set: { clerkOrganizationId: organizationId } }
  );
  return matchedCount > 0;
}

export async function saveConnection(
  change: Partial<
    Pick<
      CompanySignIn,
      | "provider"
      | "connectionId"
      | "acsUrl"
      | "entityId"
      | "metadataUrl"
      | "hasMetadata"
      | "isActive"
    >
  >
): Promise<void> {
  await CompanyModel.updateOne(
    { _id: currentCompanyId() },
    {
      $set: Object.fromEntries(
        Object.entries(change).map(([key, value]) => [`signIn.${key}`, value])
      ),
    }
  );
}

export async function saveSignInRules(rules: SignInRulesInput): Promise<void> {
  await CompanyModel.updateOne(
    { _id: currentCompanyId() },
    {
      $set: {
        "signIn.role": rules.role,
        "signIn.only": rules.only,
        "signIn.emergencyIds": rules.emergencyIds,
      },
    }
  );
  clearCompanyCache();
  await (rules.only ? settleSignIn() : letEverybodyIn());
}

/**
 * Everything about it goes; the people stay, with the rights they have.
 * First here, so that what Clerk reports afterwards finds no company.
 */
export async function forgetSignIn(): Promise<void> {
  await CompanyModel.updateOne(
    { _id: currentCompanyId() },
    { $unset: { clerkOrganizationId: 1, signIn: 1 } }
  );
  clearCompanyCache();
  await forgetCompanyAccounts();
}

/** The companies behind these organizations. */
export async function companiesOfOrganizations(
  organizationIds: readonly string[]
): Promise<Map<string, CompanySignIn>> {
  if (!organizationIds.length) return new Map();
  const found = await CompanyModel.find(
    { clerkOrganizationId: { $in: organizationIds } },
    "signIn"
  ).lean<CompanyInterface[]>();
  return new Map(
    found.flatMap(({ _id, signIn }) => (signIn ? [[_id, signIn]] : []))
  );
}
