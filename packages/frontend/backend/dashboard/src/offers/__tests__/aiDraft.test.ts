import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { EMPTY_PV_PLAN } from "../../pvConfigurator/plan";
import { askForOfferDraft, cleanAiDraft, contentFromAiDraft } from "../aiDraft";
import {
  articlesForClaude,
  materialOfSubmit,
  withoutContactData,
} from "../aiMaterial";
import { calculate, EMPTY_CALCULATION } from "../calculation";
import { releaseProblems } from "../offer";
import {
  CABLES,
  EXAMPLE_ARTICLES,
  EXAMPLE_VALUES,
  MODULE,
  TODAY,
} from "./exampleValues";

vi.mock("../../db/utils/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);

const KNOWN = {
  name: "Familie Maria Muster",
  address: "Musterstraße 12, 1000 Musterstadt",
};

const ANSWER = {
  handover: "wechselrichter",
  components: ["paneele", "rocket"],
  kwp: 12,
  modules: 30,
  roofType: "tile",
  articles: [
    { key: "a1", quantity: 25 },
    { key: "A99", quantity: 2 },
  ],
  otherArticles: [{ name: "Ziegelersatzblech", quantity: 40, unit: "piece" }],
  surcharges: [{ key: "cableDown", metres: 0 }],
  effort: ["complexLayout"],
  electrical: false,
  intro: "Danke für Ihre Anfrage.\nDas kostet 9.000 €.",
  service: "Montage der Module",
  excluded: "",
  assumptions: "",
  questions: ["Wie alt ist das Dach?", " "],
};

describe("what Claude gets to read", () => {
  it.each([
    ["Schreiben Sie an maria@example.com bitte", "[E-Mail]"],
    ["Tel. +43 664 123 45 67", "[Telefon]"],
    ["Tel. 0664/1234567", "[Telefon]"],
    ["LG Maria", "[Name]"],
    ["Fam. MUSTER hier", "[Name]"],
    ["Wir wohnen in der Musterstraße 12", "[Adresse]"],
    ["Das Haus in Musterstadt", "[Ort]"],
    ["Bei der Oma, Lange Gasse 3/4", "[Adresse]"],
  ])("has no contact data: %s", (text, mark) => {
    const clean = withoutContactData(text, KNOWN);
    expect(clean).toContain(mark);
    expect(clean).not.toMatch(
      /maria|muster|example\.com|123 ?45|1234567|gasse/i
    );
  });

  it("keeps what matters", () => {
    for (const text of [
      "Ab 01.02.2027 geht es, 9,8 kWp und 25 Module mit 400 W",
      "Kabelweg 12 m, Verbrauch 12.000 kWh",
      "Familie und Firma",
    ]) {
      expect(withoutContactData(text, KNOWN)).toBe(text);
    }
  });

  const submit = {
    title: "Anfrage von Maria Muster",
    data: {
      a: {
        form: {
          roof: {
            uid: "interested-products-dachtyp",
            title: "Untergrund",
            selected: { selectedOptions: ["Ziegel"] },
          },
          note: {
            uid: "interested-products-text",
            title: "Anmerkung",
            selected: { inputValue: "Bitte Maria anrufen: 0664 1234567" },
          },
        },
      },
      b: {
        form: {
          name: {
            uid: "submit-form-name",
            title: "Name",
            selected: { inputValue: "Maria Muster" },
          },
          plz: {
            uid: "other",
            title: "Postleitzahl",
            selected: { inputValue: "1000" },
          },
          plan: {
            uid: "project-pv-plan-configurator",
            selected: { pvPlan: { ...EMPTY_PV_PLAN, postalCode: "1000" } },
          },
        },
      },
    },
  };

  it("leaves out the contact page and cleans the rest", () => {
    const text = materialOfSubmit(submit, [
      { fromOffice: false, text: "Ich bin die Maria, maria@example.com" },
      { fromOffice: true, text: "Wie steil ist das Dach?" },
    ]);
    expect(text).toContain("Untergrund: Ziegel");
    expect(text).toContain("Kunde: Ich bin die [Name], [E-Mail]");
    expect(text).toContain("Büro: Wie steil");
    expect(text).not.toMatch(/Maria|Muster|1000|1234567|example/);
  });

  it("has articles without prices, those that are needed first", () => {
    const { list, byKey } = articlesForClaude(EXAMPLE_ARTICLES, {
      components: ["paneele"],
      roofType: null,
    });
    expect(list.split("\n")[0]).toBe("A1: Mustermodul 400 W (Module, Stück)");
    expect(byKey.get("A1")?._id).toBe(MODULE._id);
    expect(byKey.size).toBe(EXAMPLE_ARTICLES.length);
    expect(list).not.toMatch(/100|€|Beispielliste/);
  });
});

describe("what Claude may decide", () => {
  const { byKey } = articlesForClaude(EXAMPLE_ARTICLES, {
    components: ["paneele"],
    roofType: null,
  });
  const start = { ...EMPTY_CALCULATION, kwp: 10 };
  const draft = cleanAiDraft(ANSWER, start, byKey);

  it("is taken from our lists only", () => {
    expect(draft.input).toMatchObject({
      handover: "wechselrichter",
      components: ["paneele"],
      // What the Anfrage says counts before what Claude read.
      kwp: 10,
      modules: 30,
      roofType: "tile",
      articles: [{ articleId: MODULE._id, quantity: 25 }],
      surcharges: [{ key: "cableDown", metres: null }],
      effort: [{ key: "complexLayout", cents: null }],
      electrical: false,
    });
    expect(draft.unknown).toEqual([
      {
        name: "Artikel „A99“ (nicht in der Liste)",
        quantity: 2,
        unit: "piece",
      },
      { name: "Ziegelersatzblech", quantity: 40, unit: "piece" },
    ]);
    expect(draft.questions).toEqual(["Wie alt ist das Dach?"]);
  });

  it("is never an amount", () => {
    expect(draft.texts.intro).toBe("Danke für Ihre Anfrage.");
    const tricked = cleanAiDraft(
      { ...ANSWER, margins: { material: 0 }, lineMargins: { mounting: 0 } },
      start,
      byKey
    );
    expect(tricked.input.margins).toEqual({});
    expect(tricked.input.lineMargins).toEqual({});
  });

  it("survives any answer", () => {
    for (const answer of [null, [], "text", { articles: "x", kwp: "9" }]) {
      expect(cleanAiDraft(answer, start, byKey).input).toMatchObject({
        kwp: 10,
        articles: [],
      });
    }
  });

  it("becomes a draft that cannot be released unseen", () => {
    const calculation = calculate(draft.input, {
      values: EXAMPLE_VALUES,
      articles: EXAMPLE_ARTICLES,
      today: TODAY,
    });
    const content = contentFromAiDraft(draft, calculation, {
      validUntil: "2027-04-01",
      recipient: "Maria Muster",
      payment: "Wie immer",
    });
    expect(content.lines.every((line) => line.fromClaude)).toBe(true);
    expect(content.textsFromClaude).toBe(true);
    expect(content.texts).toMatchObject({
      intro: "Guten Tag,\nDanke für Ihre Anfrage.",
      service: "Montage der Module",
      // Nothing from Claude: our own text stays.
      excluded: "Elektroinstallation (AC)",
      payment: "Wie immer",
    });
    const added = content.lines.filter(({ id }) => id.startsWith("hand:"));
    expect(added).toHaveLength(2);
    expect(added.every((line) => line.unitCents === null)).toBe(true);
    // The price of the module is ours.
    expect(
      content.lines.find(({ articleId }) => articleId === MODULE._id)?.unitCents
    ).toBe(120_00);
    expect(releaseProblems(content, TODAY)).toHaveLength(3);
  });
});

describe("askForOfferDraft", () => {
  it("asks without prices and gives back a draft", async () => {
    const requests: any[] = [];
    const client = new Anthropic({
      apiKey: "test",
      fetch: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)));
        return new Response(
          JSON.stringify({
            id: "msg_1",
            type: "message",
            role: "assistant",
            model: "claude-opus-5-5",
            content: [{ type: "text", text: JSON.stringify(ANSWER) }],
            stop_reason: "end_turn",
            usage: { input_tokens: 1, output_tokens: 1 },
          }),
          { headers: { "content-type": "application/json" } }
        );
      },
    });
    const draft = await askForOfferDraft(
      {
        text: "Untergrund: Ziegel",
        start: { ...EMPTY_CALCULATION, components: ["kabelweg"] },
        articles: EXAMPLE_ARTICLES,
      },
      { client, meter: { mayCall: async () => true, record: async () => {} } }
    );
    // „A1“ is the first article of the list that was sent.
    expect(draft.input.articles[0].articleId).toBe(CABLES._id);
    const { content } = requests[0].messages[0];
    expect(content).toContain("Untergrund: Ziegel");
    expect(content).toContain("A1: Kabel und Stecker");
    expect(content).not.toMatch(/€|Beispielliste/);
  });
});
