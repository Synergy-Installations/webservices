import { describe, expect, it, vi } from "vitest";
import {
  parseServicePrices,
  positionChanges,
  type PricesByService,
  readPricesByService,
  type ServicePosition,
  shippedPositions,
  unitCost,
} from "../../services/positions";
import { SHIPPED_KEYS } from "../../services/shipped";
import { positionsForClaude } from "../aiServices";
import { cleanAiDraft, contentFromAiDraft } from "../aiDraft";
import {
  calculate,
  type CalculationInput,
  EMPTY_CALCULATION,
  type PricedArticle,
  readCalculationInput,
  withServices,
} from "../calculation";
import { readValues } from "../calculationValues";
import { contentFromCalculation } from "../createContent";
import { offerForCustomer } from "../customerView";
import { lineNet, serviceParts } from "../lines";
import { parseOfferContent } from "../offer";
import { offerDocument } from "../offerPdf";
import type { ServiceInput } from "../serviceCalculation";
import { exampleOffer } from "./exampleOffer";
import { EXAMPLE_ARTICLES, EXAMPLE_VALUES, TODAY } from "./exampleValues";

vi.mock("../../db/utils/mongodb", () => ({
  dbConnect: async () => undefined,
}));

const source = { source: "Beispiel", assumed: false, asOf: "2027-02-01" };
const position = (
  id: string,
  rest: Partial<ServicePosition> = {}
): ServicePosition => ({
  id,
  name: `Position ${id}`,
  group: "labour",
  unit: "flat",
  cents: null,
  hours: null,
  goods: null,
  usual: true,
  ...rest,
});

/** Invented, round numbers. */
const PRICES: PricesByService = {
  wallbox: {
    positions: [
      position("geraet", {
        name: "Wallbox",
        group: "material",
        unit: "measure",
        goods: "wallboxes",
      }),
      position("montage", { unit: "measure", hours: 3 }),
      position("leitung", { unit: "metre", cents: 2_00, hours: 0.25 }),
      position("graben", { unit: "metre", cents: 50_00, usual: false }),
    ],
    provenance: source,
  },
  waermepumpe: {
    positions: [
      position("aufstellen", { cents: 100_00, hours: 10 }),
      position("leistung", { unit: "measure", cents: 30_00 }),
      position("offen", { name: "Fundament" }),
    ],
    provenance: { ...source, assumed: true },
  },
};
const VALUES = { ...EXAMPLE_VALUES, services: PRICES };
const WALLBOX: PricedArticle = {
  _id: "e".repeat(24),
  number: "",
  name: "Musterladebox 11",
  goodsGroup: "wallboxes",
  group: "material",
  unit: "piece",
  roofTypes: [],
  active: true,
  price: { ...source, cents: 500_00 },
};

const wallbox = (rest: Partial<ServiceInput> = {}): ServiceInput => ({
  key: "wallbox",
  name: "Wallbox",
  origin: "wallbox",
  label: "Anzahl",
  unit: "Stück",
  units: 2,
  positions: [
    { id: "geraet", quantity: null },
    { id: "montage", quantity: null },
    { id: "leitung", quantity: 20 },
  ],
  articles: [{ articleId: WALLBOX._id, quantity: null }],
  ...rest,
});
const pumpe = (rest: Partial<ServiceInput> = {}): ServiceInput => ({
  key: "waermepumpe",
  name: "Wärmepumpe",
  origin: "waermepumpe",
  label: "Heizlast",
  unit: "kW",
  units: 10,
  positions: [
    { id: "aufstellen", quantity: null },
    { id: "leistung", quantity: null },
  ],
  articles: [],
  ...rest,
});
const PV: CalculationInput = {
  ...EMPTY_CALCULATION,
  kwp: 10,
  handover: "wechselrichter",
  electrical: true,
};
const plant = { key: "pv", name: "Photovoltaik" };

const run = (input: CalculationInput, values = VALUES) =>
  calculate(input, {
    values,
    articles: [...EXAMPLE_ARTICLES, WALLBOX],
    today: TODAY,
  });
