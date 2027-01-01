import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type { ToolOutcome } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  addDays,
  todayKey,
} from "@com.synergy/frontend-backend-dashboard/montageDates";
import {
  TOOLS,
  toolsFor,
} from "../../../app/[locale]/api/dashboard/assistant/_tools";
import { GET as statusRoute } from "../../../app/[locale]/api/dashboard/assistant/status/route";
import { isOlderReading } from "../testing/areas";
import { runAs } from "../testing/assistant";
import {
  IDS,
  newWorld,
  type Person,
  requestOf,
  SECRETS,
  switchFeatures,
} from "../testing/world";

// Real routes, several in one test: slow while other checks run.
vi.setConfig({ testTimeout: 30_000 });

vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/companyContext",
  async (load) =>
    (
      await import("../../../../../../packages/frontend/backend/dashboard/src/platform/__tests__/operatorByDefault")
    ).operatorByDefault(load)
);
vi.mock(
  "@clerk/nextjs/server",
  async () => (await import("../testing/login")).clerk
);
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  default: async () => {},
  dbConnect: async () => {},
}));

beforeEach(async () => {
  await newWorld();
});

const PERIOD = { von: todayKey(), bis: addDays(todayKey(), 30) };
type Side = Exclude<Person, "reader" | "stranger">;

/**
 * What each side gets from each reading tool: words that must be in the
 * answer, or null if the tool has to refuse. Every tool needs a line.
 */
const READING: Record<
  string,
  { input?: Record<string, unknown> } & Record<Side, string[] | null>
> = {
  anfragen_suchen: {
    office: ["Karin Kunde", SECRETS.foreignProject],
    crew: ["Karin Kunde"],
    customer: ["Karin Kunde"],
    partner: ["Karin Kunde"],
  },
  projekt_ueberblick: {
    office: ["Montage vorbereiten", SECRETS.internalNote, "Gerüst bestellen"],
    crew: ["Montage vorbereiten", "Team Süd", "Gerüst bestellen"],
    customer: ["Montage vorbereiten", "Team Süd"],
    partner: ["Montage vorbereiten", "Gerüst bestellen"],
  },
  nachrichten_lesen: {
    office: ["erst ab 9 Uhr", SECRETS.hiddenMessage],
    crew: ["erst ab 9 Uhr"],
    customer: ["erst ab 9 Uhr"],
    partner: ["erst ab 9 Uhr"],
  },
  schritte_lesen: {
    office: ["Dach fotografieren", "Max Monteur", SECRETS.hiddenStep],
    crew: ["Dach fotografieren", "Max Monteur"],
    customer: ["Montage vorbereiten"],
    partner: ["Dach fotografieren"],
  },
  meine_aufgaben: {
    office: ['"anzahl":0'],
    crew: ["Montage vorbereiten"],
    customer: ['"anzahl":0'],
    partner: ['"anzahl":0'],
  },
  termine_lesen: {
    input: PERIOD,
    office: ["Team Süd", SECRETS.otherTeam, "Urlaub"],
    crew: ["Team Süd"],
    customer: null,
    partner: null,
  },
  freie_tage: {
    office: ["freieTage", "Kran"],
    crew: ["freieTage"],
    customer: ["freieTage"],
    partner: null,
  },
  dokumente_auflisten: {
    office: ["plan.pdf", "dach.jpg", SECRETS.hiddenFile],
    crew: ["plan.pdf", "dach.jpg"],
    customer: ["plan.pdf", "dach.jpg"],
    partner: ["plan.pdf", "dach.jpg"],
  },
  neue_dateien: {
    office: ["Fotos", "Intern", SECRETS.hiddenStep, "Dach fotografieren"],
    crew: ["Fotos", "Dach fotografieren"],
    customer: ["Fotos"],
    partner: ["Fotos", "Dach fotografieren"],
  },
  anfrage_fuer_dateien: {
    input: { anfragen: [IDS.submit] },
    office: ["Knöpfe"],
    crew: ["Knöpfe"],
    customer: ["Knöpfe"],
    partner: ["Knöpfe"],
  },
  angebote_lesen: {
    office: ["Entwurf Wallbox", "480,00 €", "deckungsbeitrag"],
    crew: null,
    customer: ["2027-001", "480,00 €"],
    partner: null,
  },
  material_lesen: {
    office: ["Kabel 4 mm²", "Bestellt"],
    crew: ["Kabel 4 mm²", "Bestellt"],
    customer: null,
    partner: null,
  },
  arbeit_lesen: {
    office: ["Zusätzliche Steckdose", "8 Stunden", "Max Monteur"],
    crew: ["Zusätzliche Steckdose", "8 Stunden"],
    // Nothing was shown to the customer yet.
    customer: ["link"],
    partner: null,
  },
  unterlagen_lesen: {
    office: ["Arbeitsanweisung", "entwurf"],
    crew: ["Arbeitsanweisung"],
    customer: null,
    partner: null,
  },
  abschluss_lesen: {
    office: ["punkte", "vergleichMitAngebot"],
    crew: null,
    customer: ["abschlussmappe"],
    partner: null,
  },
  personen_lesen: {
    office: ["Karin Kunde", "Paul Partner"],
    crew: ["Karin Kunde", "Max Monteur"],
    customer: ["Max Monteur"],
    partner: ["Max Monteur"],
  },
  was_noch_fehlt: {
    office: ["Foto vom Zählerkasten", "Foto vom Gerüst", "0 von 2"],
    crew: ["Foto vom Gerüst"],
    customer: ["Foto vom Zählerkasten", "läuft"],
    // Nobody has asked them for anything.
    partner: ["angefordert"],
  },
  warten_auf_kunden: {
    office: ["PV-Anlage", "Foto vom Zählerkasten"],
    crew: null,
    customer: null,
    partner: null,
  },
  verlauf_lesen: {
    office: ["Aktueller Schritt", "Olga Büro"],
    crew: null,
    customer: null,
    partner: null,
  },
};

