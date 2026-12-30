import { describe, it, expect } from "vitest";
import {
  capabilityCatalog,
  extractRequirements,
  findTeamCover,
  parseCapabilities,
  uncoverableRequirements,
} from "../capabilities";
import { planForStart, spanTeamCount } from "../availability";
import { DEFAULT_MONTAGE_CONFIG } from "../config";

const cfg = DEFAULT_MONTAGE_CONFIG;
const A = "6ac379f064b49b0ec72df5e1";
const B = "6ac379f064b49b0ec72df5e2";
const C = "6ac379f064b49b0ec72df5e3";

/** Funnel state as saved on a Submit: keys carry a random suffix, uids don't. */
const submitData = (
  formUid: string,
  selectedUids: string[],
  extra: Record<string, unknown> = {}
) => ({
  "q-abcde": {
    form: {
      [`${formUid}-x1y2z`]: {
        uid: formUid,
        type: "card-popup",
        ...extra,
        options: Object.fromEntries(
          selectedUids.map((uid) => [
            `${uid}-k9k9k`,
            { uid, title: uid.toUpperCase() },
          ])
        ),
        selected: {
          selectedOptionsUid: selectedUids.map((uid) => `${uid}-k9k9k`),
        },
      },
    },
  },
});

describe("extractRequirements", () => {
  it("reads the legacy Komponenten form by uid (old submits without flag)", () => {
    const r = extractRequirements(
      submitData("interested-products-komponenten-cards", [
        "wallbox",
        "speicher",
      ])
    );
    expect(r.keys).toEqual(["komponenten:speicher", "komponenten:wallbox"]);
    expect(r.labels).toEqual({
      "komponenten:speicher": "SPEICHER",
      "komponenten:wallbox": "WALLBOX",
    });
  });

  it("reads the Schnittstelle form as Dienstleistungen (legacy uid)", () => {
    const r = extractRequirements(
      submitData("interested-products-schnittstelle", ["ac-installation"])
    );
    expect(r.keys).toEqual(["dienstleistungen:ac-installation"]);
  });

  it("follows the montageCapability flag, so funnel changes need no code change", () => {
    const flagged = extractRequirements(
      submitData("new-services-form", ["wärmepumpe"], {
        montageCapability: "dienstleistungen",
      })
    );
    expect(flagged.keys).toEqual(["dienstleistungen:wärmepumpe"]);

    const unflagged = extractRequirements(
      submitData("interested-products-dachtyp", ["ziegel"])
    );
    expect(unflagged.keys).toEqual([]);
  });

  it("keeps equally named options of both questions apart", () => {
    const data = {
      ...submitData("interested-products-komponenten-cards", ["speicher"]),
      ...Object.fromEntries(
        Object.entries(
          submitData("interested-products-schnittstelle", ["speicher"])
        ).map(([, q]) => ["q-fghij", q])
      ),
    };
    const r = extractRequirements(data);
    expect(r.keys).toEqual([
      "dienstleistungen:speicher",
      "komponenten:speicher",
    ]);
    expect(r.labels["komponenten:speicher"]).toBe("SPEICHER (Komponenten)");
    expect(r.labels["dienstleistungen:speicher"]).toBe(
      "SPEICHER (Dienstleistungen)"
    );
  });

  it("builds the catalog from the raw funnel config, incl. new options", () => {
    const catalog = capabilityCatalog({
      komponenten: {
        form: {
          "interested-products-komponenten-cards": {
            montageCapability: "komponenten",
            options: {
              paneele: { title: "Paneele" },
              speicher: { title: "Speicher" },
            },
          },
          other: { options: { x: { title: "X" } } },
        },
      },
      schnittstellen: {
        form: {
          "interested-products-schnittstelle": {
            montageCapability: "dienstleistungen",
            options: {
              speicher: { title: "Speicher" },
              wärmepumpe: { title: "Wechselrichter" },
            },
          },
        },
      },
    });
    expect(catalog.map((c) => c.key)).toEqual([
      "komponenten:paneele",
      "komponenten:speicher",
      "dienstleistungen:speicher",
      "dienstleistungen:wärmepumpe",
    ]);
    expect(catalog.map((c) => c.label)).toEqual([
      "Paneele",
      "Speicher (Komponenten)",
      "Speicher (Dienstleistungen)",
      "Wechselrichter",
    ]);
  });
});

