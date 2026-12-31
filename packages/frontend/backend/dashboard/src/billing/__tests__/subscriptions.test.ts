import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Never connects, see billingDb.ts.
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
const { mails } = vi.hoisted(() => ({
  mails: [] as { to: string[]; subject: string; text: string }[],
}));
vi.mock("../../helper/api/email/sendDashboardMail", () => ({
  sendDashboardMailEach: async (
    to: string[],
    content: { subject: string; text: string }
  ) => {
    mails.push({ to, ...content });
    return { sent: to, failed: [] };
  },
}));

import { clearLegalCache } from "../../companies/legalStore";
import {
  clearCompanyCache,
  findCompany,
  listCompanies,
} from "../../platform/companies";
import { runAsCompany } from "../../platform/companyContext";
import { clearFeatureCache } from "../../platform/featureStore";
import { OPERATOR_ID } from "../../platform/tenant";
import { fetchEvents, handleEvent, runDaily } from "../billingRuns";
import { useGatewayInTests } from "../currentGateway";
import { companyLimits, requireRoom, UNLIMITED } from "../limits";
import {
  announceNewPrice,
  endSubscription,
  markPayment,
  companyPlans,
  plansPage,
  revenuePage,
  saveAgreement,
  startAgreed,
  subscriptionsOverview,
} from "../operatorBilling";
import { changePlan as savePlan, createCoupon, createPlan } from "../planStore";
import type { Plan } from "../plans";
import {
  simulateDays,
  simulatedGateway,
  simulatePayment,
} from "../simulatedGateway";
import {
  cancelSubscription,
  changePlan,
  dropPlannedChange,
  openPortal,
  orderPlan,
  quoteFor,
  saveInvoiceData,
  undoCancel,
} from "../subscriptionActions";
import { subscriptionPage } from "../subscriptionPage";
import { addDays } from "../subscriptionRules";
import { settleSubscription } from "../subscriptionSync";
import {
  BIG,
  DACH,
  fillBillingDb,
  HOLZ,
  id,
  INVOICE_DATA,
  PLAN,
  put,
  useBillingDb,
} from "./billingDb";

/** The whole way of a company, with the simulated payment service. */

vi.setConfig({ testTimeout: 30_000 });
const db = useBillingDb();
const START = new Date("2027-01-10T09:00:00Z");
let small: Plan;
let big: Plan;

const asHolz = <T>(work: () => Promise<T>) => runAsCompany(HOLZ, work);
const stateOfHolz = async () => (await findCompany(HOLZ))?.state;
const subjects = () => mails.map(({ subject }) => subject);

const choice = (plan: Plan, more: object = {}) => ({
  planId: plan.id,
  interval: "month",
  persons: 0,
  ...more,
});
const order = (plan: Plan, more: object = {}) =>
  orderPlan({
    body: { ...choice(plan), accepted: true, termsVersion: "", ...more },
    by: id(1),
    returnUrl: "https://example.com/abo",
  });
/** As the page does it: first look at the amount, then say yes. */
const change = async (plan: Plan, more: object = {}) => {
  const quote = await quoteFor(choice(plan, more));
  return changePlan({ ...choice(plan, more), at: quote.at });
};
/** Runs a paid plan. */
async function subscribe(plan: Plan, more: object = {}) {
  await saveInvoiceData(INVOICE_DATA);
  await order(plan, more);
  await simulatePayment(true);
  return (await settleSubscription()).subscription;
}