/** Never in an answer for this side, whatever the tool. */
const HIDDEN: Record<Side, string[]> = {
  office: [...SECRETS.contact],
  crew: [
    ...SECRETS.contact,
    SECRETS.purchase,
    SECRETS.hiddenStep,
    SECRETS.hiddenMessage,
    SECRETS.hiddenFile,
    SECRETS.foreignProject,
    SECRETS.foreignMessage,
    SECRETS.otherTeam,
    IDS.foreign,
    IDS.offer,
    IDS.offerDraft,
    IDS.paperDraft,
  ],
  customer: [
    ...SECRETS.contact,
    SECRETS.purchase,
    SECRETS.internalNote,
    SECRETS.hiddenStep,
    SECRETS.hiddenMessage,
    SECRETS.hiddenFile,
    SECRETS.foreignProject,
    SECRETS.foreignMessage,
    SECRETS.otherTeam,
    "deckungsbeitrag",
    "Entwurf Wallbox",
    // Tasks are for the inside.
    "Dach fotografieren",
    "Foto vom Gerüst",
    IDS.foreign,
    IDS.offerDraft,
  ],
  partner: [
    ...SECRETS.contact,
    SECRETS.purchase,
    SECRETS.hiddenStep,
    SECRETS.hiddenMessage,
    SECRETS.hiddenFile,
    SECRETS.foreignProject,
    SECRETS.foreignMessage,
    SECRETS.otherTeam,
    "Kabel 4 mm²",
    "2027-001",
    "Foto vom Gerüst",
    "Foto vom Zählerkasten",
    IDS.foreign,
    IDS.offer,
    IDS.offerDraft,
  ],
};

const expectNothing = ({ isError, text, files, drafts }: ToolOutcome) => {
  expect(isError).toBe(true);
  expect(files).toEqual([]);
  expect(drafts).toEqual([]);
  Object.values(SECRETS)
    .flat()
    .forEach((secret) => expect(text).not.toContain(secret));
};

const readingTools = TOOLS.filter(
  ({ tool }) => tool.kind === "read" && isOlderReading(tool)
).map(({ tool }) => tool.name);

