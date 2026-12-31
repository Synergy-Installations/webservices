import { describe, expect, it } from "vitest";
import OfferModel from "../../db/models/offer";
import {
  canAnswerOnline,
  dayAfter,
  formatOfferNumber,
  offerAttention,
  offerName,
  offerStatus,
  offerYear,
  parseAnswer,
  parseOfferContent,
  releaseProblems,
} from "../offer";
import { exampleContent, exampleLine, exampleOffer } from "./exampleOffer";

const TODAY = "2027-03-10";
const parse = (change: object) =>
  parseOfferContent({ ...exampleContent(), ...change }, TODAY);

describe("parseOfferContent", () => {
  it("takes what the editor sends, numbers typed or not", () => {
    const parsed = parse({
      lines: [
        {
          ...exampleLine(),
          quantity: "9,8",
          purchaseCents: "100,00",
          markupPercent: "12,5",
          // Never believed: the price is calculated here.
          unitCents: 1,
        },
      ],
    });
    expect(parsed).toMatchObject({
      value: {
        lines: [{ quantity: 9.8, purchaseCents: 100_00, unitCents: 112_50 }],
      },
    });
  });

  it("keeps a price typed by hand and says where it is from", () => {
    const line = {
      ...exampleLine(),
      markupPercent: null,
      unitCents: "-50,00",
      price: null,
    };
    expect(parse({ lines: [line] })).toMatchObject({
      value: {
        lines: [
          {
            unitCents: -50_00,
            markupPercent: null,
            price: {
              source: "Von Hand eingetragen",
              assumed: false,
              asOf: TODAY,
            },
          },
        ],
      },
    });
  });

  it("lets a line without a price be saved", () => {
    const line = {
      ...exampleLine(),
      purchaseCents: "",
      markupPercent: "",
      unitCents: "",
    };
    expect(parse({ lines: [line] })).toMatchObject({
      value: { lines: [{ unitCents: null, price: null }] },
    });
  });

  it("names each wrong field", () => {
    const parsed = parse({
      title: " ",
      kind: "estimate",
      tolerancePercent: "viel",
      validUntil: "2027-02-30",
      tax: { rate: 0 },
      lines: [
        exampleLine(),
        { ...exampleLine(), id: "x", description: "", quantity: "0" },
        exampleLine(),
      ],
    });
    expect("errors" in parsed && Object.keys(parsed.errors).sort()).toEqual([
      "lines.1.description",
      "lines.1.quantity",
      "lines.2",
      "tax",
      "title",
      "tolerancePercent",
      "validUntil",
    ]);
  });

  it("refuses sums money.ts does not reckon with", () => {
    const line = {
      ...exampleLine(),
      quantity: 1_000_000,
      purchaseCents: null,
      unitCents: 9_000_000_00,
    };
    expect(parse({ lines: [line] })).toEqual({
      errors: { lines: "Ein Betrag ist zu groß." },
    });
  });
});

describe("the state of an offer", () => {
  const status = (...args: Parameters<typeof exampleOffer>) =>
    offerStatus(exampleOffer(...args), TODAY);
  const answer = {
    accepted: true,
    name: "Maria Muster",
    reason: "",
    at: "2027-03-05T10:00:00Z",
    online: true,
    version: 1,
    byUserId: "u",
  };

  it("says what counts", () => {
    expect(status("draft")).toBe("draft");
    expect(status("released")).toBe("released");
    expect(status("sent")).toBe("sent");
    expect(status("withdrawn")).toBe("withdrawn");
    expect(status("sent", { onHoldSince: "2027-03-02" })).toBe("onHold");
    expect(status("sent", { answer })).toBe("accepted");
    expect(status("sent", { answer: { ...answer, accepted: false } })).toBe(
      "declined"
    );
  });

  it("is valid until the end of the last day", () => {
    const on = (today: string) => offerStatus(exampleOffer(), today);
    expect(on("2027-03-31")).toBe("sent");
    expect(on("2027-04-01")).toBe("expired");
  });

  it("can be accepted online only while it counts", () => {
    const can = (...args: Parameters<typeof exampleOffer>) =>
      canAnswerOnline(exampleOffer(...args), TODAY);
    expect(can("sent")).toBe(true);
    expect(can("released")).toBe(true);
    expect(can("draft")).toBe(false);
    expect(can("withdrawn")).toBe(false);
    expect(can("sent", { answer })).toBe(false);
    expect(can("sent", { onHoldSince: "2027-03-02" })).toBe(false);
    expect(canAnswerOnline(exampleOffer(), "2027-04-01")).toBe(false);
    // A Richtwert is not binding, so there is nothing to accept.
    expect(
      can("sent", {
        content: exampleContent({ kind: "estimate", tolerancePercent: 15 }),
      })
    ).toBe(false);
  });
});

