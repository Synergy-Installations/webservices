import { NextRequest } from "next/server";
import {
  areCompaniesOn,
  companyOfHost,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { json, loadDbUser, requireUser } from "../_auth";
import { companiesOfPerson, companyRoute } from "../_company";
import { loadMe } from "../_me";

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

  const [me, companies] = await Promise.all([
    loadMe(ctx),
    companiesOfPerson(await loadDbUser(ctx.userId)),
  ]);
  return json({
    success: true,
    data: {
      ...me,
      companies,
      mayChooseCompany:
        companies.length > 1 &&
        (await areCompaniesOn()) &&
        !(await companyOfHost(req.headers.get("host"))),
    },
  });
}

export const GET = companyRoute(handleGet, { always: true });
