import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { loadLook } from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import {
  areCompaniesOn,
  companyOfHost,
  findCompanyDetails,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { isConfined } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { sharedOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  getClerkEmailAddresses,
  json,
  loadDbUser,
  requireUser,
} from "../_auth";
import { companiesOfPerson, companyRoute } from "../_company";
import { loadMe } from "../_me";
import {
  companiesWithOwnProjects,
  countProjectsElsewhere,
} from "../_ownProjects";

/**
 * The current user's role + rights in the company they work in, and the
 * companies they belong to. The dashboard UI uses this (instead of Clerk
 * publicMetadata) to decide what to show; every API route still re-checks
 * server-side.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  const [me, look, everywhere, projectsAt, elsewhere] = await Promise.all([
    loadMe(ctx),
    loadLook(),
    companiesOfPerson(await loadDbUser(ctx.userId)),
    guestCompanies(ctx),
    projectsElsewhere(ctx, req),
  ]);
  // Under a domain that is not ours nothing of other companies.
  const companies = isConfined()
    ? everywhere.filter(({ id }) => id === ctx.company.id)
    : everywhere;
  return json({
    success: true,
    data: {
      ...me,
      look,
      ...(ctx.support ? { support: ctx.support } : {}),
      ...((await findCompanyDetails(ctx.company.id))?.awaitsRelease
        ? { awaitsRelease: true }
        : {}),
      companies: await Promise.all(
        companies.map(async (company) => ({
          ...company,
          logo: (await findCompanyDetails(company.id))?.look.logo ?? "",
        }))
      ),
      guestOf: projectsAt.filter(
        ({ id }) => !companies.some((company) => company.id === id)
      ),
      ...(elsewhere ? { elsewhere } : {}),
      mayChooseCompany:
        companies.length > 1 &&
        (await areCompaniesOn()) &&
        !(await companyOfHost(req.headers.get("host"))),
    },
  });
}

/** Where they only take part in projects. Nice to know, never an error. */
async function guestCompanies(
  ctx: AccessContext
): Promise<{ id: string; name: string }[]> {
  try {
    const companies = await companiesWithOwnProjects(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    );
    return companies.map(({ id, name }) => ({ id, name }));
  } catch (error) {
    console.error("GUEST_COMPANIES_NOT_LOADED", error);
    return [];
  }
}

/** For the sentence under the list at the address of a company. */
async function projectsElsewhere(
  ctx: AccessContext,
  req: NextRequest
): Promise<{ count: number; url: string } | null> {
  try {
    const count = await countProjectsElsewhere(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    );
    return count
      ? { count, url: `${sharedOrigin(req.nextUrl.origin)}/dashboard` }
      : null;
  } catch (error) {
    console.error("PROJECTS_ELSEWHERE_NOT_COUNTED", error);
    return null;
  }
}

export const GET = companyRoute(handleGet, { always: true });
