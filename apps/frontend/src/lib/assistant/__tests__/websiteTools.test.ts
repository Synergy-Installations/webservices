import { createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadPriceList, findFunding } = vi.hoisted(() => ({
  loadPriceList: vi.fn(),
  findFunding: vi.fn(),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/pvPriceListStore", () => ({
  loadPriceList,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/models/funding", () => ({
  default: {
    find: (query: unknown) => ({
      sort: () => ({ lean: () => findFunding(query) }),
    }),
  },
}));

import { fakeClaude } from "@com.synergy/frontend-backend-dashboard/assistant/testing/fakeClaude";
import type { AssistantEvent } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import {
  runTool,
  toolDefinitions,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { runVisitorChat } from "@com.synergy/frontend-backend-dashboard/assistant/visitorRun";
import { resolveFeatures } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { parsePriceList } from "@com.synergy/frontend-backend-dashboard/pvPrices";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { websiteAssistant } from "@com.synergy/frontend-backend-dashboard/websiteAssistant/assistant";
import {
  readCard,
  WAY_PATHS,
  WAYS,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/cards";
import {
  situationOf,
  type WebsiteContext,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/context";
import {
  PAGE_IDS,
  pageOf,
  pageAt,
  type WebsiteLocale,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/pages";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";

const ALL_ON = {
  websiteAssistant: { on: true },
  adviser: { on: true },
  adviserHeatPump: { on: true },
  adviserStorage: { on: true },
  adviserTariff: { on: true },
  fundingInfo: { on: true },
};

const contextWith = (
  stored: unknown = ALL_ON,
  locale: WebsiteLocale = "at-AT"
): WebsiteContext => ({
  locale,
  features: resolveFeatures(stored),
  texts: (namespace) =>
    createTranslator({
      locale,
      messages: (locale === "en" ? english : german) as Record<string, any>,
      namespace: `LandingPage.${namespace}`,
      // A text that is missing must not pass as its key.
      onError: (error) => {
        throw error;
      },
    }) as Translate,
});

const use = async (name: string, input: unknown, context = contextWith()) => {
  const answer = await runTool(
    websiteAssistant.tools.find((tool) => tool.name === name),
    input,
    context,
    { ms: 1_000, hideContactData: false }
  );
  // „10 kWp“ has a space that does not break.
  return { ...answer, text: answer.text.replace(/\u00a0/g, " ") };
};

/** An invented list with round numbers. */
const table = [5, 10, 20].map((kw) =>
  [0, 10, 20].map((kwh) => [600 * kw, 300 * kw, 500 * kwh, 100 * kw])
);
const prices = parsePriceList({
  KW: [5, 10, 20],
  ST: [0, 10, 20],
  CONS: ["Ziegel", "Trapezdach", "Flachdach Süd", "Flachdach Ost-West"],
  stand: "2026-01-31",
  P: { Privat: { Muster: table }, Firma: { Muster: table } },
  C: { Privat: { Muster: [0, 0, 0, 0] }, Firma: { Muster: [0, 0, 0, 0] } },
});
if ("error" in prices) throw new Error(prices.error);

const FUNDING = {
  _id: "1",
  agency: "Musterland",
  audience: "Privatpersonen",
  measure: "Tausch der Heizung",
  amount: "bis zu 1.000 Euro",
  requirements: "",
  combinable: "",
  link: "https://example.com/foerderung",
  validUntil: null,
  asOf: "2026-12-01",
  products: ["heat-pump"],
  released: true,
};

beforeEach(() => {
  loadPriceList.mockReset().mockResolvedValue(prices.list);
  findFunding.mockReset().mockResolvedValue([FUNDING]);
});

describe("seite_lesen", () => {
  it("reads a page in the language of the visitor", async () => {
    const found = await use("seite_lesen", { seite: "leistungen" });
    expect(found.text).toContain("Adresse: /at-AT/leistungen");
    expect(found.text).toContain("Machbarkeitsstudie");
    const english = contextWith(ALL_ON, "en");
    expect(
      (await use("seite_lesen", { seite: "leistungen" }, english)).text
    ).toContain("feasibility study");
  });

  it("does not know pages that are switched off or made up", async () => {
    const off = contextWith({ pvConfigurator: { on: false } });
    for (const seite of ["pv-konfigurator", "energieberater"]) {
      const answer = await use("seite_lesen", { seite }, off);
      expect(answer).toMatchObject({ isError: true });
      expect(answer.text).toContain("gibt es gerade nicht");
    }
    expect(await use("seite_lesen", { seite: "dashboard" })).toMatchObject({
      isError: true,
    });
  });
});

describe("pv_richtwert", () => {
  const HOUSE = { gebaeude: "house", leistung_kwp: 10, speicher_kwh: 10 };

  it("passes on the range of the PV-Konfigurator and what was assumed", async () => {
    const { text, isError } = await use("pv_richtwert", HOUSE);
    expect(isError).toBe(false);
    // 10.000 + 5.000 net, with tax 18.000, plus and minus ten percent.
    expect(text).toMatch(/16\.000\s€ bis 20\.000\s€/);
    expect(text).toContain("inklusive 20 % Umsatzsteuer");
    expect(text).toContain("Preisstand 31.01.2026");
    expect(text).toContain("Unverbindlicher Richtwert");
    expect(text).toContain("Ziegeldach");
    expect(text).toContain("genug Platz");
    expect(text).toContain("10 kWp mit 10 kWh Speicher");
  });

  it("answers in English and without tax for companies", async () => {
    const { text } = await use(
      "pv_richtwert",
      { ...HOUSE, gebaeude: "business" },
      contextWith(ALL_ON, "en")
    );
    expect(text).toMatch(/€13,500 to €16,500/);
    expect(text).not.toContain('Umsatzsteuer":"inkl');
  });

  it("says so if the wish does not fit on the roof", async () => {
    const { text } = await use("pv_richtwert", {
      ...HOUSE,
      flaeche_m2: 26,
    });
    expect(text).toContain("höchstens 6 kWp");
    expect(text).toContain("6 kWp mit 10 kWh Speicher");
  });

  it.each([
    ["nothing about the size", { gebaeude: "house" }, "Es fehlt die Größe"],
    [
      "a large system",
      { gebaeude: "farm", leistung_kwp: 500 },
      "plant SYNERGIE persönlich",
    ],
  ])("has no number for %s", async (_name, input, text) => {
    const answer = await use("pv_richtwert", input);
    expect(answer).toMatchObject({ isError: true });
    expect(answer.text).toContain(text);
    expect(loadPriceList).not.toHaveBeenCalled();
  });

  it("names no price for a facade, without a list or when switched off", async () => {
    const facade = await use("pv_richtwert", { ...HOUSE, montage: "facade" });
    expect(facade.text).toContain("kein_preis");
    expect(facade.text).not.toContain("€");
    loadPriceList.mockResolvedValue(null);
    expect((await use("pv_richtwert", HOUSE)).text).not.toContain("€");
    const off = contextWith({ pvConfigurator: { on: false } });
    expect(await use("pv_richtwert", HOUSE, off)).toMatchObject({
      isError: true,
    });
  });

  it("counts a planned car and heat pump with the usual values", async () => {
    const without = await use("pv_richtwert", HOUSE);
    const more = await use("pv_richtwert", {
      ...HOUSE,
      heizung: "heatPumpPlanned",
      elektroauto: "yes",
    });
    expect(without.text).not.toContain("Wärmepumpe");
    expect(more.text).toMatch(/geplante Wärmepumpe [\d.]+ kWh/);
    expect(more.text).toMatch(/Elektroauto 2\.400 kWh/);
  });
});

describe("energie_einschaetzung", () => {
  it("fills in what the visitor did not say and tells Claude", async () => {
    const { text, isError } = await use("energie_einschaetzung", {
      thema: "heat-pump",
      gebaeude: "house",
      antworten: { constructionYear: 1985, livingArea: 140, heating: "gas" },
    });
    expect(isError).toBe(false);
    const { angaben, angenommen, einschaetzung, grundlagen, hinweis } =
      JSON.parse(text.replace(/<\/?material>/g, ""));
    expect(angaben).toMatchObject({ Baujahr: "1985", Wohnfläche: "140 m²" });
    expect(Object.keys(angenommen)).toContain("Dämmung");
    expect(Object.keys(einschaetzung).length).toBeGreaterThan(2);
    expect(grundlagen.join(" ")).toMatch(/Stand/);
    expect(hinweis).toContain("keine Zusage");
  });

  it("sees some houses only in person", async () => {
    const { text } = await use("energie_einschaetzung", {
      thema: "heat-pump",
      gebaeude: "house",
      antworten: { special: "monument" },
    });
    expect(text).not.toMatch(/\d+ (bis|kWh)/);
  });

  it("works for every product that is switched on, in both languages", async () => {
    for (const locale of ["at-AT", "en"] as const) {
      for (const thema of ["heat-pump", "storage", "tariff"]) {
        const answer = await use(
          "energie_einschaetzung",
          { thema, gebaeude: "row" },
          contextWith(ALL_ON, locale)
        );
        expect(answer.isError, answer.text).toBe(false);
      }
    }
  });

  it("refuses what is switched off and numbers that make no sense", async () => {
    const input = { thema: "renovation", gebaeude: "house" };
    expect(await use("energie_einschaetzung", input)).toMatchObject({
      isError: true,
    });
    expect(
      await use("energie_einschaetzung", {
        thema: "storage",
        gebaeude: "house",
        antworten: { pvKwp: -4 },
      })
    ).toMatchObject({ isError: true });
  });
});

describe("foerderungen_lesen", () => {
  it("passes on released entries with their date and shows the sources", async () => {
    const { text, cards } = await use("foerderungen_lesen", {});
    expect(findFunding).toHaveBeenCalledWith(
      expect.objectContaining({ released: true })
    );
    expect(text).toContain("bis zu 1.000 Euro");
    expect(text).toContain("01.12.2026");
    expect(cards.map(readCard)).toEqual([
      {
        kind: "funding",
        sources: [
          {
            measure: FUNDING.measure,
            agency: FUNDING.agency,
            link: FUNDING.link,
            asOf: FUNDING.asOf,
          },
        ],
      },
    ]);
  });

  it("says that it knows nothing instead of guessing", async () => {
    const other = await use("foerderungen_lesen", { thema: "storage" });
    expect(other.text).toContain("keine geprüften Hinweise");
    expect(other.cards).toEqual([]);
    findFunding.mockClear();
    await use("foerderungen_lesen", {}, contextWith({}));
    expect(findFunding).not.toHaveBeenCalled();
  });
});

describe("wege_zeigen", () => {
  it("shows only ways that are open", async () => {
    const off = contextWith({});
    const { text, cards } = await use(
      "wege_zeigen",
      { wege: ["energieberater", "whatsapp"] },
      off
    );
    expect(cards.map(readCard)).toEqual([{ kind: "way", way: "whatsapp" }]);
    expect(text).toContain("Gerade nicht verfügbar: energieberater");
    expect(
      await use("wege_zeigen", { wege: ["energieberater"] }, off)
    ).toMatchObject({ isError: true, cards: [] });
  });

  it("leads to pages that exist", () => {
    for (const way of WAYS) {
      const path = WAY_PATHS[way];
      if (path) expect(pageAt(path), way).not.toBeNull();
    }
  });
});

describe("anfrage_vorbereiten", () => {
  it("fills in the form and sends nothing", async () => {
    const { text, cards } = await use("anfrage_vorbereiten", {
      anliegen: "Angebot für 30 kWp auf einem Blechdach",
      ort: "Baden",
    });
    expect(cards.map(readCard)).toEqual([
      {
        kind: "request",
        concern: "Angebot für 30 kWp auf einem Blechdach",
        place: "Baden",
      },
    ]);
    expect(text).toContain("Gesendet ist noch nichts");
  });
});

describe("readCard", () => {
  it("takes nothing it does not know", () => {
    expect(readCard({ kind: "way", data: { way: "javascript:" } })).toBeNull();
    expect(readCard({ kind: "other", data: {} })).toBeNull();
    expect(
      readCard({
        kind: "funding",
        data: { sources: [{ link: "javascript:alert(1)" }] },
      })
    ).toBeNull();
  });
});

describe("what Claude is told", () => {
  it("is the same for every visitor and names every page", () => {
    const { system } = websiteAssistant;
    for (const id of PAGE_IDS) {
      expect(system).toContain(`- ${id} (${pageOf(id).path}): `);
    }
    expect(system).toMatch(/\b122\b/);
    expect(system).toMatch(/\b144\b/);
    // Everything below is paid for with every question.
    expect(system.length).toBeLessThan(8_000);
    expect(JSON.stringify(toolDefinitions(websiteAssistant.tools))).toContain(
      "energie_einschaetzung"
    );
  });

  it("knows language, page and what is switched on", () => {
    const on = situationOf(contextWith(ALL_ON, "en"), "kontakt").join("\n");
    expect(on).toContain("/en/kontakt");
    expect(on).toContain("„kontakt“");
    expect(on).toContain("Wärmepumpe, Stromspeicher, Stromtarif");
    const off = situationOf(contextWith({}), null).join("\n");
    expect(off).toContain("Den Energieberater gibt es gerade nicht");
    expect(off).toContain("Der PV-Konfigurator ist verfügbar");
    expect(off).toContain("keine geprüften Hinweise");
  });

  it("answers a question with its tools", async () => {
    const { client, requests } = fakeClaude([
      {
        calls: [
          { name: "seite_lesen", input: { seite: "start" } },
          { name: "wege_zeigen", input: { wege: ["kontaktformular"] } },
        ],
      },
      { text: "Wir arbeiten in ganz Österreich." },
    ]);
    const events: AssistantEvent[] = [];
    const context = contextWith();
    await runVisitorChat({
      headers: new Headers(),
      messages: [{ role: "user", text: "Wo arbeiten Sie?" }],
      assistant: websiteAssistant,
      context,
      situation: situationOf(context, "start"),
      emit: (event) => events.push(event),
      deps: {
        client,
        meter: { record: async () => undefined },
        mayAnswer: async () => true,
      },
    });
    expect(events.filter(({ type }) => type === "card")).toHaveLength(1);
    expect(events[events.length - 1]).toEqual({ type: "done" });
    const second = JSON.stringify(requests[1]);
    // Our own address is public and stays.
    expect(second).toContain("Wo sind Sie tätig?");
    expect(second).toContain("+43 664 244 87 42");
  });
});