async function setUp(settings: Record<string, unknown> = {}) {
  await fillBillingDb(db, settings);
  small = await createPlan(PLAN);
  big = await createPlan(BIG);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  vi.spyOn(console, "error").mockImplementation(() => {});
  useGatewayInTests(simulatedGateway);
  mails.length = 0;
  await setUp();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ordering", () => {
  it("goes through the payment page and starts when it is paid", () =>
    asHolz(async () => {
      expect((await subscriptionPage()).isOrder).toBe(true);
      await saveInvoiceData(INVOICE_DATA);
      const quote = await quoteFor(choice(small, { persons: 2 }));
      expect(quote).toMatchObject({
        timing: "order",
        netCents: 12_000,
        taxCents: 2_400,
        dueCents: 14_400,
      });

      const { url } = await order(small, { persons: 2 });
      expect(url).toContain("/dashboard/testzahlung");
      expect((await settleSubscription()).subscription.state).toBe("none");

      // A refused card leaves the page open.
      await simulatePayment(false);
      expect((await settleSubscription()).subscription.state).toBe("none");
      await simulatePayment(true);

      const page = await subscriptionPage();
      expect(page.subscription).toMatchObject({
        state: "active",
        payment: "stripe",
        mode: "simulated",
        planName: "Klein",
        persons: 2,
        netCents: 12_000,
      });
      expect(page.isOrder).toBe(false);
      expect(page.payments).toMatchObject([
        { state: "paid", grossCents: 14_400, mode: "simulated" },
      ]);
      expect((await companyLimits()).users).toBe(4);
      expect(db.all(await model("Subscription"))[0].terms).toMatchObject({
        by: id(1),
      });
    }));

  it("needs invoice data, the terms of today and the consent", () =>
    asHolz(async () => {
      await expect(order(small)).rejects.toThrow(/Daten für die Rechnung/);
      await saveInvoiceData(INVOICE_DATA);
      await expect(order(small, { accepted: false })).rejects.toThrow(
        /Bedingungen/
      );
      await expect(order(small, { termsVersion: "alt" })).rejects.toThrow(
        /geändert/
      );
      await expect(order(small, { way: "invoice" })).rejects.toThrow(
        /nicht freigeschaltet/
      );
      await savePlan(small.id, { visible: false });
      await expect(order(small)).rejects.toThrow(/nicht mehr/);
    }));

  it("says yes to the terms that are published, and keeps that", () =>
    asHolz(async () => {
      put(db, "FeatureSettings", {
        _id: "features",
        tenantId: "synergie",
        features: {
          companies: { on: true },
          legalDocuments: { on: true },
          subscriptions: { on: true },
        },
      });
      await runAsCompany(OPERATOR_ID, async () => clearFeatureCache());
      for (const kind of ["terms", "processing", "privacy"]) {
        put(db, "LegalText", {
          tenantId: "synergie",
          kind,
          label: "V1",
          validFrom: "2027-01-01",
          text: "Es gilt.",
          publishedAt: START,
        });
      }
      clearLegalCache();
      await saveInvoiceData(INVOICE_DATA);
      const { terms } = await subscriptionPage();
      expect(terms.version).toBe("AGB (V1) und Auftragsverarbeitung (V1)");
      expect(terms.links[0].url).toBe(
        "https://synergie.cc/at-AT/bedingungen/agb"
      );
      await expect(order(small)).rejects.toThrow(/geändert/);
      expect(db.all(await model("LegalConsent"))).toHaveLength(0);
      await order(small, { termsVersion: terms.version });
      expect(db.all(await model("LegalConsent"))).toMatchObject([
        { tenantId: HOLZ, kind: "terms", acceptedBy: id(1) },
        { tenantId: HOLZ, kind: "processing", acceptedBy: id(1) },
      ]);
    }));

  it("orders once, however often somebody clicks", () =>
    asHolz(async () => {
      await saveInvoiceData(INVOICE_DATA);
      await order(small);
      // The first page is closed then: nobody can pay twice.
      await order(big);
      await simulatePayment(true);
      const { subscription } = await settleSubscription();
      expect(subscription.planName).toBe("Groß");
      await expect(order(small)).rejects.toThrow(/läuft schon/);
    }));

  it("takes off what the voucher says, as often as it may", () =>
    asHolz(async () => {
      await createCoupon({
        code: "START",
        percent: 50,
        cents: null,
        months: 1,
        lastDay: null,
        mostUses: 1,
      });
      expect(
        await quoteFor({ ...choice(small), coupon: "start" })
      ).toMatchObject({
        netCents: 5_000,
        discount: { code: "START", cents: 5_000 },
      });
      await subscribe(small, { coupon: "start" });
      expect((await subscriptionPage()).payments[0].netCents).toBe(5_000);
      await simulateDays(32);
      expect((await subscriptionPage()).payments[0].netCents).toBe(10_000);
      await runAsCompany(DACH, () =>
        expect(quoteFor({ ...choice(small), coupon: "START" })).rejects.toThrow(
          /aufgebraucht/
        )
      );
    }));

  it("gives a trial once", () =>
    asHolz(async () => {
      await savePlan(small.id, { trialDays: 14 });
      expect(await quoteFor(choice(small))).toMatchObject({
        trialDays: 14,
        dueCents: 0,
      });
      await subscribe(small);
      expect((await subscriptionPage()).subscription.state).toBe("trial");
      expect((await subscriptionPage()).payments).toEqual([]);

      await simulateDays(12);
      await settleSubscription();
      await settleSubscription();
      expect(subjects()).toEqual([
        "Ihre Probezeit endet am 24.01.2027 – Holz GmbH",
      ]);
      expect(mails[0].to).toEqual(["chef@example.com", "rechnung@example.com"]);

      await cancelSubscription("");
      await simulateDays(5);
      expect((await settleSubscription()).subscription.state).toBe("ended");
      expect((await quoteFor(choice(small))).trialDays).toBe(0);
    }));

  it("runs a free plan without any payment", () =>
    asHolz(async () => {
      await savePlan(small.id, { monthCents: 0 });
      await saveInvoiceData(INVOICE_DATA);
      expect((await order(small)).url).toBeNull();
      const page = await subscriptionPage();
      expect(page.subscription.state).toBe("active");
      expect(page.payments).toEqual([]);
      // And from there on to one that costs something.
      expect(page.isOrder).toBe(true);
      await order(big);
      await simulatePayment(true);
      expect((await subscriptionPage()).subscription).toMatchObject({
        planName: "Groß",
        payment: "stripe",
      });
    }));
});

