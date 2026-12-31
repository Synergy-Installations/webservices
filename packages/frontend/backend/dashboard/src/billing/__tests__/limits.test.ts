import { beforeEach, describe, expect, it, vi } from "vitest";

// Never connects, see billingDb.ts.
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});

import { runAsCompany } from "../../platform/companyContext";
import { OPERATOR_ID } from "../../platform/tenant";
import {
  companyLimits,
  requireRoom,
  type Room,
  ROOMS,
  UNLIMITED,
} from "../limits";
import { createPlan } from "../planStore";
import { GIGABYTE } from "../rooms";
import {
  DACH,
  fillBillingDb,
  HOLZ,
  PLAN,
  put,
  useBillingDb,
} from "./billingDb";

const db = useBillingDb();
const month = new Date().toISOString().slice(0, 7);

beforeEach(async () => {
  await fillBillingDb(db);
  const plan = await createPlan(PLAN);
  put(db, "Subscription", {
    tenantId: HOLZ,
    state: "active",
    planId: plan.id,
    persons: 1,
  });
});

describe("limits", () => {
  it("nobody has any without a plan, and the operator never", async () => {
    for (const companyId of [OPERATOR_ID, DACH]) {
      await runAsCompany(companyId, async () => {
        expect(await companyLimits()).toEqual(UNLIMITED);
        for (const room of Object.keys(ROOMS) as Room[]) {
          expect(await requireRoom(room, 1e15), room).toBeNull();
        }
      });
    }
  });

  it("come from the plan and the additional persons", () =>
    runAsCompany(HOLZ, async () => {
      expect(await companyLimits()).toEqual({
        users: 3,
        projects: 1,
        storage: GIGABYTE,
        questionnaires: null,
        assistant: 5,
        ownDomain: false,
        singleSignOn: false,
        features: ["offers"],
      });
    }));

  it("say which one it is and who can change it", () =>
    runAsCompany(HOLZ, async () => {
      expect(await requireRoom("projects")).toBeNull();
      put(db, "Submit", { tenantId: HOLZ });
      put(db, "Submit", { tenantId: DACH });
      expect(await requireRoom("projects")).toEqual({
        room: "projects",
        message: expect.stringMatching(
          /Laufende Projekte: höchstens 1.*Administrator.*„Abo“/
        ),
      });
      put(db, "ProjectClosing", { tenantId: HOLZ, closedAt: new Date() });
      expect(await requireRoom("projects")).toBeNull();
    }));

  it("count uploads at once, and the assistant until nothing is left", () =>
    runAsCompany(HOLZ, async () => {
      // 400 bytes are there (billingDb.ts).
      expect(await requireRoom("storage", GIGABYTE - 400)).toBeNull();
      expect(await requireRoom("storage", 1)).toMatchObject({
        room: "storage",
      });
      expect(await requireRoom("assistant")).toBeNull();
      put(db, "AiUsage", {
        tenantId: HOLZ,
        month,
        inputTokens: 500_000,
        outputTokens: 200_000,
      });
      expect(await requireRoom("assistant")).toMatchObject({
        message: expect.stringContaining("5,00 Dollar"),
      });
    }));

  it("stop nobody if they cannot be read", () =>
    runAsCompany(HOLZ, async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const { default: Subscription } =
        await import("../../db/models/subscription");
      const find = vi.spyOn(Subscription, "findOne").mockImplementation(() => {
        throw new Error("down");
      });
      expect(await companyLimits()).toEqual(UNLIMITED);
      find.mockRestore();
      log.mockRestore();
    }));
});
