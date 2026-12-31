import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { lacksPlan } from "@com.synergy/frontend-backend-dashboard/billing/withoutPlan";
import { openTexts } from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { loadLook } from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import {
  areCompaniesOn,
  companyOfHost,
  findCompanyDetails,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { isConfined } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isAskedByMail } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import { sharedOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  getClerkEmailAddresses,
  json,
  loadDbUser,
  requireUser,
} from "../_auth";
import { companiesOfPerson, companyRoute } from "../_company";
import { takesJobs } from "../_guests";
import { loadMe } from "../_me";
import {
  companiesWithOwnProjects,
  countProjectsElsewhere,
} from "../_ownProjects";
import { companyLanguage } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";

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

  const person = await loadDbUser(ctx.userId);
  const [me, look, everywhere, projectsAt, elsewhere] = await Promise.all([
    loadMe(ctx),
    loadLook(),
    companiesOfPerson(person),
    guestCompanies(ctx),
    projectsElsewhere(ctx, req),
  ]);
  const company = await findCompanyDetails(ctx.company.id);
  // Under a domain that is not ours nothing of other companies.
  const companies = isConfined()
    ? everywhere.filter(({ id }) => id === ctx.company.id)
    : everywhere;
  const worksHere = everywhere.some(
    ({ id, support }) => id === ctx.company.id && !support
  );
  const language =
    person.language ?? (worksHere ? await companyLanguage() : null);
  return json({
    success: true,
    data: {
      ...me,
      look,
      ...(language ? { language } : {}),
      ...(ctx.support ? { support: ctx.support } : {}),
      ...(company?.awaitsRelease ? { awaitsRelease: true } : {}),
      ...(ctx.isAdmin && company?.deleteFrom
        ? { deleteFrom: company.deleteFrom }
        : {}),
      ...((await needsPlan(ctx)) ? { needsPlan: true } : {}),
      ...((await hasToAccept(ctx)) ? { hasToAccept: true } : {}),
      companies: await Promise.all(
        companies.map(async (company) => {
          const details = await findCompanyDetails(company.id);
          return {
            ...company,
            logo: details?.look.logo ?? "",
            ...(details?.slug ? { slug: details.slug } : {}),
          };
        })
      ),
      guestOf: projectsAt.filter(
        ({ id }) => !companies.some((company) => company.id === id)
      ),
      ...(elsewhere ? { elsewhere } : {}),
      ...((await hasJobsToShow(ctx, everywhere.length))
        ? { hasJobs: true }
        : {}),
      mayChooseCompany:
        companies.length > 1 &&
        (await areCompaniesOn()) &&
        !(await companyOfHost(req.headers.get("host"))),
    },
  });
}

/** Why the company can only read. Nice to know, never an error. */
async function needsPlan({ company }: AccessContext): Promise<boolean> {
  if (company.state !== "readOnly") return false;
  try {
    return await lacksPlan();
  } catch (error) {
    console.error("PLAN_NOT_READ", error);
    return false;
  }
}

/** Is there a version of the terms the company did not say yes to? */
async function hasToAccept(ctx: AccessContext): Promise<boolean> {
  if (!ctx.isAdmin || ctx.support || ctx.company.state === "closed") {
    return false;
  }
  try {
    return (await openTexts()).length > 0;
  } catch (error) {
    console.error("LEGAL_TEXTS_NOT_READ", error);
    return false;
  }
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

/** „Aufträge“ in the menu: jobs of other companies, or an offer. */
async function hasJobsToShow(
  ctx: AccessContext,
  companies: number
): Promise<boolean> {
  if (!ctx.isAdmin && companies) return false;
  try {
    const emailAddresses = ctx.support
      ? []
      : await getClerkEmailAddresses(ctx.userId);
    return ctx.isAdmin
      ? await takesJobs(ctx, emailAddresses)
      : await isAskedByMail(emailAddresses);
  } catch (error) {
    console.error("JOBS_NOT_LOADED", error);
    return false;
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
