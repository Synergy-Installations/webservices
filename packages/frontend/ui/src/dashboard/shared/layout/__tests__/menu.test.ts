import { describe, expect, it } from "vitest";
import type { Viewer } from "../../viewer";
import { activeEntry, barMenu, dashboardMenu } from "../menu";

const NOBODY: Viewer = {
  isAdmin: false,
  isOperator: true,
  isMontageAdmin: false,
  canViewMontageCalendar: false,
  canSeePrices: false,
  canManageOffers: false,
  canSeeContacts: false,
  canSearchUsers: false,
  canSignUpTeam: false,
  isWithoutCompany: false,
  hasJobs: false,
};
const ADMIN: Viewer = {
  isAdmin: true,
  isOperator: true,
  isMontageAdmin: true,
  canViewMontageCalendar: true,
  canSeePrices: true,
  canManageOffers: true,
  canSeeContacts: true,
  canSearchUsers: true,
  canSignUpTeam: false,
  isWithoutCompany: false,
  hasJobs: false,
};
const OFFICE: Viewer = { ...ADMIN, isAdmin: false };
const on = () => true;
const off = () => false;
const labels = (viewer: Viewer, isOn: () => boolean) => {
  const { main, office } = dashboardMenu(viewer, isOn);
  return [main, office].map((group) => group.map(({ label }) => label));
};

describe("dashboardMenu", () => {
  it("shows an administrator everything that is switched on", () => {
    expect(labels(ADMIN, on)).toEqual([
      [
        "Heute",
        "Alle Anfragen",
        "Aufgaben",
        "Angebote",
        "Warten auf Kunden",
        "Kontakte",
        "Montagekalender",
        "Teams & Anträge",
        "Projekte bei anderen Firmen",
      ],
      [
        "Zahlungen",
        "Partner & Preise",
        "Eingangsrechnungen",
        "Förderungen",
        "Fragebögen",
        "Auswertung",
        "Prüfliste",
        "Änderungsprotokoll",
        "Einstellungen",
        "Betreiber",
      ],
    ]);
    expect(labels(ADMIN, off)).toEqual([
      ["Alle Anfragen", "Montagekalender", "Teams & Anträge"],
      ["Änderungsprotokoll", "Einstellungen"],
    ]);
  });

  it("puts what does not fit into the bar under „Mehr“", () => {
    const names = (isOn: () => boolean) => {
      const { bar, rest, restLabel } = barMenu(dashboardMenu(ADMIN, isOn));
      return [bar.length, restLabel, rest[0].label];
    };
    expect(names(on)).toEqual([4, "Mehr", "Warten auf Kunden"]);
    expect(names(off)).toEqual([3, "Verwaltung", "Änderungsprotokoll"]);
  });

  it("shows „Betreiber“ only to the administrators of SYNERGIE", () => {
    const elsewhere = { ...ADMIN, isOperator: false };
    expect(labels(elsewhere, on)[1]).not.toContain("Betreiber");
    expect(labels(elsewhere, on)[1]).toContain("Einstellungen");
  });

  it("shows the office no pages for administrators", () => {
    expect(labels(OFFICE, on)[1]).toEqual([
      "Zahlungen",
      "Partner & Preise",
      "Eingangsrechnungen",
      "Förderungen",
      "Auswertung",
      "Prüfliste",
    ]);
    expect(labels(OFFICE, off)[1]).toEqual([]);
  });

  it("shows customers and Monteure no prices, whatever is on", () => {
    expect(labels({ ...NOBODY, canSignUpTeam: true }, on)).toEqual([
      ["Alle Anfragen", "Als Montageteam registrieren"],
      [],
    ]);
    expect(labels({ ...NOBODY, canViewMontageCalendar: true }, on)).toEqual([
      [
        "Heute",
        "Alle Anfragen",
        "Aufgaben",
        "Montagekalender",
        "Projekte bei anderen Firmen",
      ],
      [],
    ]);
  });

  it("makes no group for a single entry", () => {
    const { main, office } = dashboardMenu(OFFICE, (key) => key === "dealers");
    expect(main[main.length - 1].label).toBe("Partner & Preise");
    expect(office).toEqual([]);
  });
});

describe("activeEntry", () => {
  const menu = dashboardMenu(ADMIN, on);
  it.each([
    ["/dashboard", "submits"],
    ["/dashboard/", "submits"],
    ["/dashboard/submits/1/angebot", "submits"],
    ["/dashboard/angebote", "offers"],
    ["/dashboard/montagekalender", "calendar"],
    ["/dashboard/montagekalender/verwaltung", "teams"],
    ["/dashboard/partner/1", "partners"],
    ["/dashboard/einstellungen", "settings"],
    ["/dashboard/einstellungen/firma", "settings"],
    ["/dashboard/betreiber/firmen/1", "operator"],
    ["/dashboard/ich", null],
    ["/dashboard/pv-preise", null],
  ])("%s", (path, key) => {
    expect(activeEntry(path, menu)).toBe(key);
  });
});
