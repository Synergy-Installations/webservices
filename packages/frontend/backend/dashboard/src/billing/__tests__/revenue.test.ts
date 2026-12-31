import { describe, expect, it } from "vitest";
import {
  paymentsCsv,
  revenueOf,
  type RevenuePayment,
  type RevenueSubscription,
} from "../revenue";

const day = (text: string) => new Date(`${text}T10:00:00Z`);
const NOW = day("2027-03-31");

// Invented companies and round numbers.
const SUBSCRIPTION: RevenueSubscription = {
  companyId: "a",
  companyName: "Holz GmbH",
  planName: "Klein",
  state: "active",
  interval: "month",
  persons: 0,
  baseCents: 10_000,
  personCents: 0,
  discount: null,
  cancelAtPeriodEnd: false,
  periodEnd: day("2027-04-10"),
  cancelReason: "",
  startedAt: day("2027-01-10"),
  endedAt: null,
};
const PAYMENT: RevenuePayment = {
  companyId: "a",
  companyName: "Holz GmbH",
  number: "SYN-1",
  text: "Paket Klein",
  state: "paid",
  netCents: 10_000,
  taxCents: 2_000,
  grossCents: 12_000,
  taxNote: "",
  issuedAt: day("2027-01-10"),
  dueAt: null,
  paidAt: day("2027-01-10"),
  isOnline: true,
};

describe("revenue", () => {
  it("counts a year as twelve months, and vouchers only as long as they last", () => {
    const { monthlyCents, running, trials, plans } = revenueOf(
      [
        SUBSCRIPTION,
        { ...SUBSCRIPTION, interval: "year", baseCents: 120_000 },
        {
          ...SUBSCRIPTION,
          planName: "Groß",
          discount: { percent: 50, cents: null, endsAt: day("2027-05-01") },
        },
        {
          ...SUBSCRIPTION,
          discount: { percent: 50, cents: null, endsAt: day("2027-03-01") },
        },
        { ...SUBSCRIPTION, state: "trial" },
        { ...SUBSCRIPTION, state: "ended" },
      ],
      [],
      NOW
    );
    expect({ monthlyCents, running, trials }).toEqual({
      monthlyCents: 35_000,
      running: 4,
      trials: 1,
    });
    expect(plans[0]).toEqual({
      planName: "Klein",
      companies: 3,
      monthlyCents: 30_000,
    });
  });

  it("shows twelve months, also on the 31st", () => {
    const { months } = revenueOf(
      [
        SUBSCRIPTION,
        { ...SUBSCRIPTION, state: "ended", endedAt: day("2027-02-10") },
      ],
      [
        PAYMENT,
        { ...PAYMENT, netCents: 5_000 },
        { ...PAYMENT, state: "open", paidAt: null },
      ],
      NOW
    );
    expect(months).toHaveLength(12);
    expect(months[0].month).toBe("2026-04");
    expect(months.slice(-3)).toEqual([
      {
        month: "2027-01",
        netCents: 15_000,
        companies: 1,
        started: 2,
        ended: 0,
      },
      { month: "2027-02", netCents: 0, companies: 0, started: 0, ended: 1 },
      { month: "2027-03", netCents: 0, companies: 0, started: 0, ended: 0 },
    ]);
  });

  it("lists who leaves and what is open", () => {
    const { leaving, open, openCents } = revenueOf(
      [{ ...SUBSCRIPTION, cancelAtPeriodEnd: true, cancelReason: "Pause" }],
      [
        PAYMENT,
        { ...PAYMENT, state: "open", paidAt: null, dueAt: day("2027-03-01") },
      ],
      NOW
    );
    expect(leaving).toMatchObject([
      { companyName: "Holz GmbH", reason: "Pause" },
    ]);
    expect(open).toMatchObject([{ grossCents: 12_000, isLate: true }]);
    expect(openCents).toBe(12_000);
  });
});

describe("paymentsCsv", () => {
  it("opens in Excel, and nothing in it counts as a formula", () => {
    const csv = paymentsCsv([
      { ...PAYMENT, companyName: "=Holz; Söhne", issuedAt: day("2027-02-10") },
      { ...PAYMENT, isOnline: false },
    ]);
    const [head, first, second] = csv.split("\r\n");
    expect(head.startsWith("\ufeffRechnungsdatum;Firma")).toBe(true);
    expect(first).toBe(
      "10.01.2027;Holz GmbH;SYN-1;Paket Klein;100,00;20,00;120,00;;Bezahlt;;10.01.2027;Überweisung"
    );
    expect(second).toContain('"\'=Holz; Söhne"');
  });
});
