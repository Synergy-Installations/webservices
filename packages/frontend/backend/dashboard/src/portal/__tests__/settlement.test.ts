import { describe, expect, it } from "vitest";
import {
  INCOMING_STATES,
  incomingActions,
  type IncomingState,
  settlementDraft,
  type SettlementFacts,
} from "../settlement";

const FACTS: SettlementFacts = {
  scope: "Montage am Dach",
  from: "2026-11-01",
  to: "2026-11-30",
  amountCents: null,
  agreedOn: "2026-10-20",
  hours: [],
  extras: [],
  recipient: "Holz Muster GmbH\nMusterweg 1\n9999 Musterort",
  customerUid: "ATU12345678",
  paymentDays: 14,
};
const partial = {
  invoiceId: "i1",
  number: "RE-2026-0001",
  issuedOn: "2026-11-10",
} as never;

describe("a draft for the other company", () => {
  it("adds up the hours and leaves the price open", () => {
    const { lines, serviceFrom, serviceTo, kind } = settlementDraft(
      "full",
      {
        ...FACTS,
        hours: [
          { day: "2026-11-03", hours: 7.5 },
          { day: "2026-11-02", hours: 8 },
        ],
      },
      [],
      "2026-12-01"
    );
    expect(lines).toMatchObject([
      {
        quantity: 15.5,
        unit: "hour",
        unitCents: null,
        detail: "2 Tage laut Aufzeichnung",
      },
    ]);
    expect({ serviceFrom, serviceTo, kind }).toEqual({
      serviceFrom: "2026-11-02",
      serviceTo: "2026-11-03",
      kind: "full",
    });
  });

  it("never ends in the future", () => {
    const draft = (today: string) =>
      settlementDraft("full", FACTS, [], today).serviceTo;
    expect(draft("2026-11-15")).toBe("2026-11-15");
    expect(draft("2026-12-15")).toBe("2026-11-30");
    expect(draft("2026-10-25")).toBe("2026-11-01");
  });

  it("takes earlier ones off the last one only", () => {
    const of = (kind: "full" | "partial") =>
      settlementDraft(kind, FACTS, [partial], "2026-12-01");
    expect(of("full")).toMatchObject({ kind: "final", deductions: [partial] });
    expect(of("partial")).toMatchObject({ kind: "partial", deductions: [] });
  });
});

it("lets each side do its own steps only", () => {
  const states = Object.keys(INCOMING_STATES) as IncomingState[];
  expect(
    Object.fromEntries(
      states.map((state) => [
        state,
        [incomingActions("owner", state), incomingActions("guest", state)],
      ])
    )
  ).toEqual({
    received: [["ask", "approve"], ["cancel"]],
    asked: [["approve"], ["answer", "cancel"]],
    approved: [["ask", "pay"], ["cancel"]],
    paid: [[], ["cancel"]],
    cancelled: [[], []],
  });
});
