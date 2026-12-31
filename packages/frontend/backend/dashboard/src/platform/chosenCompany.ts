/**
 * The company this browser tab works in, for people who belong to several.
 * Browser only.
 *
 * Every tab remembers its own choice and says it with each request (header),
 * so two companies can be open side by side. The cookie is the last choice:
 * it counts for new tabs and for links, which send no header. Neither gives
 * access, the server checks the membership every time.
 */
import { COMPANY_COOKIE, COMPANY_HEADER } from "./companyRules";

const KEY = "firma";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Not available, e.g. if all cookies are blocked.
    return null;
  }
}

/** Null: nothing chosen, the server decides. */
export function chosenCompany(): string | null {
  try {
    return storage()?.getItem(KEY) || null;
  } catch {
    return null;
  }
}

function writeCookie(value: string, maxAge: number): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COMPANY_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

/**
 * Remembers the choice for this tab. False if the browser does not keep it:
 * then nobody may count on it after loading the page again.
 */
export function rememberCompany(companyId: string): boolean {
  writeCookie(companyId, ONE_YEAR_SECONDS);
  try {
    storage()?.setItem(KEY, companyId);
  } catch {
    // The check below says so.
  }
  return chosenCompany() === companyId;
}

/** Back to what the server chooses. */
export function forgetCompany(): void {
  writeCookie("", 0);
  try {
    storage()?.removeItem(KEY);
  } catch {
    // Then there is nothing to forget.
  }
}

/** For requests to the dashboard that do not go through the store. */
export function companyHeaders(): Record<string, string> {
  const companyId = chosenCompany();
  return companyId ? { [COMPANY_HEADER]: companyId } : {};
}

/** `fetch` for those requests. */
export const companyFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  for (const [name, value] of Object.entries(companyHeaders())) {
    headers.set(name, value);
  }
  return fetch(input, { ...init, headers });
};
