import { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { isValidObjectId, type Model } from "mongoose";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import {
  areCompaniesOn,
  companyOfHost,
  findCompanies,
  findCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  acrossCompanies,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { membershipsOf } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import {
  chooseCompany,
  COMPANY_COOKIE,
  COMPANY_HEADER,
  COMPANY_REFUSALS,
  type CompanyChoice,
  type CompanyRefusal,
  type CompanySummary,
  isReadingMethod,
  stateRefusal,
  type StateRules,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { getCurrentUser, json, loadDbUser } from "./_auth";

/**
 * Which company a request is about. Every method of every route is exported
 * through exactly one of these wrappers (test: routeWrappers.test.ts):
 *
 * - `projectRoute`: everything under submits/[id]. The company is the one of
 *   the project, whatever company the person was looking at;
 * - `companyRoute`: everything else in the dashboard;
 * - `publicRoute`: without a login. The company of the address, else the
 *   operator;
 * - `operatorRoute`: administration of the platform;
 * - `withoutCompany` (src/lib/company.ts): webhooks, feeds and fixed texts,
 *   which look after the company themselves.
 *
 *   async function handleGet(req: NextRequest) { … }
 *   export const GET = companyRoute(handleGet);
 *
 * A wrapper only says where a request is. Whether the person may do what
 * they ask is still up to the route; `getCurrentUser` gives the rights in
 * this company. Nothing from outside (header, cookie, address, id) gives
 * access on its own.
 */

type Handler = (...args: any[]) => Response | Promise<Response>;
/** The exported method takes what the handler takes, so Next can check it. */
type Route<H extends Handler> = (...args: Parameters<H>) => Promise<Response>;

type Params = Record<string, unknown>;

const requestOf = (args: unknown[]): NextRequest => args[0] as NextRequest;

const refuse = (code: CompanyRefusal): Response =>
  json(
    {
      success: false,
      error: COMPANY_REFUSALS[code],
      code,
    },
    403
  );

const notFound = (): Response =>
  json({ success: false, error: "Not found" }, 404);

/** Runs the route in this company, if its state allows it. */
async function runIn(
  companyId: string,
  req: NextRequest,
  rules: StateRules,
  work: () => Response | Promise<Response>
): Promise<Response> {
  const company = await findCompany(companyId);
  if (!company) return notFound();
  return runAsCompany(company.id, async () => {
    if (company.state !== "active") {
      const refused = stateRefusal(
        company.state,
        {
          changes: !isReadingMethod(req.method),
          isAdmin:
            company.state === "closed" &&
            !!rules.inClosed &&
            !!(await getCurrentUser(req))?.isAdmin,
        },
        rules
      );
      if (refused) return refuse(refused);
    }
    return work();
  });
}

/** Everything under `submits/[id]`: the company of the project. */
export function projectRoute<H extends Handler>(
  handler: H,
  rules: StateRules = {},
  /** Only if the address names something else that belongs to a project. */
  findCompanyOf: (params: Params) => Promise<string> = ({ id }) =>
    companyOfProject(id)
): Route<H> {
  return async (...args) => {
    const { params } = args[1] as { params: Params };
    return runIn(await findCompanyOf(params), requestOf(args), rules, () =>
      handler(...args)
    );
  };
}

/**
 * Only whose project it is, nothing about it. An unknown id counts as one of
 * the operator, where the route does not find it either and says so.
 */
const companyOfProject = (submitId: unknown): Promise<string> =>
  ownerOf(Submit, submitId);

/** For `access-requests/[requestId]`: a request belongs to its project. */
export const companyOfAccessRequest = ({
  requestId,
}: Params): Promise<string> => ownerOf(AccessRequest, requestId);

async function ownerOf(model: Model<any>, id: unknown): Promise<string> {
  if (typeof id !== "string" || !isValidObjectId(id)) return OPERATOR_ID;
  await dbConnect();
  const found = await acrossCompanies("projectCompany", () =>
    model.findById(id, "tenantId").lean<{ tenantId?: string }>()
  );
  return found?.tenantId ?? OPERATOR_ID;
}

/** Everything else in the dashboard: the company the person works in. */
export function companyRoute<H extends Handler>(
  handler: H,
  rules: StateRules = {}
): Route<H> {
  return async (...args) => {
    const req = requestOf(args);
    const choice = await companyOfPerson(req);
    if ("refused" in choice) return refuse(choice.refused);
    return runIn(choice.companyId, req, rules, () => handler(...args));
  };
}

/** Which company this request is about; see `chooseCompany`. */
export async function companyOfPerson(
  req: NextRequest
): Promise<CompanyChoice> {
  const { userId } = getAuth(req);
  const [addressCompanyId, companies] = await Promise.all([
    companyOfHost(req.headers.get("host")),
    // Without a login the route answers 401, wherever that is.
    userId ? companiesOfPerson(await loadDbUser(userId)) : [],
  ]);
  const header = req.headers.get(COMPANY_HEADER);
  const cookie = req.cookies.get(COMPANY_COOKIE)?.value;
  return chooseCompany({
    addressCompanyId,
    header: userId ? header : null,
    cookie: userId ? cookie : null,
    memberships: companies.map(({ id, state }) => ({ companyId: id, state })),
    mayChoose:
      companies.length > 1 && !!(header || cookie) && (await areCompaniesOn()),
  });
}

/** Every company a person belongs to, the operator first. */
export async function companiesOfPerson(
  dbUser: Parameters<typeof membershipsOf>[0]
): Promise<CompanySummary[]> {
  const memberships = await membershipsOf(dbUser);
  return findCompanies(memberships.map(({ companyId }) => companyId));
}

/** Without a login: website, Funnel, Konfigurator. */
export function publicRoute<H extends Handler>(
  handler: H,
  rules: StateRules = {}
): Route<H> {
  return async (...args) => {
    const req = requestOf(args);
    const companyId = await companyOfHost(req.headers.get("host"));
    return runIn(companyId ?? OPERATOR_ID, req, rules, () => handler(...args));
  };
}

/** Only admins of the operator, whatever company their tab is in. */
export function operatorRoute<H extends Handler>(handler: H): Route<H> {
  return (...args) =>
    runAsCompany(OPERATOR_ID, async () => {
      const ctx = await getCurrentUser(requestOf(args));
      if (!ctx) return json({ success: false, error: "Unauthorized" }, 401);
      if (!isOperatorAdmin(ctx)) {
        return json({ success: false, error: "Forbidden" }, 403);
      }
      return handler(...args);
    });
}
