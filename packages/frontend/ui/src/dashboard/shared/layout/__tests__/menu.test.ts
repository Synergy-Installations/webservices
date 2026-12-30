import { describe, expect, it } from "vitest";
import { activeEntry, dashboardMenu, MenuViewer } from "../menu";

const NOBODY: MenuViewer = {
  isAdmin: false,
  isMontageAdmin: false,
  canViewMontageCalendar: false,
  canSeePrices: false,
  canManageOffers: false,
  canSearchUsers: false,
  canSignUpTeam: false,
};
const ADMIN: MenuViewer = {
  isAdmin: true,
  isMontageAdmin: true,
  canViewMontageCalendar: true,
  canSeePrices: true,
  canManageOffers: true,
  canSearchUsers: true,
  canSignUpTeam: false,
};
const OFFICE: MenuViewer = { ...ADMIN, isAdmin: false };
const on = () => true;
const off = () => false;
const labels = (viewer: MenuViewer, isOn: () => boolean) => {
  const { main, office } = dashboardMenu(viewer, isOn);
  return [main, office].map((group) => group.map(({ label }) => label));
};

describe("dashboardMenu", () => {
  it("shows an administrator everything that is switched on", () => {
    expect(labels(ADMIN, on)).toEqual([
      ["Alle Anfragen", "Angebote", "Montagekalender", "Teams & Anträge"],
      [
        "Partner & Preise",
        "Förderungen",
        "Auswertung",
        "Prüfliste",
        "Änderungsprotokoll",
        "Einstellungen",
      ],
    ]);
    expect(labels(ADMIN, off)).toEqual([
      ["Alle Anfragen", "Montagekalender", "Teams & Anträge"],
      ["Änderungsprotokoll", "Einstellungen"],
    ]);
  });

  it("shows the office no pages for administrators", () => {
    expect(labels(OFFICE, on)[1]).toEqual([
      "Partner & Preise",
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
      ["Alle Anfragen", "Montagekalender"],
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
    ["/dashboard/pv-preise", null],
  ])("%s", (path, key) => {
    expect(activeEntry(path, menu)).toBe(key);
  });
});
