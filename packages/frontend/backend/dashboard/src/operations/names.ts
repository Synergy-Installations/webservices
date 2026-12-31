/** What „Betrieb“ keeps: names and numbers, never contents. Pure. */

export const OPERATION_KINDS = [
  "error",
  "background",
  "slow",
  "policy",
] as const;
/**
 * error: a route failed; background: a task or mail did; slow: a query took
 * long; policy: a page wanted something the content policy does not allow.
 */
export type OperationKind = (typeof OPERATION_KINDS)[number];

export interface OperationEntry {
  kind: OperationKind;
  name: string;
  /** How long it took, for slow ones. */
  ms?: number;
}

/** Part of a route, as somebody wrote it in the code. */
const FIXED_PART = /^[a-z][a-z-]{0,39}$/i;

/**
 * „GET dashboard/submits/…/steps“. Whatever stands for something of the
 * company (ids, tokens, names in an address) is left out.
 */
export function routeName(
  method: string,
  path: string,
  params: Record<string, unknown> = {}
): string {
  const values = new Set(Object.values(params).flat().map(String));
  const parts = path
    .split("/")
    .filter(Boolean)
    .map((part) => decode(part));
  const start = parts.indexOf("api") + 1;
  return `${method} ${parts
    .slice(start)
    .map((part) => (FIXED_PART.test(part) && !values.has(part) ? part : "…"))
    .join("/")}`;
}

const decode = (part: string): string => {
  try {
    return decodeURIComponent(part);
  } catch {
    return "";
  }
};
