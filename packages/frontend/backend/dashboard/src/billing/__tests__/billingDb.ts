import { vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { type MemoryDb, useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AiUsage from "../../db/models/aiUsage";
import Asset from "../../db/models/asset";
import BillingEvent from "../../db/models/billingEvent";
import Company from "../../db/models/company";
import CompanyMember from "../../db/models/companyMember";
import CompanySettings from "../../db/models/companySettings";
import Coupon from "../../db/models/coupon";
import FeatureSettings from "../../db/models/featureSettings";
import LegalConsent from "../../db/models/legalConsent";
import LegalText from "../../db/models/legalText";
import Message from "../../db/models/message";
import PlanModel from "../../db/models/plan";
import ProjectClosing from "../../db/models/projectClosing";
import Questionnaire from "../../db/models/questionnaire";
import SimulatedAccount from "../../db/models/simulatedAccount";
import Step from "../../db/models/step";
import Submit from "../../db/models/submit";
import Subscription from "../../db/models/subscription";
import SubscriptionPayment from "../../db/models/subscriptionPayment";
import User from "../../db/models/user";
import { clearLegalCache } from "../../companies/legalStore";
import { clearCompanyCache } from "../../platform/companies";
import { runAsCompany } from "../../platform/companyContext";
import { clearFeatureCache } from "../../platform/featureStore";
import { OPERATOR_ID } from "../../platform/tenant";
import { clearLimits } from "../limits";
import type { PlanInput } from "../plans";
import { clearPlanCache } from "../planStore";

/**
 * Two companies and the operator with „Abos“ switched on, on a database in
 * memory. The test sets MONGODB_URI before (see companyStores.test.ts).
 */
export const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
export const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
export const id = (n: number) => String(n).padStart(24, "0");

/** Invented, round numbers. */
export const PLAN: PlanInput = {
  name: "Klein",
  description: "",
  points: [],
  monthCents: 10_000,
  yearCents: 100_000,
  personMonthCents: 1_000,
  personYearCents: 10_000,
  trialDays: 0,
  limits: {
    users: 2,
    projects: 1,
    storage: 1,
    questionnaires: null,
    assistant: 5,
    ownDomain: false,
    singleSignOn: false,
  },
  features: ["offers"],
  kinds: ["business", "subcontractor"],
  visible: true,
  order: 1,
};
export const BIG: PlanInput = {
  ...PLAN,
  name: "Groß",
  monthCents: 30_000,
  yearCents: 300_000,
  limits: { ...PLAN.limits, users: null, projects: null },
  features: null,
};

export const INVOICE_DATA = {
  company: "Holz GmbH",
  street: "Teststraße 1",
  postalCode: "1234",
  city: "Musterstadt",
  country: "AT",
  uid: "",
  email: "rechnung@example.com",
};

export function useBillingDb(): MemoryDb {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  const db = useMemoryDb([
    AiUsage,
    Asset,
    BillingEvent,
    Company,
    CompanyMember,
    CompanySettings,
    Coupon,
    FeatureSettings,
    LegalConsent,
    LegalText,
    Message,
    PlanModel,
    ProjectClosing,
    Questionnaire,
    SimulatedAccount,
    Step,
    Submit,
    Subscription,
    SubscriptionPayment,
    User,
  ]);
  // The database in memory cannot add up files.
  for (const model of [Asset, Step, Message, Submit]) {
    vi.spyOn(model, "aggregate").mockResolvedValue([{ bytes: 100 }] as never);
  }
  return db;
}

export const put = (
  db: MemoryDb,
  model: string,
  doc: Record<string, unknown>
) => {
  const _id =
    typeof doc._id === "string" && model !== "Company" && doc._id.length === 24
      ? new Types.ObjectId(doc._id)
      : (doc._id ?? new Types.ObjectId());
  db.of(model).set(String(_id), { ...doc, _id });
};

/** `settings`: values of the function „Abos“. */
export async function fillBillingDb(
  db: MemoryDb,
  settings: Record<string, unknown> = {}
): Promise<void> {
  db.clear();
  clearCompanyCache();
  clearPlanCache();
  clearLegalCache();
  for (const companyId of [OPERATOR_ID, HOLZ, DACH]) {
    await runAsCompany(companyId, () => {
      clearFeatureCache();
      clearLimits();
    });
  }
  put(db, "FeatureSettings", {
    _id: "features",
    tenantId: "synergie",
    features: {
      companies: { on: true },
      subscriptions: { on: true, config: settings },
    },
  });
  put(db, "User", {
    _id: id(1),
    emailAddress: "chef@example.com",
    accessRights: [],
  });
  put(db, "User", {
    _id: id(2),
    emailAddress: "olga@example.com",
    accessRights: ["all:*"],
  });
  for (const [companyId, name] of [
    [HOLZ, "Holz GmbH"],
    [DACH, "Dach GmbH"],
  ]) {
    put(db, "Company", {
      _id: companyId,
      name,
      kind: "business",
      state: "active",
    });
    put(db, "CompanyMember", {
      tenantId: companyId,
      userId: new Types.ObjectId(id(1)),
      accessRights: ["all:*"],
      active: true,
      createdAt: new Date("2027-01-01T00:00:00Z"),
    });
  }
}
