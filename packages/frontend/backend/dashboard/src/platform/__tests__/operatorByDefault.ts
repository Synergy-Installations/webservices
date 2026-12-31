import type * as Context from "../companyContext";

/**
 * For tests about something else than the separation of companies: outside of
 * a frame the operator counts, so that not every call needs one.
 *
 *   vi.mock("../../platform/companyContext", async (load) =>
 *     (await import("../../platform/__tests__/operatorByDefault"))
 *       .operatorByDefault(load));
 */
export async function operatorByDefault(
  load: () => Promise<unknown>
): Promise<typeof Context> {
  const real = (await load()) as typeof Context;
  const companyFrame: typeof Context.companyFrame = () =>
    real.companyFrame() ?? { companyId: "synergie" };
  return {
    ...real,
    companyFrame,
    currentCompanyId: () =>
      real.companyFrame() ? real.currentCompanyId() : "synergie",
  };
}
