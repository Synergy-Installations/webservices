/** What the pages of a project say about its services. Pure. */
import { servicesOf } from "@com.synergy/frontend-backend-dashboard/services/ofProject";

/** „Photovoltaik, Wärmepumpe“; "" while nobody has chosen any. */
export const serviceNames = (submit: unknown): string =>
  servicesOf(submit as { services?: unknown } | null)
    .map(({ name }) => name)
    .join(", ");

/**
 * To which service a step belongs. Only worth saying if there are several
 * and the step is not for all of them.
 */
export function stepServiceNames(submit: unknown, step: unknown): string {
  const services = servicesOf(submit as { services?: unknown } | null);
  const keys = (step as { serviceKeys?: unknown } | null)?.serviceKeys;
  if (services.length < 2 || !Array.isArray(keys)) return "";
  const own = services.filter(({ key }) => keys.includes(key));
  return own.length < services.length
    ? own.map(({ name }) => name).join(", ")
    : "";
}
