import { describe, expect, it } from "vitest";
import type { SubscriptionView } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import {
  appSentence,
  dayText,
  stateName,
  statusSentence,
  stateTone,
} from "../texts";

const VIEW: SubscriptionView = {
  state: "active",
  payment: "stripe",
  mode: "test",
  planId: "a",
  planName: "Klein",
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
};
const sentence = (more: Partial<SubscriptionView>) =>
  statusSentence({ ...VIEW, ...more });

describe("sentences about a subscription", () => {
  it("count days as they are in Austria", () => {
    expect(dayText("2027-01-20T23:30:00Z")).toBe("21.01.2027");
    expect(dayText(null)).toBe("");
  });

  it("say what happens next", () => {
    expect(sentence({})).toBe("Nächste Rechnung am 20.02.2027.");
    expect(sentence({ cancelAtPeriodEnd: true })).toMatch(
      /^Läuft noch bis 20\.02\.2027/
    );
    expect(sentence({ state: "trial" })).toMatch(/^Probezeit bis 20\.01\.2027/);
    const lockAt = "2027-03-01T10:00:00Z";
    expect(sentence({ state: "pastDue", lockAt })).toMatch(/Ab 01\.03\.2027/);
    expect(sentence({ state: "pastDue", lockAt, isLocked: true })).toMatch(
      /Sobald bezahlt ist/
    );
    expect(sentence({ state: "none" })).toMatch(/noch kein Paket.*ohne\.$/);
    expect(statusSentence({ ...VIEW, state: "none", lockAt }, "Klein")).toMatch(
      /^Sie haben noch kein Paket\. Bis 01\.03\.2027 .*„Klein“/
    );
    expect(sentence({ state: "none", lockAt, isLocked: true })).toMatch(
      /fehlt ein Paket.*nur gelesen.*Aufträge/
    );
  });

  it("never speak of money in the apps", () => {
    for (const isLocked of [true, false]) {
      expect(appSentence({ isLocked })).not.toMatch(
        /paket|abo|zahl|preis|kauf|wähl/i
      );
    }
  });

  it("have a name and a colour", () => {
    expect(stateName({ ...VIEW, cancelAtPeriodEnd: true })).toBe("Gekündigt");
    expect(stateName(VIEW)).toBe("Aktiv");
    expect(stateTone(VIEW)).toBe("success");
    expect(stateTone({ ...VIEW, state: "pastDue" })).toBe("warning");
  });
});
