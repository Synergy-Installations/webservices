import type { CompanyPerson } from "@com.synergy/frontend-backend-dashboard/companies/people";

type Named = Pick<CompanyPerson, "firstName" | "lastName" | "emailAddress">;

/** The name, or the address as long as there is none. */
export const personName = (person: Named): string =>
  [person.firstName, person.lastName].filter(Boolean).join(" ") ||
  person.emailAddress;

/** Without any right somebody works on site, with a team or without one. */
export const isInstaller = (
  person: Pick<CompanyPerson, "accessRights">
): boolean => !person.accessRights.length;

/** Those whose name or address has every word of the search in it. */
export function findPeople<T extends Named>(
  people: readonly T[],
  search: string
): T[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return people.filter((person) => {
    const text = `${personName(person)} ${person.emailAddress}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
