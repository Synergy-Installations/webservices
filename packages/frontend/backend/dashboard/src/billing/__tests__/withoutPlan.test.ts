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

import {
  clearCompanyCache,
  findCompany,
  listCompanies,
} from "../../platform/companies";
import { runAsCompany } from "../../platform/companyContext";
import { clearFeatureCache } from "../../platform/featureStore";
import { OPERATOR_ID } from "../../platform/tenant";
import { runDaily } from "../billingRuns";
import { useGatewayInTests } from "../currentGateway";
import { clearLimits, companyLimits, UNLIMITED } from "../limits";
import {
  companyPlans,
  saveAgreement,
  startAgreed,
  subscriptionsOverview,
} from "../operatorBilling";
import { changePlan, createPlan } from "../planStore";
import type { Plan } from "../plans";
import { smallestPlan } from "../plans";
import { subscriptionPage } from "../subscriptionPage";
import { addDays } from "../subscriptionRules";
import { lacksPlan } from "../withoutPlan";
import {
  BIG,
  DACH,
  fillBillingDb,
  HOLZ,
  PLAN,
  put,
  useBillingDb,
} from "./billingDb";

/** Holz set itself up; the operator set up Dach. Neither chose a plan. */

vi.setConfig({ testTimeout: 30_000 });
const db = useBillingDb();
const START = new Date("2027-01-10T09:00:00Z");
let small: Plan;

const asHolz = <T>(work: () => Promise<T>) => runAsCompany(HOLZ, work);
const stateOf = async (id: string) => (await findCompany(id))?.state;
/** Each day, as the daily run does it. */
async function daysPass(from: number, to: number) {
  for (let day = from; day <= to; day++) {
    vi.setSystemTime(addDays(START, day));
    clearCompanyCache();
    await runDaily();
  }
}
const setHolz = (more: object = {}) => {
  put(db, "Company", {
    _id: HOLZ,
    name: "Holz GmbH",
    kind: "subcontractor",
    state: "active",
    signedUp: true,
    ...more,
  });
  clearCompanyCache();
};
async function setSwitches(features: Record<string, unknown>) {
  put(db, "FeatureSettings", {
    _id: "features",
    tenantId: "synergie",
    features: {
      companies: { on: true },
      subscriptions: { on: true, config: {} },
      companySignUp: { on: true, config: {} },
      ...features,
    },
  });
  for (const id of [OPERATOR_ID, HOLZ, DACH]) {
    await runAsCompany(id, () => {
      clearFeatureCache();
      clearLimits();
    });
  }
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  vi.spyOn(console, "error").mockImplementation(() => {});
  useGatewayInTests(null);
  mails.length = 0;
  await fillBillingDb(db);
  setHolz();
  await setSwitches({});
  await createPlan(BIG);
  small = await createPlan(PLAN);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the smallest plan", () => {
  it("is the cheapest visible one for this kind", () => {
    const plan = (id: string, over: object) =>
      ({ ...PLAN, id, retired: false, ...over }) as Plan;
    const plans = [
      plan("big", { monthCents: 30_000 }),
      plan("year", { monthCents: null, yearCents: 60_000 }),
      plan("hidden", { monthCents: 100, visible: false }),
      plan("gone", { monthCents: 100, retired: true }),
      plan("other", { monthCents: 100, kinds: ["business"] }),
    ];
    expect(smallestPlan(plans, "subcontractor")?.id).toBe("year");
    expect(smallestPlan(plans, "business")?.id).toBe("other");
    expect(smallestPlan([], "business")).toBeNull();
  });
});

