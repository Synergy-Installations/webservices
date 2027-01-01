import { describe, expect, it } from "vitest";
import type { ListedMaterial } from "../../material/materialListStore";
import type { OfferLine } from "../../offers/lines";
import type { ExtraService } from "../../orders/extraServices";
import {
  basisOf,
  comparisonTotals,
  compareWithOffer,
  ComparisonDecision,
  PerformedWork,
  parseDecisions,
  withDecisions,
} from "../comparison";

const PRICE = { source: "Musterliste", assumed: false, asOf: "2027-01-01" };

const line = (change: Partial<OfferLine>): OfferLine => ({
  id: "modules",
  group: "material",
  description: "Module",
  type: "Musterwerk 400 W",
  quantity: 10,
  unit: "piece",
  optional: false,
  unitCents: 100_00,
  articleId: null,
  purchaseCents: 80_00,
  markupPercent: 25,
  price: PRICE,
  fromClaude: false,
  ...change,
});

const used = (change: Partial<ListedMaterial>): ListedMaterial => ({
  _id: "m1",
  articleId: null,
  name: "Musterwerk 400 W",
  quantity: 10,
  unit: "piece",
  source: "Angebot 2027-001",
  assumed: false,
  asOf: "2027-01-01",
  state: "installed",
  installed: null,
  dealer: "",
  note: "",
  ...change,
});

const extra = (change: Partial<ExtraService> = {}): ExtraService => ({
  _id: "e1",
  day: "2027-02-03",
  what: "Kabelkanal versetzt",
  persons: 1,
  hours: 2,
  material: "",
  km: 0,
  performedBy: "",
  photos: [],
  createdBy: "b".repeat(24),
  state: "checked",
  reason: "",
  price: { cents: 150_00, ...PRICE },
  sharedAt: null,
  confirmed: null,
  ...change,
});

const work = (change: Partial<PerformedWork> = {}): PerformedWork => ({
  material: [],
  services: [],
  hours: null,
  km: null,
  ...change,
});

const stateOf = (offered: OfferLine[], done: PerformedWork) =>
  compareWithOffer(offered, done).map(({ key, state, offered: o, actual }) => [
    key,
    state,
    o,
    actual,
  ]);

describe("compareWithOffer", () => {
  it.each([
    [null, "same", 10],
    [12, "more", 12],
    [8, "less", 8],
    [0, "omitted", 0],
  ] as const)("installed %s is „%s“", (installed, state, actual) => {
    expect(
      stateOf([line({})], work({ material: [used({ installed })] }))
    ).toEqual([["offer:modules", state, 10, actual]]);
  });

  it("does not guess what nobody wrote down", () => {
    expect(stateOf([line({})], work())).toEqual([
      ["offer:modules", "unknown", 10, null],
    ]);
    expect(
      stateOf([line({})], work({ material: [used({ state: "ordered" })] }))
    ).toEqual([["offer:modules", "unknown", 10, null]]);
  });

  it("adds up the same material from two lines of the list", () => {
    expect(
      stateOf(
        [line({})],
        work({
          material: [
            used({}),
            used({ _id: "m2", quantity: 2, source: "von Hand" }),
          ],
        })
      )
    ).toEqual([["offer:modules", "more", 10, 12]]);
  });

  it("finds the article under another name, and each line once", () => {
    const articleId = "c".repeat(24);
    const rows = compareWithOffer(
      [
        line({ id: "one", articleId, quantity: 4 }),
        line({ id: "two", articleId, quantity: 6 }),
      ],
      work({
        material: [
          used({ _id: "six", articleId, name: "Anders", quantity: 6 }),
          used({ _id: "four", articleId, name: "Anders", quantity: 4 }),
        ],
      })
    );
    expect(rows.map(({ state }) => state)).toEqual(["same", "same"]);
  });

  it("keeps the same material of two services apart", () => {
    const parts = { type: "", description: "Kleinmaterial", quantity: 1 };
    const rows = compareWithOffer(
      [
        line({ ...parts, id: "a", service: "waermepumpe" }),
        line({ ...parts, id: "b", service: "wallbox" }),
      ],
      work({
        material: [
          used({
            _id: "1",
            name: "Kleinmaterial",
            quantity: 3,
            service: "wallbox",
          }),
          used({
            _id: "2",
            name: "Kleinmaterial",
            quantity: 1,
            service: "waermepumpe",
          }),
          used({
            _id: "3",
            name: "Kleinmaterial",
            quantity: 2,
            service: "wallbox",
          }),
        ],
      })
    );
    expect(rows.map(({ key, actual }) => [key, actual])).toEqual([
      ["offer:a", 1],
      ["offer:b", 5],
    ]);
  });

  it("shows new material and a chosen „auf Wunsch“", () => {
    const rows = compareWithOffer(
      [line({ id: "box", type: "Wallbox", optional: true, unitCents: 900_00 })],
      work({
        material: [
          used({ _id: "m1", name: "Wallbox", quantity: 1 }),
          used({ _id: "m2", name: "Erdungsband", quantity: 5, unit: "metre" }),
          used({ _id: "m3", name: "Nicht verbaut", state: "ordered" }),
        ],
      })
    );
    expect(
      rows.map(({ key, state, unitCents }) => [key, state, unitCents])
    ).toEqual([
      ["offer:box", "new", 900_00],
      ["material:m2", "new", null],
    ]);
  });

  it("compares hours and km only if one line has them", () => {
    const hours = line({ id: "h", group: "labour", unit: "hour", quantity: 8 });
    const done = work({ hours: 9.5, km: 40 });
    expect(stateOf([hours], done)).toEqual([["offer:h", "more", 8, 9.5]]);
    expect(
      stateOf([hours, { ...hours, id: "h2" }], done).map(([, state]) => state)
    ).toEqual(["same", "same"]);
    expect(stateOf([hours], work())).toEqual([["offer:h", "same", 8, 8]]);
  });

  it("takes Zusatzleistungen as new, unchecked ones not yet", () => {
    const [checked, open] = compareWithOffer(
      [],
      work({ services: [extra(), extra({ _id: "e2", state: "open" })] })
    );
    expect(checked).toMatchObject({
      key: "extra:e1",
      state: "new",
      unitCents: 150_00,
      blocked: null,
    });
    expect(open.blocked).not.toBeNull();
  });
});