describe("changing", () => {
  it("charges more at once, for the rest of the time", () =>
    asHolz(async () => {
      await subscribe(small);
      await simulateDays(10);
      const quote = await quoteFor(choice(big));
      expect(quote.timing).toBe("now");
      // 21 of 31 days, 200 more, with tax.
      expect(quote.dueCents).toBeGreaterThan(16_200);
      expect(quote.dueCents).toBeLessThan(16_300);
      const { url } = await changePlan({ ...choice(big), at: quote.at });
      expect(url).toBeNull();
      const page = await subscriptionPage();
      expect(page.subscription.planName).toBe("Groß");
      expect(page.payments[0].grossCents).toBe(quote.dueCents);
      expect((await companyLimits()).users).toBeNull();
    }));

  it("keeps the old plan if the payment is refused", () =>
    asHolz(async () => {
      await subscribe(small);
      await simulatePayment(false);
      await expect(change(big)).rejects.toThrow(/abgelehnt/);
      expect((await subscriptionPage()).subscription.planName).toBe("Klein");
    }));

  it("wants a fresh amount", () =>
    asHolz(async () => {
      await subscribe(small);
      await expect(changePlan(choice(big))).rejects.toThrow(
        /nicht mehr aktuell/
      );
      await expect(
        changePlan({ ...choice(big), at: addDays(START, -1).toISOString() })
      ).rejects.toThrow(/nicht mehr aktuell/);
    }));

  it("less counts from the next period on, and says what is too much", () =>
    asHolz(async () => {
      await subscribe(big);
      put(db, "Submit", { tenantId: HOLZ });
      put(db, "Submit", { tenantId: HOLZ });
      const quote = await quoteFor(choice(small));
      expect(quote).toMatchObject({
        timing: "periodEnd",
        dueCents: 0,
        tooMuch: [{ room: "projects", used: 2, most: 1 }],
      });
      await change(small);
      expect((await subscriptionPage()).subscription).toMatchObject({
        planName: "Groß",
        planned: { planId: small.id, reason: "company" },
      });
      await dropPlannedChange();
      expect((await subscriptionPage()).subscription.planned).toBeNull();

      await change(small);
      await simulateDays(32);
      expect((await subscriptionPage()).subscription).toMatchObject({
        planName: "Klein",
        planned: null,
      });
      // Nothing is lost, only nothing new can be added.
      expect(await requireRoom("projects")).toMatchObject({ room: "projects" });
    }));

  it("keeps the agreed price for another person", () =>
    asHolz(async () => {
      await subscribe(small, { persons: 1 });
      await savePlan(small.id, { monthCents: 20_000, personMonthCents: 5_000 });
      const { price } = await quoteFor(choice(small, { persons: 2 }));
      expect(price).toMatchObject({ baseCents: 10_000, personCents: 1_000 });
      expect((await quoteFor(choice(big))).price.netCents).toBe(30_000);
    }));
});