describe("a company that set itself up and has no plan", () => {
  it("works within the smallest plan, is told and can only read then", async () => {
    await daysPass(0, 0);
    const { subscription, lentPlanName, usage } =
      await asHolz(subscriptionPage);
    expect(lentPlanName).toBe("Klein");
    expect(subscription.lockAt).toBe(addDays(START, 14).toISOString());
    expect(usage.find(({ room }) => room === "users")?.most).toBe(2);
    expect(await asHolz(companyLimits)).toMatchObject({
      users: 2,
      projects: 1,
      ownDomain: false,
      features: ["offers"],
    });

    await daysPass(1, 10);
    expect(mails).toEqual([]);
    await daysPass(11, 13);
    expect(mails.map(({ subject }) => subject)).toEqual([
      "Bitte ein Paket wählen bis 24.01.2027 – Holz GmbH",
    ]);
    expect(await stateOf(HOLZ)).toBe("active");
    expect(await asHolz(lacksPlan)).toBe(false);

    await daysPass(14, 16);
    expect(await stateOf(HOLZ)).toBe("readOnly");
    expect(await asHolz(lacksPlan)).toBe(true);
    expect(mails.map(({ subject }) => subject).slice(1)).toEqual([
      "Jetzt fehlt ein Paket – Holz GmbH",
    ]);
    expect(mails[1].text).toMatch(/Aufträge.*kostenlos/);
    expect(mails[1].to).toEqual(["chef@example.com"]);
  });

  it("goes on at once with a plan", async () => {
    await daysPass(0, 15);
    expect(await stateOf(HOLZ)).toBe("readOnly");
    await asHolz(() =>
      startAgreed({ planId: small.id, interval: "month", persons: 0 })
    );
    clearCompanyCache();
    expect(await stateOf(HOLZ)).toBe("active");
    expect(await asHolz(lacksPlan)).toBe(false);
  });

  it("gets more time from the operator, who sees both", async () => {
    await daysPass(0, 15);
    const holz = async () =>
      (await companyPlans(await listCompanies(), new Date()))[HOLZ];
    expect(await holz()).toEqual({
      plan: null,
      withoutPlan: {
        lockAt: addDays(START, 14).toISOString(),
        isLocked: true,
        extraTimeUntil: null,
      },
    });
    await asHolz(() => saveAgreement({ extraTimeUntil: "2027-02-10" }));
    clearCompanyCache();
    expect(await stateOf(HOLZ)).toBe("active");
    expect((await holz()).withoutPlan).toMatchObject({
      lockAt: "2027-02-10T22:59:59.000Z",
      isLocked: false,
    });
    const row = (await subscriptionsOverview()).rows.find(
      ({ company }) => company.id === HOLZ
    );
    expect(row?.subscription.lockAt).toBe("2027-02-10T22:59:59.000Z");
    // The limits stay, and it hears again before the new day.
    expect((await asHolz(companyLimits)).users).toBe(2);
    mails.length = 0;
    await daysPass(16, 32);
    expect(mails.map(({ subject }) => subject)).toEqual([
      "Bitte ein Paket wählen bis 10.02.2027 – Holz GmbH",
      "Jetzt fehlt ein Paket – Holz GmbH",
    ]);
    expect(await stateOf(HOLZ)).toBe("readOnly");
  });

  it("has as many days as the operator set", async () => {
    await setSwitches({
      companySignUp: { on: true, config: { withoutPlanDays: 5 } },
    });
    await daysPass(0, 4);
    expect(await stateOf(HOLZ)).toBe("active");
    await daysPass(5, 5);
    expect(await stateOf(HOLZ)).toBe("readOnly");
  });

  it("does not lose days while it waits for the operator", async () => {
    setHolz({ state: "readOnly", awaitsRelease: true });
    await daysPass(0, 20);
    expect(mails).toEqual([]);
    setHolz();
    await daysPass(21, 34);
    expect(await stateOf(HOLZ)).toBe("active");
    await daysPass(35, 35);
    expect(await stateOf(HOLZ)).toBe("readOnly");
  });

  it("is not locked while there is no plan to choose", async () => {
    const { listPlans } = await import("../planStore");
    for (const { id } of await listPlans()) {
      await changePlan(id, { visible: false });
    }
    await daysPass(0, 30);
    expect(await stateOf(HOLZ)).toBe("active");
    expect(await asHolz(companyLimits)).toEqual(UNLIMITED);
    // From the first day there is one, the days count.
    await changePlan(small.id, { visible: true });
    await daysPass(31, 44);
    expect(await stateOf(HOLZ)).toBe("active");
    await daysPass(45, 45);
    expect(await stateOf(HOLZ)).toBe("readOnly");
  });

  it("has no limits while subscriptions are switched off", async () => {
    await daysPass(0, 15);
    await setSwitches({ subscriptions: { on: false } });
    await daysPass(16, 16);
    expect(await stateOf(HOLZ)).toBe("active");
    expect(await asHolz(companyLimits)).toEqual(UNLIMITED);
  });
});

describe("a company the operator set up", () => {
  it("stays as it was: no limits and no end", async () => {
    await daysPass(0, 40);
    expect(await stateOf(DACH)).toBe("active");
    expect(await runAsCompany(DACH, companyLimits)).toEqual(UNLIMITED);
    expect((await companyPlans(await listCompanies()))[DACH]).toEqual({
      plan: null,
      withoutPlan: null,
    });
  });
});
