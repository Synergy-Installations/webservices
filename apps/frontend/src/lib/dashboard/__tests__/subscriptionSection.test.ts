import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SubscriptionPage } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import type { Plan } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import SubscriptionSection from "@com.synergy/frontend-ui/billing/SubscriptionSection";

const query = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/api/billing",
  async (importOriginal) => {
    const hooks = await importOriginal<Record<string, unknown>>();
    return {
      ...Object.fromEntries(
        Object.keys(hooks).map((name) => [
          name,
          () => [vi.fn(), { isLoading: false }],
        ])
      ),
      useGetSubscriptionQuery: () => ({
        data: { data: query.data },
        refetch: vi.fn(),
      }),
    };
  }
);

const PLAN: Plan = {
  id: "a",
  retired: false,
  name: "Mittel",
  description: "",
  points: ["Alles Wichtige"],
  monthCents: 10_000,
  yearCents: 100_000,
  personMonthCents: 1_000,
  personYearCents: null,
  trialDays: 14,
  limits: {
    users: 5,
    projects: null,
    storage: 10,
    questionnaires: null,
    assistant: null,
    ownDomain: false,
    singleSignOn: false,
  },
  features: null,
  kinds: ["business"],
  visible: true,
  order: 1,
};
const PAGE: SubscriptionPage = {
  subscription: {
    state: "pastDue",
    payment: "stripe",
    mode: "test",
    planId: "a",
    planName: "Mittel",
    interval: "month",
    persons: 0,
    baseCents: 10_000,
    personCents: 1_000,
    netCents: 10_000,
    discount: null,
    trialEndsAt: null,
    periodEnd: "2027-02-20T10:00:00Z",
    cancelAtPeriodEnd: false,
    endedAt: null,
    pastDueSince: "2027-01-20T10:00:00Z",
    lockAt: "2027-02-03T10:00:00Z",
    isLocked: true,
    openInvoice: { url: "https://zahlen.example/1", grossCents: 12_000 },
    planned: null,
    paidWith: "Karte •••• 4242",
    startedAt: null,
  },
  plan: PLAN,
  lentPlanName: null,
  plans: [PLAN],
  isOrder: false,
  usage: [{ room: "users", used: 5, most: 5 }],
  warnPercent: 80,
  payments: [
    {
      id: "p",
      number: "R-1",
      text: "Mittel, Jänner",
      state: "open",
      netCents: 10_000,
      taxCents: 2_000,
      grossCents: 12_000,
      createdAt: "2027-01-20T10:00:00Z",
      dueAt: null,
      paidAt: null,
      url: null,
      mode: "test",
    },
  ],
  invoiceData: {
    company: "Beispiel GmbH",
    street: "Musterweg 1",
    postalCode: "1010",
    city: "Wien",
    country: "AT",
    uid: "",
    email: "buero@beispiel.example",
  },
  isInvoiceDataSaved: true,
  uidCheck: {
    state: "none",
    uid: "",
    checkedAt: null,
    requestId: "",
    name: "",
  },
  tax: { kind: "domestic", percent: 20, note: "" },
  ways: { stripe: true, invoice: false },
  mode: "test",
  hasPortal: true,
  terms: { version: "", links: [] },
  mayTry: false,
  trialNeedsPayment: true,
  noticeDays: 30,
};
const text = () =>
  renderToStaticMarkup(createElement(SubscriptionSection))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

afterEach(() => vi.unstubAllGlobals());

describe("page „Abo“", () => {
  it("shows what is open, the plans and the test mode", () => {
    query.data = PAGE;
    const shown = text();
    expect(shown).toContain("Testmodus");
    expect(shown).toContain("Jetzt bezahlen");
    expect(shown).toContain("Zahlungsart und Rechnungen");
    expect(shown).toContain("Paket wechseln");
    expect(shown).toContain("Kündigen");
  });

  it("says nothing about buying or paying in the apps", () => {
    query.data = PAGE;
    vi.stubGlobal("window", {
      __SYNERGIE_APP__: true,
      location: { search: "" },
    });
    const shown = text();
    expect(shown).toContain("Mittel");
    expect(shown).toContain("5 von 5");
    expect(shown).not.toMatch(
      /€|zahl|rechnung|preis|paket|kündig|bestell|wechsel/i
    );
  });
});