describe("cancelling and not paying", () => {
  it("ends with the period, can be taken back, and then reads only", () =>
    asHolz(async () => {
      await subscribe(small);
      await cancelSubscription("Zu teuer");
      expect((await subscriptionPage()).subscription.cancelAtPeriodEnd).toBe(
        true
      );
      expect(subjects()).toEqual(["Ihre Kündigung ist angekommen – Holz GmbH"]);
      await expect(change(big)).rejects.toThrow(/gekündigt/);
      await undoCancel();
      expect((await subscriptionPage()).subscription.cancelAtPeriodEnd).toBe(
        false
      );

      await cancelSubscription("");
      await simulateDays(32);
      const { subscription } = await settleSubscription();
      expect(subscription.state).toBe("ended");
      expect(await stateOfHolz()).toBe("readOnly");
      expect(subjects().at(-1)).toMatch(/beendet/);

      // Ordering again opens it at once.
      await order(big);
      await simulatePayment(true);
      await settleSubscription();
      expect(await stateOfHolz()).toBe("active");
      expect(subjects().at(-1)).toMatch(/Alles geht wieder/);
    }));

  it("writes mails, then reads only, and opens at once after paying", () =>
    asHolz(async () => {
      await subscribe(small);
      await simulatePayment(false);
      await simulateDays(31);
      expect((await settleSubscription()).subscription.state).toBe("pastDue");
      for (const days of [7, 4, 3]) {
        await simulateDays(days);
        await settleSubscription();
      }
      expect(subjects()).toEqual([
        "Ihre Zahlung ist nicht angekommen – Holz GmbH",
        "Erinnerung: Zahlung noch offen – Holz GmbH",
        expect.stringMatching(/^Ab \d\d\.\d\d\.2027 nur noch lesen/),
        "Im Dashboard kann jetzt nur gelesen werden – Holz GmbH",
      ]);
      expect(await stateOfHolz()).toBe("readOnly");
      await expect(change(big)).rejects.toThrow(/Zahlung offen/);

      await simulatePayment(true);
      await settleSubscription();
      expect(await stateOfHolz()).toBe("active");
      expect(subjects().at(-1)).toMatch(/Alles geht wieder/);
    }));

  it("never opens or closes what the operator decided", () =>
    asHolz(async () => {
      const { default: Company } = await import("../../db/models/company");
      await subscribe(small);
      for (const state of ["readOnly", "closed"]) {
        await Company.updateOne({ _id: HOLZ }, { $set: { state } });
        clearCompanyCache();
        await settleSubscription();
        expect(await stateOfHolz()).toBe(state);
      }
    }));

  it("unlocks everybody when it is switched off", async () => {
    await setUp({ freeDays: 5 });
    await runDaily();
    vi.setSystemTime(addDays(START, 6));
    await runDaily();
    expect(await stateOfHolz()).toBe("readOnly");
    const { saveFeatures } = await import("../../platform/featureStore");
    await runAsCompany(OPERATOR_ID, () =>
      saveFeatures({ subscriptions: { on: false, config: {} } })
    );
    await runDaily();
    expect(await stateOfHolz()).toBe("active");
    expect(await asHolz(companyLimits)).toEqual(UNLIMITED);
  });
});