const netOf = (input: CalculationInput) =>
  Object.fromEntries(run(input).lines.map((line) => [line.id, lineNet(line)]));

describe("typische Positionen", () => {
  it("come without prices and without working time", () => {
    for (const key of SHIPPED_KEYS) {
      const positions = shippedPositions(key);
      // Photovoltaik has its own calculation.
      expect(positions.length > 0).toBe(key !== "pv");
      expect(new Set(positions.map(({ id }) => id)).size).toBe(
        positions.length
      );
      expect(
        positions.every(({ cents, hours }) => cents === null && hours === null)
      ).toBe(true);
      expect(parseServicePrices({ positions })).toEqual({
        value: { positions, provenance: null },
      });
    }
    expect(shippedPositions("dachdecken")).toEqual([]);
    expect(shippedPositions("constructor")).toEqual([]);
  });

  it("cost material plus working time, and never a guess", () => {
    const cost = (rest: Partial<ServicePosition>, unit = "Stück") =>
      unitCost(position("a", rest), unit, 40_00);
    expect(cost({ cents: 10_00, hours: 1.5 }).cents).toBe(70_00);
    expect(cost({ hours: 0.25 }).cents).toBe(10_00);
    expect(cost({ cents: 0 }).cents).toBe(0);
    expect(cost({}).lacks).toBe("price");
    // An hour costs what an hour costs, unless there is another price.
    expect(cost({ unit: "hour" }).cents).toBe(40_00);
    expect(cost({ unit: "hour", cents: 55_00 }).cents).toBe(55_00);
    expect(cost({ unit: "measure" }, "Stunden").cents).toBe(40_00);
    expect(unitCost(position("a", { hours: 1 }), "", null).lacks).toBe(
      "hourPrice"
    );
  });

  it("need a source as soon as there is a number", () => {
    const body = {
      positions: [
        { ...position("a"), cents: "12,50", hours: "1,5", usual: true },
      ],
    };
    expect(parseServicePrices(body, TODAY)).toMatchObject({
      errors: { source: expect.any(String) },
    });
    const read = parseServicePrices({ ...body, provenance: source }, TODAY);
    expect(read).toMatchObject({
      value: { positions: [{ cents: 12_50, hours: 1.5 }], provenance: source },
    });
    expect(
      parseServicePrices(
        {
          positions: [
            { ...position("a"), name: "", cents: "viel", hours: -1 },
            position("a"),
          ],
        },
        TODAY
      )
    ).toMatchObject({
      errors: {
        "positions.0.name": expect.any(String),
        "positions.0.cents": expect.any(String),
        "positions.0.hours": expect.any(String),
        "positions.1.name": expect.any(String),
      },
    });
  });

  it("are read back from the database, and broken ones are left out", () => {
    expect(readPricesByService(PRICES)).toEqual(PRICES);
    expect(
      readPricesByService({ "$bad key": PRICES.wallbox, wallbox: "?" })
    ).toBeUndefined();
    expect(readValues({ ...EXAMPLE_VALUES }).services).toBeUndefined();
    expect(readValues(VALUES).services).toEqual(PRICES);
  });

  it("say what changed", () => {
    const after = {
      ...PRICES.wallbox,
      positions: PRICES.wallbox.positions
        .slice(1)
        .map((entry) =>
          entry.id === "montage" ? { ...entry, hours: 4 } : entry
        ),
    };
    expect(
      positionChanges("Wallbox", PRICES.wallbox, after).map(
        ({ before, after: next }) => [before, next]
      )
    ).toEqual([
      ["Wallbox: ohne Preis, Material", null],
      [
        "Position montage: 3 h je Kennzahl der Leistung, Bauleistung",
        "Position montage: 4 h je Kennzahl der Leistung, Bauleistung",
      ],
    ]);
  });
});

