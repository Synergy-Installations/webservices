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
    | "logo",
  handler: H
): (...args: Parameters<H>) => Promise<Response> {
  return async (...args) => handler(...args);
}
