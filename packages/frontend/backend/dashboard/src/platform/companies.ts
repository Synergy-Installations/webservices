/**
 * The companies themselves: finding, listing and creating them. Server only.
 * Needs no frame; whoever asks has to look after the rights.
 *
 * Every request asks for its company, so the answers stay in memory for half
 * a minute.
 */
import mongoose, { type ClientSession } from "mongoose";
import CompanyModel, {
  newCompanyId,
  type CompanyDomain,
  type CompanyInterface,
} from "../db/models/company";
import CompanyMember from "../db/models/companyMember";
import type { AddressSwitches } from "../companies/addressRules";
import { NO_LOOK } from "../companies/look";
import {
  companyAddress,
  type CompanyState,
  type CompanySummary,
  inListOrder,
  type NewCompanyInput,
  OPERATOR_COMPANY,
} from "./companyRules";
import { runAsCompany } from "./companyContext";
import type { FeatureKey } from "./features";
import { isFeatureOn } from "./featureStore";
import { isOperatorId, OPERATOR_ID } from "./tenant";

/** What the administration shows and the mails of a company need. */
export interface CompanyDetails extends CompanySummary {
  slug: string | null;
  domains: CompanyDomain[];
  look: CompanyInterface["look"];
  createdAt: string | null;
  /** Signed up by themselves. */
  signedUp?: true;
  /** Read-only until the operator lets it in. */
  awaitsRelease?: true;
  /** Members come in with the account of the company only. */
  ownSignInOnly?: true;
  /** ISO: an admin wants it closed, and from then on it may be deleted. */
  deleteFrom?: string;
  /** ISO: the operator deleted what was in there; only the name is left. */
  deletedAt?: string;
}

const OPERATOR: CompanyDetails = {
  ...OPERATOR_COMPANY,
  slug: null,
  domains: [],
  look: NO_LOOK,
  createdAt: null,
};

/** How long another server may still answer with the old state. */
const CACHE_TTL_MS = 30_000;
/** Anybody can send any host: the memory must not grow with that. */
const MAX_ENTRIES = 1000;

class ShortMemory<T> {
  private entries = new Map<string, { value: T; at: number }>();

  async get(key: string, read: () => Promise<T>): Promise<T> {
    const known = this.entries.get(key);
    if (known && Date.now() - known.at < CACHE_TTL_MS) return known.value;
    const value = await read();
    if (this.entries.size >= MAX_ENTRIES) this.entries.clear();
    this.entries.set(key, { value, at: Date.now() });
    return value;
  }

  clear(): void {
    this.entries.clear();
  }
}

const byId = new ShortMemory<CompanyDetails | null>();
const byAddress = new ShortMemory<string | null>();
const openIds = new ShortMemory<string[]>();

export function clearCompanyCache(): void {
  byId.clear();
  byAddress.clear();
  openIds.clear();
}

