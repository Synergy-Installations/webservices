/**
 * „?firma=“ in a link to the dashboard: which company it is about, as id or
 * as the slug of its address. The apps need that, because they always show the
 * same site; the page chooses the company (LinkedCompany.tsx). It gives no
 * access: whoever does not belong to the company stays where they are.
 */
const PARAM = "firma";
/** Only to take the path apart. */
const ANY = "https://dashboard.invalid";

export function withCompany(path: string, company: string): string {
  const url = new URL(path, ANY);
  url.searchParams.set(PARAM, company);
  return url.pathname + url.search + url.hash;
}

/** `path` is the address without it. */
export function companyInLink(link: string): {
  company: string | null;
  path: string;
} {
  const url = new URL(link, ANY);
  const company = url.searchParams.get(PARAM);
  url.searchParams.delete(PARAM);
  return { company, path: url.pathname + url.search + url.hash };
}

/** The one of the person's companies that is meant. */
export const linkedCompany = <T extends { id: string; slug?: string }>(
  wanted: string,
  companies: readonly T[]
): T | null =>
  companies.find(({ id, slug }) => id === wanted || slug === wanted) ?? null;