describe("reading tools", () => {
  it("all have a line in this test, or in assistantReadings.test.ts", () => {
    expect([...Object.keys(READING), "datei_lesen"].sort()).toEqual(
      // In two places if it is always there for one side.
      Array.from(new Set(readingTools)).sort()
    );
  });

  describe.each(Object.keys(READING))("%s", (name) => {
    const { input = {}, ...sides } = READING[name];

    it.each(Object.entries(sides) as [Side, string[] | null][])(
      "gives the side „%s“ what the dashboard shows it",
      async (side, words) => {
        // Also those that are not offered to a side: the route decides.
        const answer = await runAs(side, name, input, { anyRole: true });
        if (!words) return expectNothing(answer);
        expect(answer).toMatchObject({ isError: false });
        words.forEach((word) => expect(answer.text).toContain(word));
        HIDDEN[side].forEach((word) => expect(answer.text).not.toContain(word));
      }
    );

    it("tells nobody about an Anfrage of somebody else", async () => {
      for (const side of ["crew", "customer", "partner"] as const) {
        const answer = await runAs(
          side,
          name,
          { ...input, anfrage: IDS.foreign },
          { anyRole: true }
        );
        [
          SECRETS.foreignProject,
          SECRETS.foreignMessage,
          SECRETS.otherTeam,
        ].forEach((word) => expect(answer.text).not.toContain(word));
      }
    });

    it("gives a stranger nothing", async () => {
      const answer = await runAs(
        "stranger",
        name,
        { ...input, anfrage: IDS.submit },
        { anyRole: true, submitId: null }
      );
      if (answer.isError) return expectNothing(answer);
      // The own list of somebody without an Anfrage is simply empty.
      expect(["anfragen_suchen", "meine_aufgaben"]).toContain(name);
      expect(answer.text).toMatch(/"(gefunden|anzahl)":0/);
    });
  });

  it("and cards are a small set for customers and partners", () => {
    const COMMON = [
      "alltag_lesen",
      "anforderung_beantworten",
      "anfrage_fuer_dateien",
      "anfragen_suchen",
      "bereich_oeffnen",
      "betreiber_fragen",
      "datei_lesen",
      "dateien_einsortieren",
      "dokumente_auflisten",
      "gespraech_aendern",
      "gespraeche_lesen",
      "hilfe_lesen",
      "loeschen",
      "mitteilungen_aendern",
      "nachricht_schreiben",
      "nachrichten_lesen",
      "neue_dateien",
      "personen_lesen",
      "projekt_beteiligte",
      "projekt_ueberblick",
      "rundgang_zeigen",
      "schritte_lesen",
      "termine_lesen",
      "was_noch_fehlt",
    ];
    const names = (role: OrderRole) =>
      toolsFor({ role })
        .map(({ name }) => name)
        .sort();
    expect(names("customer")).toEqual(
      [
        ...COMMON,
        "abschluss_lesen",
        "angebote_lesen",
        "arbeit_lesen",
        "freie_tage",
        "termin_waehlen",
        "unterschriften_lesen",
      ].sort()
    );
    expect(names("guest")).toEqual(
      [
        ...COMMON,
        "aufgabe_aendern",
        "aufgaben_anlegen",
        "auftrag_beantworten",
        "auftrag_verrechnen",
        "leute_zum_auftrag",
        "meine_aufgaben",
        "partnerfirmen_lesen",
        "qualifikation_speichern",
        "schritt_planen",
        "verfuegbarkeit_aendern",
      ].sort()
    );
  });

  it("keep prices from the office without the right to see them", async () => {
    expectNothing(await runAs("reader", "angebote_lesen"));
    const closing = await runAs("reader", "abschluss_lesen");
    expect(closing.isError).toBe(false);
    expect(closing.text).not.toContain("€");
    expect((await runAs("reader", "verlauf_lesen")).isError).toBe(true);
  });

  it("are only offered to a side that gets an answer from them", () => {
    TOOLS.forEach(({ tool, roles }) => {
      const line = READING[tool.name];
      // Without a period anybody may ask for the appointment.
      if (!line || tool.name === "termine_lesen") return;
      roles.forEach((role) =>
        expect(line[role === "guest" ? "partner" : role]).not.toBeNull()
      );
    });
  });

  it("tell everybody the appointment of their own Anfrage", async () => {
    for (const side of ["office", "crew", "customer", "partner"] as const) {
      const { text } = await runAs(side, "termine_lesen");
      expect(text).toContain("Team Süd");
      HIDDEN[side].forEach((word) => expect(text).not.toContain(word));
    }
  });
});

describe("messages of all Anfragen", () => {
  const everywhere = { alle_anfragen: true, seit: addDays(todayKey(), -1) };

  it("come from those the person may read", async () => {
    const office = await runAs("office", "nachrichten_lesen", everywhere, {
      submitId: null,
    });
    expect(office.text).toContain(SECRETS.foreignMessage);
    expect(office.text).toContain("Bitte erst ab 9 Uhr kommen.");
    for (const side of ["crew", "customer", "partner"] as const) {
      const { text } = await runAs(side, "nachrichten_lesen", everywhere, {
        submitId: null,
      });
      expect(text).toContain("Bitte erst ab 9 Uhr kommen.");
      HIDDEN[side].forEach((word) => expect(text).not.toContain(word));
    }
    const stranger = await runAs("stranger", "nachrichten_lesen", everywhere, {
      submitId: null,
    });
    expect(stranger.text).toContain('"anzahl":0');
  });

  it("can be only the unread ones, without marking them", async () => {
    const unread = { alle_anfragen: true, nur_ungelesen: true };
    const read = () =>
      runAs("crew", "nachrichten_lesen", unread, { submitId: null });
    expect((await read()).text).toContain('"anzahl":1');
    expect((await read()).text).toContain('"anzahl":1');
    // One's own message is never unread.
    expect(
      (await runAs("customer", "nachrichten_lesen", unread, { submitId: null }))
        .text
    ).toContain('"anzahl":0');
  });
});

describe("the switch of the assistant", () => {
  const status = async (person: Person | null, submitId?: string) => {
    const response = await statusRoute(
      requestOf(
        person,
        `/api/dashboard/assistant/status${submitId ? `?submitId=${submitId}` : ""}`
      )
    );
    return response.ok ? (await response.json()).data : response.status;
  };

  it("is one for each side", async () => {
    await switchFeatures(["dashboardAssistantCustomers"]);
    expect(await status("office", IDS.submit)).toEqual({
      isOn: true,
      role: "office",
    });
    expect(await status("crew", IDS.submit)).toEqual({
      isOn: true,
      role: "crew",
    });
    expect(await status("customer", IDS.submit)).toEqual({
      isOn: false,
      role: "customer",
    });
    expect(await status("customer")).toEqual({ isOn: false, role: "customer" });
    expect(await status("partner", IDS.submit)).toEqual({
      isOn: true,
      role: "guest",
    });
  });

  it("does not open an Anfrage to a stranger", async () => {
    expect(await status("stranger", IDS.submit)).toBe(403);
    expect(await status("partner", IDS.foreign)).toBe(403);
    expect(await status(null)).toBe(401);
  });
});
