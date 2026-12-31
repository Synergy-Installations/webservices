import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

/**
 * For the tests of single routes: every route runs for the operator. How a
 * company is chosen is up to companyRoutes.test.ts.
 *
 *   vi.mock("…/api/dashboard/_company", async () =>
 *     (await import("./operatorRoutes")).operatorRoutes()
 *   );
 */
export function operatorRoutes() {
  const wrap =
    (handler: (...args: any[]) => any) =>
    (...args: any[]) =>
      runAsCompany(OPERATOR_COMPANY.id, async () => handler(...args));
  return {
    projectRoute: wrap,
    companyRoute: wrap,
    publicRoute: wrap,
    operatorRoute: wrap,
    assistantRoute: wrap,
    stayHere: <T>(req: T): T => req,
    companyOfPerson: async () => ({
      companyId: OPERATOR_COMPANY.id,
      byAddress: false,
    }),
    companiesOfPerson: async () => [OPERATOR_COMPANY],
  };
}
