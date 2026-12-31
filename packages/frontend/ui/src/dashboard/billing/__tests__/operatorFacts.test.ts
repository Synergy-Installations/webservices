import { describe, expect, it } from "vitest";
import type { SubscriptionRow } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import { factsOf, inUrgentOrder } from "../operatorFacts";

const row = (
  name: string,
  subscription: Partial<SubscriptionRow["subscription"]>
): SubscriptionRow => ({
  company: { id: name, name, kind: "business", state: "active" },
  subscription: {
    state: "active",
    payment: "invoice",
    mode: null,
    planId: "a",
    planName: "Mittel",
    interval: "month",
    persons: 0,
    baseCents: 10_000,
    personCents: 0,
    netCents: 10_000,
    discount: null,
    trialEndsAt: "2027-01-20T10:00:00Z",
    periodEnd: "2027-02-20T10:00:00Z",
    cancelAtPeriodEnd: false,
    endedAt: null,
    pastDueSince: null,
    lockAt: null,
    isLocked: false,
    openInvoice: null,
    planned: null,
    paidWith: "",
    startedAt: null,
    ...subscription,
  },
  hasOldPrice: false,
  mayPayByInvoice: true,
  extraTimeUntil: null,
  cancelReason: "",
  settledAt: null,
});

describe("companies on the operator's page", () => {
  it("say in a line what runs and what happens next", () => {
    expect(factsOf(row("A", {})).slice(0, 1)).toEqual(["Mittel"]);
    expect(factsOf(row("A", {}))).toContain("nächste Rechnung am 20.02.2027");
    expect(factsOf(row("A", { state: "none" }))).toEqual([]);
    const late = factsOf(
      row("A", {
        state: "pastDue",
        openInvoice: { url: null, grossCents: 12_000 },
        lockAt: "2027-03-01T10:00:00Z",
      })
    );
    expect(late).toContain("nur lesen ab 01.03.2027");
    expect(late.some((fact) => fact.startsWith("offen:"))).toBe(true);
    expect(factsOf(row("A", { cancelAtPeriodEnd: true }))).toContain(
      "endet am 20.02.2027"
    );
  });

  it("come with open money first", () => {
    const rows = [
      row("Ohne", { state: "none" }),
      row("Zufrieden", {}),
      row("Geht", { cancelAtPeriodEnd: true }),
      row("Offen", { state: "pastDue" }),
    ];
    expect(inUrgentOrder(rows).map(({ company }) => company.name)).toEqual([
      "Offen",
      "Geht",
      "Zufrieden",
      "Ohne",
    ]);
  });
});
