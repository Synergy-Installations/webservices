import { describe, expect, it } from "vitest";
import { exampleLine, exampleOffer } from "../../offers/__tests__/exampleOffer";
import type { DecidedRow } from "../comparison";
import { cancellationOf, deductionOf } from "../invoice";
import {
  advanceDraft,
  correctedDraft,
  finalDraft,
  partialDraft,
} from "../invoiceDraft";
import { exampleInvoice } from "./exampleInvoice";

const offer = exampleOffer("sent");
offer.content.lines = [
  exampleLine({ id: "a", quantity: 1, unit: "flat", unitCents: 1_000_00 }),
  exampleLine({ id: "b", optional: true, unitCents: 500_00 }),
];
const start = {
  offer,
  recipient: "Jemand anderer",
  days: ["2027-02-01", "2027-02-04"],
  paymentDays: 14,
};
const row = (change: Partial<DecidedRow>) =>
  ({
    key: "offer:a",
    name: "Montage",
    detail: "",
    unit: "flat",
    unitCents: 1_000_00,
    price: null,
    billed: 1,
    ...change,
  }) as DecidedRow;

describe("drafts", () => {
  it("takes what was decided, without what is not charged", () => {
    const content = finalDraft(
      start,
      [row({}), row({ key: "extra:x", billed: 0 })],
      []
    );
    expect(content).toMatchObject({
      kind: "full",
      recipient: offer.content.recipient,
      offerNumber: "2027-004",
      serviceFrom: "2027-02-01",
      serviceTo: "2027-02-04",
    });
    expect(content.lines.map(({ id }) => id)).toEqual(["offer:a"]);
  });

  it("never carries purchase prices or margins", () => {
    const text = JSON.stringify([
      finalDraft(start, [row({})], []),
      advanceDraft(start, 30),
      partialDraft(start),
    ]);
    expect(text).not.toMatch(/purchase|markup|GEHEIME-NOTIZ/);
  });

  it("asks for a share of the offer without what is „auf Wunsch“", () => {
    const [line] = advanceDraft(start, 30).lines;
    expect(line.unitCents).toBe(300_00);
    expect(partialDraft(start).lines).toHaveLength(1);
  });

  it("starts again after a Storno with what is valid now", () => {
    const advance = exampleInvoice("1", "RE-2027-0001", { kind: "advance" });
    const old = exampleInvoice("2", "RE-2027-0002", {
      kind: "final",
      deductions: [
        deductionOf(exampleInvoice("9", "RE-2027-0000", { kind: "advance" })),
        { ...deductionOf(advance), id: "typed", invoiceId: null },
      ],
    });
    const content = correctedDraft(old, [deductionOf(advance)]);
    expect(content.deductions.map(({ id }) => id)).toEqual([
      deductionOf(advance).id,
      "typed",
    ]);
    expect(content.intro).toBe("Ersetzt die Schlussrechnung RE-2027-0002.");
    expect(cancellationOf(old).kind).toBe("cancellation");
  });
});