async function connect(): Promise<void> {
  // Imported here: without MONGODB_URI this module still loads (tests).
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

const toDetails = (doc: CompanyInterface): CompanyDetails => ({
  id: doc._id,
  name: doc.name,
  kind: doc.kind,
  state: doc.state,
  slug: doc.slug ?? null,
  domains: (doc.domains ?? []).map(({ host, purpose, state }) => ({
    host,
    purpose,
    state,
  })),
  look: { ...NO_LOOK, ...(doc.look ?? {}) },
  createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  ...(doc.signedUp ? { signedUp: true } : {}),
  ...(doc.awaitsRelease ? { awaitsRelease: true } : {}),
  ...(doc.signIn?.only ? { ownSignInOnly: true } : {}),
  ...(doc.closing && !doc.deletion
    ? { deleteFrom: new Date(doc.closing.deleteFrom).toISOString() }
    : {}),
  ...(doc.deletion
    ? { deletedAt: new Date(doc.deletion.startedAt).toISOString() }
    : {}),
});

/** The operator is always there, always active and always itself. */
const toOperator = (doc: CompanyInterface | null): CompanyDetails => {
  if (!doc) return OPERATOR;
  const { name, look, domains, createdAt } = toDetails(doc);
  return { ...OPERATOR, name, look, domains, createdAt };
};

async function readCompany(id: string): Promise<CompanyDetails | null> {
  await connect();
  const doc = await CompanyModel.findById(id).lean<CompanyInterface>();
  if (isOperatorId(id)) return toOperator(doc);
  return doc ? toDetails(doc) : null;
}

/** Null if there is no such company. */
export async function findCompanyDetails(
  id: string
): Promise<CompanyDetails | null> {
  try {
    return await byId.get(id, () => readCompany(id));
  } catch (error) {
    if (!isOperatorId(id)) throw error;
    // As before there were companies: the operator needs no document.
    console.error("OPERATOR_NOT_READ", error);
    return OPERATOR;
  }
}

export async function findCompany(id: string): Promise<CompanySummary | null> {
  const details = await findCompanyDetails(id);
  return details && toSummary(details);
}

export const toSummary = ({
  id,
  name,
  kind,
  state,
}: CompanySummary): CompanySummary => ({ id, name, kind, state });

/** Those of these companies that exist, the operator first. */
export async function findCompanies(
  ids: readonly string[]
): Promise<CompanySummary[]> {
  const found = await Promise.all(Array.from(new Set(ids)).map(findCompany));
  return inListOrder(
    found.filter((company): company is CompanySummary => !!company)
  );
}

/**
 * The company whose address this is; null for the addresses of the operator
 * and for unknown ones. A former slug counts as long as it is kept: pages go
 * on to the new address, a tab that is still open works until then. Grants
 * nothing: it only says where somebody is.
 */
export async function companyOfHost(
  host: string | null | undefined
): Promise<string | null> {
  const address = companyAddress(host);
  if (!address) return null;
  const key = "slug" in address ? `/${address.slug}` : address.domain;
  return byAddress.get(key, async () => {
    await connect();
    const find = async (filter: Record<string, unknown>) =>
      (await CompanyModel.findOne(filter, "_id").lean<{ _id: string }>())
        ?._id ?? null;
    if ("slug" in address) {
      return (
        (await find({ slug: address.slug })) ??
        (await find(hadSlug(address.slug)))
      );
    }
    return find({
      domains: { $elemMatch: { host: address.domain, state: "active" } },
    });
  });
}

/** Companies whose former address still leads to them. */
const hadSlug = (slug: string) => ({
  formerSlugs: { $elemMatch: { slug, until: { $gt: new Date() } } },
});

/** Does another company have this slug, or had it until lately? */
export async function isSlugTaken(
  slug: string,
  /** The company that wants it. */
  exceptId: string | null
): Promise<boolean> {
  await connect();
  return !!(await CompanyModel.exists({
    $or: [{ slug }, hadSlug(slug)],
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }));
}

/** Every company, the operator first. As stored now, not from memory. */
export async function listCompanies(): Promise<CompanyDetails[]> {
  await connect();
  const docs = await CompanyModel.find({}).lean<CompanyInterface[]>();
  const operator = docs.find((doc) => isOperatorId(doc._id)) ?? null;
  return inListOrder([
    toOperator(operator),
    ...docs.filter((doc) => !isOperatorId(doc._id)).map(toDetails),
  ]);
}

/** The operator and every other company in one of these states. */
export async function companyIds(
  states: readonly CompanyState[] = ["active"]
): Promise<string[]> {
  await connect();
  const docs = await CompanyModel.find(
    { _id: { $ne: OPERATOR_ID }, state: { $in: states } },
    "_id"
  )
    .sort({ _id: 1 })
    .lean<{ _id: string }[]>();
  return [OPERATOR_ID, ...docs.map((doc) => doc._id)];
}

/** Every company that is not closed; from memory, for lists. */
export const openCompanyIds = (): Promise<string[]> =>
  openIds.get("", () => companyIds(["active", "readOnly"]));

/** A switch of the platform, whatever the frame. */
const isPlatformOn = (key: FeatureKey): Promise<boolean> =>
  runAsCompany(OPERATOR_ID, () => isFeatureOn(key));

/**
 * „Eigene Bereiche für Firmen“: only then companies can be created and
 * people can switch.
 */
export const areCompaniesOn = () => isPlatformOn("companies");

/** „Zugang für Hilfe“: only then a company can let the operator in. */
export const isSupportOn = () => isPlatformOn("supportAccess");

/** Which own addresses count. */
export const addressSwitches = async (): Promise<AddressSwitches> => ({
  companyAddresses: await isPlatformOn("companyAddresses"),
  companyDashboardDomains: await isPlatformOn("companyDashboardDomains"),
});

/**
 * A new company with its first admin, both or neither. "SLUG_TAKEN" if
 * another company has the address.
 */
export async function createCompany(
  input: Pick<NewCompanyInput, "name" | "kind" | "slug">,
  people: { adminUserId: string; createdBy: string },
  /** Only if somebody signs up on their own. */
  signUp?: {
    awaitsRelease: boolean;
    /** In the same transaction; throws if it may not be. */
    check: (session: ClientSession) => Promise<void>;
  }
): Promise<{ company: CompanyDetails } | { error: "SLUG_TAKEN" }> {
  if (await isSlugTaken(input.slug, null)) return { error: "SLUG_TAKEN" };
  const _id = newCompanyId();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await signUp?.check(session);
      await CompanyModel.create(
        [
          {
            _id,
            name: input.name,
            kind: input.kind,
            slug: input.slug,
            state: signUp?.awaitsRelease ? "readOnly" : "active",
            createdBy: people.createdBy,
            ...(signUp ? { signedUp: true } : {}),
            ...(signUp?.awaitsRelease ? { awaitsRelease: true } : {}),
          },
        ],
        { session }
      );
      await runAsCompany(_id, () =>
        CompanyMember.create(
          [{ userId: people.adminUserId, accessRights: ["all:*"] }],
          { session }
        )
      );
    });
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) {
      return { error: "SLUG_TAKEN" };
    }
    throw error;
  } finally {
    await session.endSession();
  }
  clearCompanyCache();
  const company = await readCompany(_id);
  if (!company) throw new Error("COMPANY_NOT_SAVED");
  return { company };
}