describe("the calculation of a service", () => {
  it("multiplies material and working time, with the Aufschlag of the group", () => {
    const { lines, missing, totals } = run(
      withServices(EMPTY_CALCULATION, { services: [wallbox()], plant: null })
    );
    expect(missing).toEqual([]);
    expect(
      lines.map(({ id, quantity, unit, purchaseCents, unitCents }) => [
        id,
        quantity,
        unit,
        purchaseCents,
        unitCents,
      ])
    ).toEqual([
      // The chosen article takes the place of the position „Wallbox“.
      [`s:wallbox:a:${WALLBOX._id}`, 2, "piece", 500_00, 600_00],
      ["s:wallbox:p:montage", 2, "piece", 120_00, 150_00],
      ["s:wallbox:p:leitung", 20, "metre", 12_00, 15_00],
    ]);
    expect(totals.netCents).toBe(1200_00 + 300_00 + 300_00);
    expect(lines.every(({ service }) => service === "wallbox")).toBe(true);
  });

  it("names every price, size and quantity that is missing", () => {
    const { lines, missing } = run(
      withServices(EMPTY_CALCULATION, {
        services: [
          wallbox({
            articles: [],
            positions: [
              { id: "geraet", quantity: null },
              { id: "leitung", quantity: null },
            ],
          }),
          pumpe({
            units: null,
            positions: [
              { id: "leistung", quantity: null },
              { id: "offen", quantity: null },
            ],
          }),
        ],
        plant: null,
      })
    );
    expect(missing.map(({ what }) => what)).toEqual([
      "Artikel oder Preis für „Wallbox“ (Wallbox)",
      "Menge für „Position leitung“ (Wallbox)",
      "Angabe für „Wärmepumpe“: Heizlast",
      "Preis für „Fundament“ (Wärmepumpe)",
    ]);
    expect(lines.map(({ unitCents }) => unitCents)).toEqual([null, null]);
    expect(
      run(
        withServices(EMPTY_CALCULATION, {
          services: [wallbox()],
          plant: null,
        }),
        { ...VALUES, check: { hourCents: null, reservePercent: 20 } }
      ).missing
    ).toContainEqual({ what: "Stundensatz", where: "values" });
  });

  it("makes one amount of a Kennzahl that is no unit, like kW", () => {
    const { lines } = run(
      withServices(EMPTY_CALCULATION, { services: [pumpe()], plant: null })
    );
    expect(lines[1]).toMatchObject({
      type: "für 10 kW",
      quantity: 1,
      unit: "flat",
      purchaseCents: 300_00,
      unitCents: 375_00,
      price: { assumed: true, source: "Beispiel: Position leistung" },
    });
  });

  it("only takes what the offer contains", () => {
    const input = (variant: CalculationInput["variant"]) =>
      withServices(
        { ...EMPTY_CALCULATION, variant },
        { services: [wallbox()], plant: null }
      );
    expect(Object.keys(netOf(input("materialOnly")))).toEqual([
      `s:wallbox:a:${WALLBOX._id}`,
    ]);
    expect(Object.keys(netOf(input("labourOnly")))).toEqual([
      "s:wallbox:p:montage",
      "s:wallbox:p:leitung",
    ]);
  });

  it("changes nothing at a plant that is in the same offer", () => {
    const alone = run({ ...PV, kmPerDay: 50, kilometres: 50 });
    const both = run(
      withServices(
        { ...PV, kmPerDay: 50, kilometres: 50 },
        { services: [wallbox()], plant }
      )
    );
    const own = both.lines.filter(({ id }) => !id.startsWith("s:"));
    expect(own.map(({ service: _, ...line }) => line)).toEqual(alone.lines);
    expect(own.map(({ id, service }) => [id, service])).toEqual([
      ["mounting", "pv"],
      ["electrical", "pv"],
      ["driving", undefined],
    ]);
  });

  it("knows nothing of a plant where there is none", () => {
    const input = withServices(PV, { services: [pumpe()], plant: null });
    expect(input).toMatchObject({ kwp: null, handover: null });
    expect(input.electrical).toBe(false);
    expect(run(input).lines.every(({ id }) => id.startsWith("s:"))).toBe(true);
    // And without services the old input stays what it was.
    expect(withServices(PV, {})).toBe(PV);
    expect(readCalculationInput(PV).input).not.toHaveProperty("services");
  });

  it("does not say „je kWp“ when other work is in the price", () => {
    const asked = { ...PV, hours: 10, persons: 2 };
    const perKwp = (input: CalculationInput) =>
      run(input).priceCheck.check?.workPerKwp;
    expect(perKwp(asked)).toEqual(expect.any(Number));
    expect(
      perKwp(withServices(asked, { services: [wallbox()], plant }))
    ).toBeNull();
  });
});