describe("parseCapabilities", () => {
  it("dedupes, sorts and validates keys", () => {
    expect(
      parseCapabilities([
        "komponenten:wallbox",
        "dienstleistungen:wärmepumpe",
        "komponenten:wallbox",
      ])
    ).toEqual(["dienstleistungen:wärmepumpe", "komponenten:wallbox"]);
    expect(() => parseCapabilities("komponenten:speicher")).toThrow(
      "INVALID_CAPABILITIES"
    );
    expect(() => parseCapabilities(["speicher"])).toThrow(
      "INVALID_CAPABILITIES"
    );
    expect(() => parseCapabilities(["komponenten:Bad Key"])).toThrow(
      "INVALID_CAPABILITIES"
    );
  });
});

describe("findTeamCover", () => {
  const all = { _id: A, capabilities: ["paneele", "speicher", "wallbox"] };
  const pvSpeicher = { _id: A, capabilities: ["paneele", "speicher"] };
  const wallbox = { _id: B, capabilities: ["wallbox"] };
  const none = { _id: C, capabilities: [] };

  it("prefers one team that can do everything", () => {
    const cover = findTeamCover({
      requirements: ["speicher", "wallbox"],
      teams: [wallbox, all],
    });
    expect(cover?.teamIds).toEqual([A]);
    expect(cover?.assignments).toEqual([
      { teamId: A, capabilities: ["speicher", "wallbox"] },
    ]);
  });

  it("combines teams when no single team covers the job", () => {
    const cover = findTeamCover({
      requirements: ["paneele", "speicher", "wallbox"],
      teams: [pvSpeicher, wallbox],
    });
    expect(cover?.teamIds).toEqual([A, B]);
    expect(cover?.assignments).toEqual([
      { teamId: A, capabilities: ["paneele", "speicher"] },
      { teamId: B, capabilities: ["wallbox"] },
    ]);
    expect(cover?.uncovered).toEqual([]);
  });

  it("never uses teams without capabilities", () => {
    expect(findTeamCover({ requirements: [], teams: [none] })).toBeNull();
    expect(
      findTeamCover({ requirements: [], teams: [none, wallbox] })?.teamIds
    ).toEqual([B]);
  });

  it("forces the customer's preferred team into the cover", () => {
    const cover = findTeamCover({
      requirements: ["paneele", "wallbox"],
      teams: [all, wallbox],
      preferredTeamId: B,
    });
    expect(cover?.teamIds).toEqual([B, A]);
    expect(cover?.assignments).toEqual([
      { teamId: B, capabilities: ["wallbox"] },
      { teamId: A, capabilities: ["paneele"] },
    ]);
  });

  it("returns null when nothing covers a requirement", () => {
    expect(
      findTeamCover({ requirements: ["notstrom"], teams: [all, wallbox] })
    ).toBeNull();
    expect(uncoverableRequirements(["notstrom", "wallbox"], [all])).toEqual([
      "notstrom",
    ]);
  });
});

describe("planForStart in capability mode", () => {
  const teams = [
    { _id: A, capabilities: ["paneele", "speicher"] },
    { _id: B, capabilities: ["wallbox"] },
    { _id: C, capabilities: ["paneele", "speicher", "wallbox"] },
  ];

  it("uses the full single-team span for every team (no halving)", () => {
    // 35 kWp → 4 days per team; capability split must not halve it.
    const plan = planForStart(
      "2026-12-07",
      4,
      teams.slice(0, 2),
      new Set(),
      cfg,
      {
        requirements: ["paneele", "wallbox"],
      }
    );
    expect(plan?.teamIds).toEqual([A, B]);
    expect(plan?.placements.every((p) => p.workingDays.length === 4)).toBe(
      true
    );
    expect(spanTeamCount({ requirements: ["paneele", "wallbox"] })).toBe(1);
    expect(spanTeamCount({ teamIds: [A, B] })).toBe(2); // explicit = halving
  });

  it("falls back to another combination when a team is busy on the start day", () => {
    const busy = new Set([`${C}|2026-12-07`]);
    const plan = planForStart("2026-12-07", 2, teams, busy, cfg, {
      requirements: ["speicher", "wallbox"],
    });
    expect(plan?.teamIds.sort()).toEqual([A, B].sort());
  });

  it("picks the single all-rounder when it is free", () => {
    const plan = planForStart("2026-12-07", 2, teams, new Set(), cfg, {
      requirements: ["speicher", "wallbox"],
    });
    expect(plan?.teamIds).toEqual([C]);
  });
});
