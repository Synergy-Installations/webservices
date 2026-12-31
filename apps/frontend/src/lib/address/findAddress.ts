/**
 * Asks what is behind the address of a request, for the middleware: it runs
 * where the database cannot be reached, so a small route answers
 * (api/company-address). The addresses of the operator are never asked for.
 */
import type { NextRequest } from "next/server";
import type { AddressInfo } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  companyAddress,
  normalizeHost,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

const LOOK_UP_PATH = "/at-AT/api/company-address";
const KEPT_MS = 60_000;
const MAX_ENTRIES = 500;
const TIMEOUT_MS = 4_000;

export type FoundAddress = AddressInfo | { kind: "unavailable" };

const kept = new Map<string, { info: AddressInfo; at: number }>();

/** For tests. */
export const forgetAddresses = () => kept.clear();

/** The question itself must not lead to another one. */
export const isAddressLookUp = (path: string): boolean => path === LOOK_UP_PATH;

export async function findAddress(
  host: string | null | undefined,
  req: NextRequest,
  load: typeof fetch = fetch
): Promise<FoundAddress> {
  if (!companyAddress(host)) return { kind: "ignore" };
  const name = normalizeHost(host);
  const known = kept.get(name);
  if (known && Date.now() - known.at < KEPT_MS) return known.info;
  try {
    const url = new URL(LOOK_UP_PATH, req.nextUrl.origin);
    url.searchParams.set("host", name);
    const response = await load(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const info = (await response.json()) as AddressInfo;
    if (typeof info?.kind !== "string") throw new Error("no answer");
    if (kept.size >= MAX_ENTRIES) kept.clear();
    kept.set(name, { info, at: Date.now() });
    return info;
  } catch (error) {
    console.error("COMPANY_ADDRESS_LOOK_UP_FAILED", error);
    // What was right a while ago is better than nothing.
    return known?.info ?? { kind: "unavailable" };
  }
}
