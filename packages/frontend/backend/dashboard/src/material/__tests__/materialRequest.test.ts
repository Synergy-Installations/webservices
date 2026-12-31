import { describe, expect, it } from "vitest";
import MaterialRequestModel from "../../db/models/materialRequest";
import { newDraft } from "../../platform/release";
import {
  buildRequestMail,
  compareAnswers,
  MaterialRequest,
  namesIn,
  parseNewRequests,
  parseRequestAnswer,
  parseRequestDraft,
  RequestLine,
  requestAsText,
  requestStatus,
  standardText,
} from "../materialRequest";

const TODAY = "2027-03-10";
const line = (id: string, change: Partial<RequestLine> = {}): RequestLine => ({
  id,
  articleId: null,
  name: `Material ${id}`,
  quantity: 2,
  unit: "piece",
  group: "material",
  ...change,
});
const lines = [line("a", { name: "Mustermodul", quantity: 25 }), line("b")];
const release = newDraft({ kind: "person", userId: "u" });

const request = (
  id: string,
  change: Partial<MaterialRequest> = {}
): MaterialRequest => ({
  _id: id,
  submitId: "2".repeat(24),
  partnerId: "3".repeat(24),
  partnerName: `Händler ${id}`,
  channel: "email",
  email: "handel@example.com",
  link: "",
  phone: "",
  lines,
  text: standardText(2),
  release,
  answer: null,
  revision: 0,
  createdAt: "2027-03-01",
  ...change,
});

describe("what a dealer gets", () => {
  it("has the table, and the place only if it is entered", () => {
    const { text, subject } = buildRequestMail(request("1"), "Muster GmbH");
    expect(subject).toBe("Preisanfrage: 2 Positionen");
    expect(text).toContain("1. Mustermodul: 25 Stück");
    expect(text).not.toContain("Lieferort");
    const withPlace = request("1", {
      text: { ...standardText(2), place: "1000 Musterstadt" },
    });
    expect(buildRequestMail(withPlace, "Muster GmbH").text).toContain(
      "Lieferort: 1000 Musterstadt"
    );
    expect(requestAsText(withPlace)).toContain("2. Material b: 2 Stück");
  });

  it("is checked for the name of the customer", () => {
    const customer = { name: "Maria Muster", address: "Beispielweg 1, 1000 X" };
    expect(namesIn(request("1", { lines: [line("b")] }), customer)).toEqual([]);
    expect(
      namesIn(
        request("1", {
          lines: [line("b")],
          text: { ...standardText(1), subject: "Projekt Maria" },
        }),
        customer
      )
    ).toEqual(["Maria"]);
  });
});

describe("checks", () => {
  it("need lines and dealers", () => {
    const id = "a".repeat(24);
    expect(parseNewRequests({ lines, partnerIds: [id, id, "x"] })).toEqual({
      value: { lines, partnerIds: [id] },
    });
    expect(parseNewRequests({ lines: [], partnerIds: [] })).toEqual({
      errors: {
        lines: expect.any(String),
        partnerIds: expect.any(String),
      },
    });
    expect(parseRequestDraft({ lines, text: { subject: " " } })).toHaveProperty(
      "errors.subject"
    );
    expect(
      parseRequestDraft({
        lines: [line("a"), line("a")],
        text: standardText(2),
      })
    ).toHaveProperty("errors");
  });

  it("read the prices of an answer, some may be missing", () => {
    expect(
      parseRequestAnswer(
        { asOf: TODAY, note: "gilt 14 Tage", prices: { a: "99,50", b: "" } },
        lines,
        TODAY
      )
    ).toEqual({
      value: { asOf: TODAY, note: "gilt 14 Tage", prices: { a: 99_50 } },
    });
    for (const wrong of [
      { asOf: TODAY, prices: {} },
      { asOf: "2027-03-11", prices: { a: "1" } },
      { asOf: TODAY, prices: { a: "teuer" } },
    ]) {
      expect(parseRequestAnswer(wrong, lines, TODAY)).toHaveProperty("errors");
    }
  });
});

describe("the answers", () => {
  const answer = (prices: Record<string, number>) => ({
    asOf: TODAY,
    note: "",
    prices,
  });
  it("stand side by side, the cheapest first", () => {
    const compared = compareAnswers([
      request("1", { answer: answer({ a: 100_00, b: 5_00 }) }),
      request("2", { answer: answer({ a: 90_00 }) }),
      request("3"),
    ]);
    expect(
      compared.map(({ line: { id }, offers, bestRequestId }) => [
        id,
        offers.map(({ cents }) => cents),
        bestRequestId,
      ])
    ).toEqual([
      ["a", [90_00, 100_00], "2"],
      ["b", [5_00], null],
    ]);
  });

  it("change the state", () => {
    expect(requestStatus(request("1"))).toBe("draft");
    expect(requestStatus(request("1", { answer: answer({ a: 1 }) }))).toBe(
      "answered"
    );
  });
});

describe("the model", () => {
  it("stores a request as it is", () => {
    const { _id, ...rest } = request("4".repeat(24));
    const doc = new MaterialRequestModel({ _id, ...rest });
    expect(doc.validateSync()).toBeUndefined();
    expect(JSON.parse(JSON.stringify(doc.toObject().lines))).toEqual(lines);
  });
});