describe("decisions", () => {
  const rows = compareWithOffer(
    [line({}), line({ id: "gone", type: "Speicher", quantity: 1 })],
    work({
      material: [
        used({ installed: 12 }),
        used({ _id: "m2", name: "Speicher", quantity: 1, installed: 0 }),
      ],
      services: [extra()],
    })
  );
  const decide = (
    key: string,
    choice: "actual" | "offered"
  ): ComparisonDecision => ({
    key,
    choice,
    reason: "Mit dem Kunden besprochen",
    basis: basisOf(rows.find((row) => row.key === key)!),
    by: "a",
    at: new Date(),
  });

  it("counts by hand", () => {
    // Offer: 10 × 100 + 1 × 100 = 1.100 €.
    expect(comparisonTotals(withDecisions(rows, []))).toEqual({
      offeredCents: 1_100_00,
      billedCents: 1_100_00,
      withoutPrice: 0,
      undecided: 3,
    });
    // 12 × 100, no Speicher, extra work 150 € = 1.350 €.
    expect(
      comparisonTotals(
        withDecisions(rows, [
          decide("offer:modules", "actual"),
          decide("offer:gone", "actual"),
          decide("extra:e1", "actual"),
        ])
      )
    ).toMatchObject({ billedCents: 1_350_00, undecided: 0 });
    // As offered, the extra work for free.
    expect(
      comparisonTotals(
        withDecisions(rows, [
          decide("offer:modules", "offered"),
          decide("offer:gone", "offered"),
          decide("extra:e1", "offered"),
        ])
      )
    ).toMatchObject({ billedCents: 1_100_00, undecided: 0 });
  });

  it("asks again when the numbers have changed", () => {
    const old = { ...decide("offer:modules", "actual"), basis: "10|11|10000" };
    const [row] = withDecisions(rows, [old]);
    expect(row).toMatchObject({ billed: null, isOutdated: true });
  });

  it("wants a reason and the numbers of now", () => {
    const good = {
      key: "offer:modules",
      basis: basisOf(rows[0]),
      choice: "actual",
      reason: "Dach war größer",
    };
    expect(parseDecisions({ decisions: [good] }, rows)).toEqual({
      value: [good],
    });
    for (const change of [
      { reason: " " },
      { basis: "1|2|3" },
      { choice: "yes" },
      { key: "offer:unknown" },
    ]) {
      expect(
        parseDecisions({ decisions: [{ ...good, ...change }] }, rows)
      ).toHaveProperty("error");
    }
    expect(parseDecisions({ decisions: [] }, rows)).toHaveProperty("error");
  });

  it("does not charge extra work nobody has checked", () => {
    const [open] = compareWithOffer(
      [],
      work({ services: [extra({ state: "open" })] })
    );
    const send = (choice: string) =>
      parseDecisions(
        {
          decisions: [
            { key: open.key, basis: basisOf(open), choice, reason: "Test" },
          ],
        },
        [open]
      );
    expect(send("actual")).toHaveProperty("error");
    expect(send("offered")).toHaveProperty("value");
  });
});
