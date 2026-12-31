import { headers } from "next/headers";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";

/**
 * What a page of the website reads from the database: from the company of the
 * address, else the operator, like the routes its forms send to
 * (`publicRoute`). Only for pages that are made for every visit.
 */
export async function publicPage<T>(
  work: () => T | PromiseLike<T>
): Promise<T> {
  // Imported here, so that routes without a database can use this file.
  const { companyOfHost } =
    await import("@com.synergy/frontend-backend-dashboard/platform/companies");
  const companyId = await companyOfHost(headers().get("host"));
  return runAsCompany(companyId ?? OPERATOR_ID, work);
}

/**
 * What the page of an own questionnaire reads: from the company that stands
 * in its address, like its routes (`formRoute`). Null if there is no such
 * company, or it takes no Anfragen right now.
 */
export async function formPage<T>(
  company: string,
  work: () => T | PromiseLike<T>
): Promise<T | null> {
  const [{ companyOfFormPath }, { findCompany }] = await Promise.all([
    import("@com.synergy/frontend-backend-dashboard/forms/formAddress"),
    import("@com.synergy/frontend-backend-dashboard/platform/companies"),
  ]);
  const companyId = await companyOfFormPath(company, headers().get("host"));
  const found = companyId && (await findCompany(companyId));
  return found && found.state === "active"
    ? runAsCompany(found.id, work)
    : null;
}

/**
 * For the few routes without a company of their own; all others take a
 * wrapper from api/dashboard/_company.ts. The route opens the frame itself
 * once it knows which one, any access before that throws. Which routes do so
 * is listed in dashboard/__tests__/routeWrappers.test.ts.
 */
export function withoutCompany<
  H extends (...args: any[]) => Response | Promise<Response>,
>(
  _why:
    | "webhook"
    | "schedule"
    | "calendarFeed"
    | "fixedText"
    | "address"
    | "logo"
    | "health",
  handler: H
): (...args: Parameters<H>) => Promise<Response> {
  return async (...args) => {
    try {
      const response = await handler(...args);
      if (response.status >= 500) await noteFailedRoute(args);
      return response;
    } catch (error) {
      await noteFailedRoute(args);
      throw error;
    }
  };
}

/** For „Betrieb“, under the operator: whose request it was is not known. */
async function noteFailedRoute(args: unknown[]): Promise<void> {
  const [request, context] = args as [
    Request | undefined,
    { params?: Record<string, unknown> } | undefined,
  ];
  if (!request?.url) return;
  // Imported here, so that routes without a database can use this file.
  const [{ noteOperations }, { routeName }] = await Promise.all([
    import("@com.synergy/frontend-backend-dashboard/operations/notes"),
    import("@com.synergy/frontend-backend-dashboard/operations/names"),
  ]);
  const { pathname } = new URL(request.url);
  await runAsCompany(OPERATOR_ID, () =>
    noteOperations([
      {
        kind: "error",
        name: routeName(request.method, pathname, context?.params),
      },
    ])
  );
}
