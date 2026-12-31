/**
 * The company this browser tab works in, for people who belong to several.
 * Browser only.
 *
 * Every tab remembers its own choice and says it with each request (header),
 * so two companies can be open side by side. The cookie is the last choice:
 * it counts for new tabs and for links, which send no header. Neither gives
 * access, the server checks the membership every time.
 */
import { apiPath } from "../language/languages";
import { COMPANY_COOKIE, COMPANY_HEADER } from "./companyRules";

const KEY = "firma";
/** Whose choice it is: on a shared computer the next person starts afresh. */
const PERSON_KEY = "firmaVon";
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

/** This person works in the company of this tab. */
export function noteCompanyPerson(userId: string): void {
  try {
    storage()?.setItem(PERSON_KEY, userId);
  } catch {
    // Then the next person reads that they have no access, and goes on.
  }
}

/** Did somebody else choose the company of this tab, before a new login? */
export function isChoiceOfOther(userId: string): boolean {
  try {
    const person = storage()?.getItem(PERSON_KEY);
    return !!person && person !== userId;
  } catch {
    return false;
  }
}

/** Back to what the server chooses. */
export function forgetCompany(): void {
  writeCookie("", 0);
  try {
    storage()?.removeItem(KEY);
    storage()?.removeItem(PERSON_KEY);
  } catch {
    // Then there is nothing to forget.
  }
}

/** For requests to the dashboard that do not go through the store. */
export function companyHeaders(): Record<string, string> {
  const companyId = chosenCompany();
  return companyId ? { [COMPANY_HEADER]: companyId } : {};
}

/** `fetch` for those requests, answered in the language of the page. */
export const companyFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  for (const [name, value] of Object.entries(companyHeaders())) {
    headers.set(name, value);
  }
  const address =
    typeof input === "string" && input.startsWith("/api/")
      ? apiPath(input)
      : input;
  return fetch(address, { ...init, headers });
};
