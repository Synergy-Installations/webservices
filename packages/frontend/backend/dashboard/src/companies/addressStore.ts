/** Which company an address belongs to, and changing the slug. Server only. */
import CompanyModel, { type CompanyInterface } from "../db/models/company";
import { dbConnect } from "../db/utils/mongodb";
import {
  addressSwitches,
  clearCompanyCache,
  companyOfHost,
  findCompanyDetails,
  isSlugTaken,
} from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { companyAddress } from "../platform/companyRules";
import { isOperatorId } from "../platform/tenant";
import {
  type AddressInfo,
  companyOrigin,
  nextFormerSlugs,
} from "./addressRules";

/**
 * What opens under this address; for the middleware, which cannot ask the
 * database itself. Says nothing that the address does not show anyway.
 */
export async function lookUpAddress(
  host: string | null | undefined
): Promise<AddressInfo> {
  const address = companyAddress(host);
  if (!address) return { kind: "ignore" };
  const [isOn, id] = await Promise.all([
    addressSwitches(),
    companyOfHost(host),
  ]);
  if (!id || isOperatorId(id)) {
    // Another domain may be one of the operator that nobody wrote down here.
    return isOn.companyAddresses && "slug" in address
      ? { kind: "unknown" }
      : { kind: "ignore" };
  }
  if (!isOn.companyAddresses) return { kind: "off" };
  const company = await findCompanyDetails(id);
  if (!company) return { kind: "unknown" };

  const common = {
    kind: "company",
    id,
    name: company.name,
    look: company.look,
  } as const;
  if ("slug" in address) {
    if (company.slug && company.slug !== address.slug) {
      return { kind: "moved", slug: company.slug };
    }
    return {
      ...common,
      dashboard: true,
      website: true,
      isOwnDomain: false,
      dashboardOrigin: null,
    };
  }
  const has = (wanted: string) =>
    company.domains.some(
      ({ host: own, purpose, state }) =>
        own === address.domain && purpose === wanted && state === "active"
    );
  const dashboard = has("dashboard") && isOn.companyDashboardDomains;
  return {
    ...common,
    dashboard,
    website: has("website"),
    isOwnDomain: true,
    dashboardOrigin: dashboard
      ? null
      : companyOrigin({ ...company, domains: [] }, isOn),
  };
}

/** At most this many old slugs are kept away from others for one company. */
export const MAX_FORMER_SLUGS = 3;

export type SlugChange =
  | { before: string | null }
  | { error: "SLUG_TAKEN" | "TOO_MANY_CHANGES" };

/** Another slug for the company of the frame; the old one leads to it. */
export async function changeSlug(
  slug: string,
  now = new Date()
): Promise<SlugChange> {
  await dbConnect();
  const _id = currentCompanyId();
  const company = await CompanyModel.findById(
    _id,
    "slug formerSlugs"
  ).lean<CompanyInterface>();
  if (!company) throw new Error(`No such company: ${_id}`);
  const before = company.slug ?? null;
  if (before === slug) return { before };
  if (await isSlugTaken(slug, _id)) return { error: "SLUG_TAKEN" };

  const formerSlugs = nextFormerSlugs(company.formerSlugs ?? [], {
    from: before,
    to: slug,
    now,
  });
  if (formerSlugs.length > MAX_FORMER_SLUGS) {
    return { error: "TOO_MANY_CHANGES" };
  }
  try {
    await CompanyModel.updateOne({ _id }, { $set: { slug, formerSlugs } });
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) {
      return { error: "SLUG_TAKEN" };
    }
    throw error;
  }
  clearCompanyCache();
  return { before };
}
