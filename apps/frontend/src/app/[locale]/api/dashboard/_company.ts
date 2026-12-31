import { markForSearch } from "@com.synergy/frontend-backend-dashboard/daily/searchIndex";
import { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { isValidObjectId, type Model } from "mongoose";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  type AccessContext,
  isOperatorAdmin,
} from "@com.synergy/frontend-backend-dashboard/access";
import { noteActivity } from "@com.synergy/frontend-backend-dashboard/companies/activity";
import {
  SUPPORT_REFUSALS,
  type SupportGrant,
  visitedArea,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { checkCostlyWork } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import type { CostlyWork } from "@com.synergy/frontend-backend-dashboard/rateLimits";
import {
  companiesLettingIn,
  isNewVisit,
  runningSupport,
} from "@com.synergy/frontend-backend-dashboard/companies/supportStore";
import { companyOfFormPath } from "@com.synergy/frontend-backend-dashboard/forms/formAddress";
import {
  areCompaniesOn,
  companyOfHost,
  findCompanies,
  findCompany,
  findCompanyDetails,
  isSupportOn,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  acrossCompanies,
  currentCompanyId,
  isAtOwnAddress,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import {
  isAdminOfOperator,
  isShutOutHere,
  membershipsOf,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import {
  chooseCompany,
  companyAddress,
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
import {
  isOperatorId,
  OPERATOR_ID,
} from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import {
  mayTryInSample,
  NOT_IN_SAMPLE,
} from "@com.synergy/frontend-backend-dashboard/portal/sampleRules";
import { PROPOSAL_HEADER } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { viaAssistant } from "@com.synergy/frontend-backend-dashboard/platform/viaAssistant";
import { withoutMails } from "@com.synergy/frontend-backend-dashboard/platform/withoutMails";
import { routeName } from "@com.synergy/frontend-backend-dashboard/operations/names";
import { watched } from "@com.synergy/frontend-backend-dashboard/operations/watch";
import { recordChanges } from "./_audit";
import { getCurrentUser, json, loadDbUser } from "./_auth";
import { languageOfPath } from "@com.synergy/frontend-backend-dashboard/language/languages";
import { runInLanguage } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

/**
 * Which company a request is about. Every method of every route is exported
 * through exactly one of these wrappers (test: routeWrappers.test.ts):
 *
 * - `projectRoute`: everything under submits/[id]. The company is the one of
 *   the project, whatever company the person was looking at;
 * - `companyRoute`: everything else in the dashboard;
 * - `publicRoute`: without a login. The company of the address, else the
 *   operator;
 * - `formRoute`: an own questionnaire, also without a login. The company
 *   stands in the path;
 * - `operatorRoute`: administration of the platform;
 * - `assistantRoute`: the conversations with the assistant;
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
 *
 * Four more things end here, so that no route can forget them:
 * - under the own domain of a company there is nothing but that company;
 * - an admin of the operator whom a company let in for help changes only
 *   what they may, and every visit goes into the protocol of the company;
 * - what fails or takes long is counted for „Betrieb“ (operations/);
 * - the language of the address counts for every answer (`json`).
 */

type Handler = (...args: any[]) => Response | Promise<Response>;
/** The exported method takes what the handler takes, so Next can check it. */
type Route<H extends Handler> = (...args: Parameters<H>) => Promise<Response>;

type Params = Record<string, unknown>;

interface RouteRules extends StateRules {
  /** Takes long or costs money: has a limit (rateLimit/limits.ts). */
  costs?: CostlyWork;
}

const requestOf = (args: unknown[]): NextRequest => args[0] as NextRequest;

/** Whatever the route says, it says in the language of its address. */
const inItsLanguage =
  <H extends Handler>(route: Route<H>): Route<H> =>
  (...args) =>
    runInLanguage(languageOfPath(requestOf(args).nextUrl.pathname), () =>
      route(...args)
    );
const paramsOf = (args: unknown[]): Params =>
  (args[1] as { params?: Params } | undefined)?.params ?? {};

const REFUSALS = { ...COMPANY_REFUSALS, ...SUPPORT_REFUSALS };
type SupportRefusal = keyof typeof SUPPORT_REFUSALS;

const refuse = (code: CompanyRefusal | SupportRefusal): Response =>
  json(
    {
      success: false,
      error: REFUSALS[code],
      code,
    },
    403
  );

/** The 429 answer if this was too often, else null. */
async function refuseTooMany(
  work: CostlyWork,
  req: NextRequest
): Promise<Response | null> {
  const { userId } = getAuth(req);
  // The route answers 401; nobody uses up the limit from outside.
  if (!userId) return null;
  const { allowed, retryAfterSeconds } = await checkCostlyWork(work, userId);
  if (allowed) return null;
  const response = json(
    {
      success: false,
      error:
        retryAfterSeconds > 60 * 60
          ? "Das war heute zu oft. Bitte versuchen Sie es morgen noch einmal."
          : "Das war in kurzer Zeit zu oft. Bitte versuchen Sie es in einer Stunde noch einmal.",
      code: "TOO_MANY",
    },
    429
  );
  response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}

const notFound = (): Response =>
  json({ success: false, error: "Not found" }, 404);

/**
 * The company whose own domain this is: not below synergie.cc, so somebody
 * else looks after its DNS. Null everywhere else.
 */
async function companyOfOwnDomain(req: NextRequest): Promise<string | null> {
  const host = req.headers.get("host");
  const address = companyAddress(host);
  return address && "domain" in address ? companyOfHost(host) : null;
}

/** Runs the route in this company, if its state allows it. */
async function runIn(
  companyId: string,
  req: NextRequest,
  params: Params,
  rules: RouteRules & {
    /** Without a login: nobody is there as an admin or helper. */
    isPublic?: true;
  },
  work: () => Response | Promise<Response>
): Promise<Response> {
  const [company, domainOf, addressOf] = await Promise.all([
    findCompany(companyId),
    companyOfOwnDomain(req),
    companyOfHost(req.headers.get("host")),
  ]);
  if (!company || (domainOf && domainOf !== company.id)) return notFound();
  const run = async () => {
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
    if (rules.isPublic) return work();
    if (await isWithoutCompanyAccount(req)) return refuse("COMPANY_SIGN_IN");
    const refused = await lookAfterHelper(req, rules);
    if (refused) return refuse(refused);
    const tooMany = rules.costs && (await refuseTooMany(rules.costs, req));
    return (
      tooMany || viaAssistant(req.headers.get(PROPOSAL_HEADER), () => work())
    );
  };
  const name = routeName(req.method, req.nextUrl.pathname, params);
  return runAsCompany(company.id, () => watched(name, run), {
    confined: !!domainOf,
    atOwnAddress: addressOf === company.id,
  });
}

/**
 * „Nur noch mit dem Firmenkonto anmelden“: a member who did not come with it
 * sees nothing of the company, not even as a participant of a project.
 */
async function isWithoutCompanyAccount(req: NextRequest): Promise<boolean> {
  const { userId } = getAuth(req);
  return (
    !!userId &&
    !!(await findCompanyDetails(currentCompanyId()))?.ownSignInOnly &&
    (await isShutOutHere(await loadDbUser(userId)))
  );
}

/**
 * For an admin of the operator whom this company let in (see
 * companies/supportRules.ts): why they may not do this, else null. What
 * they look at and change is written down before the route runs.
 */
async function lookAfterHelper(
  req: NextRequest,
  rules: StateRules
): Promise<SupportRefusal | null> {
  const { userId } = getAuth(req);
  if (isOperatorId(currentCompanyId()) || !userId) return null;
  if (!isAdminOfOperator(await loadDbUser(userId))) return null;
  const ctx = await getCurrentUser(req);
  if (!ctx?.support) return null;
  const changes = !isReadingMethod(req.method);
  if (changes && ctx.support.level !== "write") return "SUPPORT_READ_ONLY";
  if (changes && rules.ownOnly) return "SUPPORT_NOT_ALLOWED";
  if (!rules.always) await noteVisit(ctx, req, changes);
  return null;
}

async function noteVisit(
  ctx: AccessContext,
  req: NextRequest,
  changes: boolean
): Promise<void> {
  const support = await runningSupport();
  if (!support) return;
  const path = req.nextUrl.pathname;
  const submitId = /\/submits\/([a-f0-9]{24})(?:\/|$)/i.exec(path)?.[1] ?? null;
  const area = visitedArea(path);
  const isWorthIt =
    changes ||
    (await isNewVisit(support.id, ctx.dbUserId, submitId ?? area.key));
  if (!isWorthIt) return;
  await recordChanges(
    ctx,
    { entityType: "supportAccess", entityId: support.id, submitId },
    "update",
    "value",
    [
      {
        key: changes ? "Von SYNERGIE geändert" : "Von SYNERGIE angesehen",
        before: null,
        after: submitId ? "Ein Projekt" : area.name,
      },
    ],
    "Zugang für Hilfe"
  );
}

/** That somebody has read a message changes nothing that is searched. */
const changesProject = (req: NextRequest): boolean =>
  !isReadingMethod(req.method) && !req.nextUrl.pathname.endsWith("/read");

/**
 * Everything under `submits/[id]`: the company of the project. What was
 * changed there is found by „Suche“ from the next search on.
 */
export function projectRoute<H extends Handler>(
  handler: H,
  rules: RouteRules = {},
  /** Only if the address names something else that belongs to a project. */
  findCompanyOf: (params: Params, req: NextRequest) => Promise<string> = ({
    id,
  }) => companyOfProject(id)
): Route<H> {
  return inItsLanguage<H>(async (...args) => {
    const params = paramsOf(args);
    const req = requestOf(args);
    const companyId = await findCompanyOf(params, req);
    if ((STAYS.get(req) ?? companyId) !== companyId) return notFound();
    return runIn(companyId, req, params, rules, async () => {
      const isSample = await isSampleProject(params.id);
      if (isSample && !mayTryInSample(req.method, req.nextUrl.pathname)) {
        return json({ success: false, error: NOT_IN_SAMPLE }, 409);
      }
      const response = isSample
        ? await withoutMails(() => handler(...args))
        : await handler(...args);
      if (response.ok && changesProject(req) && isValidObjectId(params.id)) {
        await markForSearch(String(params.id));
      }
      return response;
    });
  });
}

/** Asked in the company of the project; most projects are none. */
const isSampleProject = async (submitId: unknown): Promise<boolean> =>
  typeof submitId === "string" &&
  isValidObjectId(submitId) &&
  !isOperatorId(currentCompanyId()) &&
  !!(await Submit.exists({ _id: submitId, isSample: true }));

/**
 * Only whose project it is, nothing about it. An unknown id counts as one of
 * the operator, where the route does not find it either and says so.
 */
export const companyOfProject = (submitId: unknown): Promise<string> =>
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
  rules: RouteRules = {}
): Route<H> {
  return inItsLanguage<H>(async (...args) => {
    const req = requestOf(args);
    const choice = await companyOfPerson(req);
    if ("refused" in choice) return refuse(choice.refused);
    if (choice.isMember) await noteActivity(choice.companyId);
    return runIn(choice.companyId, req, paramsOf(args), rules, () =>
      handler(...args)
    );
  });
}

/**
 * The assistant: what is said about a project (`?submitId=`) belongs to its
 * company, with everything it costs, whatever company the tab is in. The
 * general conversation belongs to the company the person works in.
 */
export function assistantRoute<H extends Handler>(
  handler: H,
  rules: RouteRules = {}
): Route<H> {
  const aboutProject = projectRoute(handler, rules, (_params, req) =>
    companyOfProject(req.nextUrl.searchParams.get("submitId"))
  );
  const elsewhere = companyRoute(handler, rules);
  return (...args) =>
    requestOf(args).nextUrl.searchParams.has("submitId")
      ? aboutProject(...args)
      : elsewhere(...args);
}

/** Requests made by our own code while it answers another one. */
const STAYS = new WeakMap<object, string>();

/**
 * For a route that is called from within another one (the tools of the
 * assistant): it stays in the company of the frame instead of asking the tab
 * again, and finds no project of another one. Rights are checked as always.
 */
export function stayHere(req: NextRequest): NextRequest {
  STAYS.set(req, currentCompanyId());
  return req;
}

/** Which company this request is about; see `chooseCompany`. */
export async function companyOfPerson(
  req: NextRequest
): Promise<CompanyChoice & { isMember?: boolean }> {
  const here = STAYS.get(req);
  if (here) return { companyId: here, byAddress: isAtOwnAddress() };
  const { userId } = getAuth(req);
  const [addressCompanyId, companies] = await Promise.all([
    companyOfHost(req.headers.get("host")),
    // Without a login the route answers 401, wherever that is.
    userId ? companiesOfPerson(await loadDbUser(userId)) : [],
  ]);
  const header = req.headers.get(COMPANY_HEADER);
  const cookie = req.cookies.get(COMPANY_COOKIE)?.value;
  const choice = chooseCompany({
    addressCompanyId,
    header: userId ? header : null,
    cookie: userId ? cookie : null,
    memberships: companies.map(({ id, state }) => ({ companyId: id, state })),
    mayChoose:
      companies.length > 1 && !!(header || cookie) && (await areCompaniesOn()),
  });
  return "refused" in choice
    ? choice
    : {
        ...choice,
        isMember: companies.some(
          ({ id, support }) => id === choice.companyId && !support
        ),
      };
}

/** A company somebody can work in. */
export interface PersonCompany extends CompanySummary {
  /** No member: let in for help, for as long as it says. */
  support?: SupportGrant;
}

/**
 * Every company a person belongs to, the operator first; for its admins also
 * those that let them in for help, at the end.
 */
export async function companiesOfPerson(
  dbUser: Parameters<typeof membershipsOf>[0]
): Promise<PersonCompany[]> {
  const memberships = await membershipsOf(dbUser);
  const isShutOut = new Set(
    memberships.flatMap(({ companyId, isShutOut }) =>
      isShutOut ? [companyId] : []
    )
  );
  // Where they do not get in at the end: never where somebody starts.
  const own = (
    await findCompanies(memberships.map(({ companyId }) => companyId))
  ).sort((a, b) => Number(isShutOut.has(a.id)) - Number(isShutOut.has(b.id)));
  if (!isAdminOfOperator(dbUser) || !(await isSupportOn())) return own;
  const lettingIn = await companiesLettingIn();
  const others = await findCompanies(
    Array.from(lettingIn.keys()).filter(
      (id) => !memberships.some(({ companyId }) => companyId === id)
    )
  );
  return [
    ...own,
    ...others.map((company) => {
      const { level, until } = lettingIn.get(company.id)!;
      return { ...company, support: { level, until } };
    }),
  ];
}

/** Without a login: website, Funnel, Konfigurator. */
export function publicRoute<H extends Handler>(
  handler: H,
  rules: StateRules = {}
): Route<H> {
  return inItsLanguage<H>(async (...args) => {
    const req = requestOf(args);
    const companyId = await companyOfHost(req.headers.get("host"));
    return runIn(
      companyId ?? OPERATOR_ID,
      req,
      paramsOf(args),
      { ...rules, isPublic: true },
      () => handler(...args)
    );
  });
}

/**
 * What belongs to an own questionnaire: `[company]` in the path says whose it
 * is, because most of them open on the website of the operator. Under the
 * address of a company only its own are there.
 */
export function formRoute<H extends Handler>(handler: H): Route<H> {
  return inItsLanguage<H>(async (...args) => {
    const req = requestOf(args);
    const params = paramsOf(args);
    const companyId = await companyOfFormPath(
      String(params.company),
      req.headers.get("host")
    );
    return companyId
      ? runIn(companyId, req, params, { isPublic: true }, () =>
          handler(...args)
        )
      : notFound();
  });
}

/**
 * Only admins of the operator, whatever company their tab is in. Not under
 * the own domain of a company.
 */
export function operatorRoute<H extends Handler>(handler: H): Route<H> {
  return inItsLanguage<H>(async (...args) => {
    const req = requestOf(args);
    if (await companyOfOwnDomain(req)) return notFound();
    const name = routeName(req.method, req.nextUrl.pathname, paramsOf(args));
    const run = async () => {
      const ctx = await getCurrentUser(req);
      if (!ctx) return json({ success: false, error: "Unauthorized" }, 401);
      if (!isOperatorAdmin(ctx)) {
        return json({ success: false, error: "Forbidden" }, 403);
      }
      return handler(...args);
    };
    return runAsCompany(OPERATOR_ID, () => watched(name, run));
  });
}