describe("releaseProblems", () => {
  const problems = (change: Parameters<typeof exampleContent>[0]) =>
    releaseProblems(exampleContent(change), TODAY);

  it("lets a finished offer pass", () => {
    expect(problems({})).toEqual([]);
  });

  it.each([
    [{ lines: [] }],
    [{ lines: [exampleLine({ optional: true })] }],
    [{ lines: [exampleLine({ unitCents: null })] }],
    [{ lines: [exampleLine({ fromClaude: true })] }],
    [{ textsFromClaude: true }],
    [{ recipient: "" }],
    [{ validUntil: "2027-03-09" }],
  ])("stops at %j", (change) => {
    expect(problems(change)).toHaveLength(1);
  });
});

describe("parseAnswer", () => {
  const body = { accepted: true, name: "Maria Muster", version: 1 };
  it("needs the name and, online, that it is binding", () => {
    expect(parseAnswer(body, { online: true })).toHaveProperty(
      "errors.binding"
    );
    expect(
      parseAnswer({ ...body, binding: true }, { online: true })
    ).toMatchObject({ value: { accepted: true, version: 1, reason: "" } });
    expect(parseAnswer(body, { online: false })).toHaveProperty("value");
    expect(
      parseAnswer({ ...body, accepted: false }, { online: true })
    ).toHaveProperty("value");
    expect(
      parseAnswer({ ...body, name: " " }, { online: false })
    ).toHaveProperty("errors.name");
    expect(
      parseAnswer({ ...body, version: "1" }, { online: false })
    ).toHaveProperty("errors.version");
  });
});

describe("numbers", () => {
  it("start again each year, by the Austrian clock", () => {
    expect(formatOfferNumber("2027", 4)).toBe("2027-004");
    expect(formatOfferNumber("2027", 1234)).toBe("2027-1234");
    expect(offerYear(new Date("2026-12-31T23:30:00Z"))).toBe("2027");
    expect(offerYear(new Date("2026-12-31T22:30:00Z"))).toBe("2026");
  });

  it("have a name with the version", () => {
    const offer = exampleOffer();
    expect(offerName(offer)).toBe("Angebot 2027-004");
    expect(
      offerName({ ...offer, release: { ...offer.release, version: 2 } })
    ).toBe("Angebot 2027-004, Fassung 2");
    expect(offerName(exampleOffer("draft"))).toBe("Angebot (Entwurf)");
  });

  it("counts days over the end of a month", () => {
    expect(dayAfter("2027-02-20", 30)).toBe("2027-03-22");
    expect(dayAfter("2027-03-10", -10)).toBe("2027-02-28");
  });
});

describe("offerAttention", () => {
  const found = (today: string, ...args: Parameters<typeof exampleOffer>) =>
    offerAttention(exampleOffer(...args), { today, maxAgeDays: 60 });
  it("points out what would be forgotten", () => {
    expect(found(TODAY, "sent")).toEqual([]);
    expect(found(TODAY, "released")).toEqual(["notSent"]);
    expect(found("2027-03-25", "sent")).toEqual(["expiresSoon"]);
    expect(found("2027-04-02", "sent")).toEqual(["expired"]);
    // The price is from 15.01.
    expect(found("2027-03-16", "draft")).toEqual([]);
    expect(found("2027-03-17", "draft")).toEqual(["oldPrice"]);
  });
});

describe("the model", () => {
  const offerDocument = (line: object) => {
    const { _id, submitId, seriesId, ...rest } = exampleOffer("draft");
    return new OfferModel({
      ...rest,
      submitId,
      seriesId,
      content: exampleContent({ lines: [exampleLine(line)] }),
    });
  };
  it("stores an offer as it is", () => {
    const doc = offerDocument({});
    expect(doc.validateSync()).toBeUndefined();
    expect(JSON.parse(JSON.stringify(doc.toObject())).content).toEqual(
      exampleContent()
    );
  });
  it("stores no price without its source", () => {
    expect(offerDocument({ price: null }).validateSync()).toBeDefined();
    expect(
      offerDocument({
        price: null,
        unitCents: null,
        purchaseCents: null,
      }).validateSync()
    ).toBeUndefined();
  });
});