describe("auf Rechnung", () => {
  it("works without any payment service", async () => {
    useGatewayInTests(null);
    await asHolz(async () => {
      await saveInvoiceData(INVOICE_DATA);
      await expect(order(small)).rejects.toThrow(/Online bezahlen geht/);
      await saveAgreement({ mayPayByInvoice: true });
      expect(await order(small, { way: "invoice" })).toMatchObject({
        url: null,
      });
      expect(mails).toMatchObject([
        {
          to: ["olga@example.com"],
          subject: "Bitte Rechnung schreiben – Holz GmbH",
        },
      ]);

      // Late, reminded, locked, paid.
      const { payments } = await subscriptionPage();
      expect(payments).toMatchObject([
        { state: "open", grossCents: 12_000, mode: null },
      ]);
      vi.setSystemTime(addDays(START, 15));
      expect((await settleSubscription()).subscription.state).toBe("pastDue");
      vi.setSystemTime(addDays(START, 28));
      await settleSubscription();
      expect(await stateOfHolz()).toBe("readOnly");
      await expect(
        markPayment(payments[0].id, { state: "paid" })
      ).rejects.toThrow(/Tag/);
      await markPayment(payments[0].id, {
        state: "paid",
        paidOn: "2027-02-07",
        number: "RE-7",
      });
      expect(await stateOfHolz()).toBe("active");

      // The next month begins by itself, once.
      vi.setSystemTime(addDays(START, 32));
      await settleSubscription();
      await settleSubscription();
      expect(
        (await subscriptionPage()).payments.map(({ state }) => state)
      ).toEqual(["open", "paid"]);
    });
  });

  it("starts at an agreed price, changes and ends", () =>
    asHolz(async () => {
      await startAgreed({ ...choice(small), baseCents: 5_000 });
      expect((await subscriptionPage()).subscription).toMatchObject({
        payment: "invoice",
        netCents: 5_000,
      });
      await expect(startAgreed(choice(big))).rejects.toThrow(/läuft schon/);
      vi.setSystemTime(addDays(START, 10));
      await change(big);
      const page = await subscriptionPage();
      expect(page.subscription.planName).toBe("Groß");
      expect(page.payments[0].text).toBe("Wechsel zu Paket Groß");
      await change(small);
      vi.setSystemTime(addDays(START, 32));
      expect((await subscriptionPage()).subscription.planName).toBe("Klein");
      await endSubscription();
      expect((await subscriptionPage()).subscription.state).toBe("ended");
    }));
});

describe("invoice data", () => {
  it("asks VIES again until it answers, and changes the tax then", () =>
    asHolz(async () => {
      const answer = vi.fn(async () => {
        throw new Error("down");
      });
      vi.stubGlobal("fetch", answer);
      await subscribe(small);
      await saveInvoiceData({
        ...INVOICE_DATA,
        country: "DE",
        uid: "DE123456789",
      });
      expect((await subscriptionPage()).tax).toMatchObject({ percent: 20 });
      vi.stubGlobal("fetch", async () => ({
        json: async () => ({ valid: true, requestIdentifier: "X" }),
      }));
      await settleSubscription({ daily: true });
      const page = await subscriptionPage();
      expect(page.uidCheck.state).toBe("valid");
      expect(page.tax.kind).toBe("reverseCharge");
      await simulateDays(32);
      expect((await subscriptionPage()).payments[0].taxCents).toBe(0);
    }));

  it("opens the page of the payment service only if there is one", () =>
    asHolz(async () => {
      await expect(openPortal("https://example.com")).rejects.toThrow(
        /keine Rechnungen/
      );
      await subscribe(small);
      expect(await openPortal("https://example.com")).toBeTruthy();
    }));
});