describe("the input as somebody typed it", () => {
  it("is read, and wrong numbers are named by their place", () => {
    const { input, errors } = readCalculationInput({
      ...PV,
      plant,
      services: [
        {
          ...wallbox(),
          units: "3",
          positions: [
            { id: "leitung", quantity: "12,5" },
            { id: "leitung", quantity: "1" },
            { id: "montage", quantity: "viele" },
            { id: "$where", quantity: "1" },
          ],
          articles: [{ articleId: WALLBOX._id, quantity: "x" }],
        },
        wallbox(),
        { key: "../pv", name: "?" },
      ],
    });
    expect(input.services).toEqual([
      {
        ...wallbox(),
        units: 3,
        positions: [
          { id: "leitung", quantity: 12.5 },
          { id: "montage", quantity: null },
        ],
        articles: [{ articleId: WALLBOX._id, quantity: null }],
      },
    ]);
    expect(input.plant).toEqual(plant);
    expect(Object.keys(errors)).toEqual([
      "services.wallbox.positions.montage",
      `services.wallbox.articles.${WALLBOX._id}`,
    ]);
  });
});

describe("the offer", () => {
  const start = {
    validUntil: "2027-03-31",
    recipient: "Maria Muster\nMusterweg 1\n1000 Musterstadt",
    payment: "",
  };
  const offerFor = (input: CalculationInput) => {
    const content = contentFromCalculation(input, run(input), start);
    return { content, offer: exampleOffer("sent", { content }) };
  };
  const both = withServices(
    { ...PV, kmPerDay: 50, kilometres: 50 },
    { services: [wallbox(), pumpe()], plant }
  );

  it("has a heading and a sum for each service, and they add up", () => {
    const { content, offer } = offerFor(both);
    expect(content.title).toBe(
      "Photovoltaik (10 kWp), Wallbox (2 Stück), Wärmepumpe (10 kW)"
    );
    const customer = offerForCustomer(offer, { acceptOnline: false });
    expect(customer.parts?.map(({ name }) => name)).toEqual([
      "Photovoltaik",
      "Wallbox",
      "Wärmepumpe",
      "Für alle Leistungen",
    ]);
    expect(
      customer.parts?.reduce((sum, { netCents }) => sum + netCents, 0)
    ).toBe(customer.totals.netCents);
    const html = String(offerDocument(customer).body);
    const headings = Array.from(html.matchAll(/<h2>(.*?)<\/h2>/g)).map(
      ([, heading]) => heading
    );
    expect(headings.slice(0, 4)).toEqual(
      customer.parts?.map(({ name }) => name)
    );
    expect(html).toContain("Summe Wallbox");
    expect(html).not.toContain("Summe Bauleistung");
  });

  it("says at „auf Wunsch“ which service it is for", () => {
    const { content } = offerFor(both);
    const index = content.lines.findIndex(({ service }) => service);
    const { service } = content.lines[index];
    const name = content.services?.find(({ key }) => key === service)?.name;
    content.lines[index] = {
      ...content.lines[index],
      type: "Muster",
      optional: true,
    };
    const { lines } = offerForCustomer(exampleOffer("sent", { content }), {
      acceptOnline: false,
    });
    expect(lines[index].type).toBe(`Muster, ${name}`);
  });

  it("with one service looks as ever: by groups, without its name", () => {
    const { content, offer } = offerFor(
      withServices(EMPTY_CALCULATION, { services: [wallbox()], plant: null })
    );
    expect(content.title).toBe("Wallbox (2 Stück)");
    expect(content.texts.service).toBe("Wallbox (2 Stück)");
    expect(content.texts.excluded).toBe("");
    expect(content.texts.assumptions).toBe("Wallbox: Anzahl 2 Stück");
    const customer = offerForCustomer(offer, { acceptOnline: false });
    expect(customer).not.toHaveProperty("parts");
    expect(customer.lines[0]).not.toHaveProperty("service");
    expect(String(offerDocument(customer).body)).toContain("Summe Material");
  });

  it("is saved with its services, and a line of an unknown one is for all", () => {
    const { content } = offerFor(both);
    const saved = parseOfferContent(
      {
        ...content,
        lines: content.lines.map((line) =>
          line.id === "mounting" ? { ...line, service: "dach" } : line
        ),
      },
      TODAY
    );
    if (!("value" in saved)) throw new Error("not saved");
    expect(saved.value.services).toEqual(content.services);
    expect(
      saved.value.lines.find(({ id }) => id === "mounting")
    ).not.toHaveProperty("service");
    expect(
      serviceParts(saved.value.lines, saved.value.services).at(-1)?.netCents
    ).toBe(1000_00 + 55_00);
    const old = parseOfferContent(offerFor(PV).content, TODAY);
    expect("value" in old && old.value).not.toHaveProperty("services");
  });
});

