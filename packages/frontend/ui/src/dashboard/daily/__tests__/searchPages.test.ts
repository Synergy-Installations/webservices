import { describe, expect, it } from "vitest";
import type { Viewer } from "../../shared/viewer";
import { findPages } from "../searchPages";

const CUSTOMER: Viewer = {
  isAdmin: false,
  isOperator: true,
  isMontageAdmin: false,
  canViewMontageCalendar: false,
  canSeePrices: false,
  canManageOffers: false,
  canSeeContacts: false,
  canSearchUsers: false,
  canSignUpTeam: true,
};
const ADMIN: Viewer = {
  ...CUSTOMER,
  isAdmin: true,
  isMontageAdmin: true,
  canViewMontageCalendar: true,
  canSearchUsers: true,
};
const titles = (query: string, viewer: Viewer) =>
  findPages(query, viewer, () => true).map(({ title }) => title);

describe("pages and settings in „Suche“", () => {
  it("are those of the person", () => {
    expect(titles("montagekalender", ADMIN)).toContain("Montagekalender");
    expect(titles("montagekalender", CUSTOMER)).not.toContain(
      "Montagekalender"
    );
    expect(titles("Einstellungen", CUSTOMER)).toEqual([]);
  });

  it("switches are found by admins, also by what they do", () => {
    const hits = findPages("Kontakte", ADMIN, () => false);
    expect(hits).toContainEqual(
      expect.objectContaining({
        title: "Kontakte",
        path: "/dashboard/einstellungen/funktionen",
      })
    );
    expect(findPages("Kontakte", CUSTOMER, () => false)).toEqual([]);
  });
});