describe("the operator", () => {
  it("moves customers to a new price after the time of notice", async () => {
    await asHolz(() => subscribe(small, { persons: 1 }));
    await savePlan(small.id, { monthCents: 20_000 });
    expect((await plansPage()).plans[0]).toMatchObject({
      companies: 1,
      oldPrices: 1,
    });
    const plan = { ...small, monthCents: 20_000 };
    expect(await announceNewPrice(plan)).toEqual({ companies: [HOLZ] });
    // Once is enough.
    expect(await announceNewPrice(plan)).toEqual({ companies: [] });
    expect(subjects()).toEqual(["Neuer Preis ab 10.02.2027 – Holz GmbH"]);

    await asHolz(async () => {
      // More persons do not make it forgotten.
      await change(small, { persons: 2 });
      expect((await subscriptionPage()).subscription).toMatchObject({
        netCents: 12_000,
        planned: { reason: "price", persons: 2, baseCents: 20_000 },
      });
      await expect(dropPlannedChange()).rejects.toThrow(/kein Wechsel/);
      await settleSubscription({ daily: true });
      await simulateDays(32);
      expect((await subscriptionPage()).subscription.netCents).toBe(22_000);
    });
  });

  it("sees every company and what comes in", async () => {
    await asHolz(() => subscribe(small));
    await runAsCompany(DACH, () => startAgreed(choice(big)));
    const companies = await listCompanies();
    expect(await companyPlans(companies)).toMatchObject({
      [DACH]: { plan: big.name, withoutPlan: null },
      [HOLZ]: { plan: small.name, withoutPlan: null },
    });
    const overview = await subscriptionsOverview();
    expect(
      overview.rows.map(({ company, subscription }) => [
        company.name,
        subscription.state,
      ])
    ).toEqual([
      ["Dach GmbH", "active"],
      ["Holz GmbH", "active"],
    ]);
    expect(await revenuePage()).toMatchObject({
      monthlyCents: 40_000,
      running: 2,
      openCents: 36_000,
      months: expect.arrayContaining([
        {
          month: "2027-01",
          netCents: 10_000,
          companies: 1,
          started: 2,
          ended: 0,
        },
      ]),
    });
  });
});

describe("messages of the payment service", () => {
  const event = (n: number, companyId: string | null = HOLZ) => ({
    id: `evt_${n}`,
    type: "invoice.paid",
    companyId,
  });

  it("count once, and only for companies we know", async () => {
    await asHolz(async () => {
      await saveInvoiceData(INVOICE_DATA);
      await order(small);
      await simulatePayment(true);
    });
    expect(await handleEvent(event(1))).toBe("done");
    expect(await handleEvent(event(1))).toBe("known");
    expect(await handleEvent(event(2, null))).toBe("foreign");
    expect(await handleEvent(event(3, "c".repeat(24)))).toBe("foreign");
    expect(await handleEvent(event(4, OPERATOR_ID))).toBe("foreign");
    expect((await asHolz(subscriptionPage)).subscription.state).toBe("active");
  });

  it("are tried again if it did not work", async () => {
    await asHolz(() => subscribe(small));
    const read = vi
      .spyOn(simulatedGateway, "readSubscription")
      .mockRejectedValueOnce(new Error("down"));
    await expect(handleEvent(event(1))).rejects.toThrow("down");
    expect(await handleEvent(event(1))).toBe("done");
    read.mockRestore();
  });

  it("can be fetched, the same way as if they had been sent", async () => {
    await handleEvent(event(1));
    const gateway = {
      ...simulatedGateway,
      listEvents: async () => [event(1), event(2), event(3, null)],
    };
    expect(await fetchEvents(gateway, START)).toEqual({
      done: 1,
      known: 1,
      foreign: 1,
      off: 0,
      failed: 0,
    });
  });
});

describe("the daily run", () => {
  it("goes through all, one failure stops nobody", async () => {
    await asHolz(() => subscribe(small));
    vi.spyOn(simulatedGateway, "readSubscription").mockRejectedValueOnce(
      new Error("down")
    );
    expect(await runDaily()).toEqual({ settled: 1, failed: 1, left: 0 });
    expect(await runDaily(-1)).toEqual({ settled: 0, failed: 0, left: 2 });
  });
});

async function model(name: string) {
  const mongoose = await import("mongoose");
  return mongoose.default.model(name);
}