describe("the draft of Claude", () => {
  const start = withServices(EMPTY_CALCULATION, {
    services: [wallbox({ units: null, articles: [] })],
    plant: null,
  });
  const positions = positionsForClaude(start.services!, PRICES);

  it("sees names and units of the positions, never a price", () => {
    expect(positions.list.split("\n")).toEqual([
      "P1: Wallbox (Wallbox, je Stück)",
      "P2: Position montage (Wallbox, je Stück)",
      "P3: Position leitung (Wallbox, Meter)",
      "P4: Position graben (Wallbox, Meter)",
    ]);
  });

  it("chooses positions and quantities; the program does the sums", () => {
    const draft = cleanAiDraft(
      {
        sizes: [
          { service: "wallbox", units: 3 },
          { service: "pool", units: 9 },
        ],
        positions: [
          { key: "p2", quantity: 7 },
          { key: "P3", quantity: 15 },
          { key: "P99", quantity: 1 },
          { key: "P4", quantity: 0 },
        ],
        articles: [{ key: "A1", quantity: 0, service: "wallbox" }],
        kwp: 12,
        electrical: true,
      },
      start,
      new Map([["A1", WALLBOX]]),
      positions
    );
    expect(draft.input.services).toEqual([
      {
        ...start.services![0],
        units: 3,
        positions: [
          // As many as there are wallboxes, whatever Claude said.
          { id: "montage", quantity: null },
          { id: "leitung", quantity: 15 },
          { id: "graben", quantity: null },
        ],
        articles: [{ articleId: WALLBOX._id, quantity: null }],
      },
    ]);
    expect(draft.input).toMatchObject({ kwp: null, electrical: false });
    const calculation = run(draft.input);
    expect(calculation.missing.map(({ what }) => what)).toEqual([
      "Menge für „Position graben“ (Wallbox)",
    ]);
    const content = contentFromAiDraft(
      { ...draft, unknown: [{ name: "Schild", quantity: 1, unit: "piece" }] },
      calculation,
      { validUntil: "2027-03-31", recipient: "", payment: "" }
    );
    expect(
      content.lines.every(
        ({ fromClaude, service }) => fromClaude && service === "wallbox"
      )
    ).toBe(true);
  });

  it("keeps the usual positions if Claude names none", () => {
    const { input } = cleanAiDraft({}, start, new Map(), positions);
    expect(input.services?.[0].positions).toEqual(start.services![0].positions);
  });
});
