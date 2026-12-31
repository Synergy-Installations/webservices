import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exampleLine } from "../../../../../../packages/frontend/backend/dashboard/src/offers/__tests__/exampleOffer";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
  oid,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PRIVATE_STEP,
  PROJECT,
  STEP,
  type World,
} from "./dailyWorld";

/** „Auswertung“ on the real route: whose numbers does somebody get? */
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api/dashboard";
const route = () => import(`${API}/evaluation/route`);
type Who = Person | [Person, string];

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const ON = {
  evaluation: true,
  projectClosing: true,
  invoiceDrafts: true,
  paymentTracking: true,
  extraServices: true,
} as const;
const YEAR = "?from=2026-01-01&to=2026-12-31";

const invoice = (submitId: string, euro: number, tenantId = "synergie") =>
  world.put("Invoice", {
    tenantId,
    submitId: oid(submitId),
    number: `2026-${euro}`,
    issuedOn: "2026-10-01",
    release: { state: "released", version: 1 },
    content: {
      kind: "full",
      tax: { rate: 20 },
      lines: [
        exampleLine({ quantity: 1, unit: "flat", unitCents: euro * 100 }),
      ],
      deductions: [],
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
const hours = (submitId: string, tenantId = "synergie") =>
  world.put("WorkTime", {
    tenantId,
    submitId: oid(submitId),
    day: "2026-10-02",
    persons: 2,
    from: "08:00",
    to: "12:30",
    breakMinutes: 30,
    createdBy: PEOPLE.otto._id,
  });

beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
  // „preis“ manages the prices, and takes part in one project only.
  world.get("Submit", PROJECT)!.members.push({
    userUid: PEOPLE.preis._id,
    rights: ["read"],
  });
  invoice(PROJECT, 1_000);
  invoice(OTHER_PROJECT, 20_000);
  invoice(HOLZ_PROJECT, 300_000, HOLZ);
  hours(PROJECT);
  hours(OTHER_PROJECT);
  hours(HOLZ_PROJECT, HOLZ);
  world.put("TeamDayOccupancy", {
    teamId: oid(id(40)),
    dateKey: "2026-10-02",
    type: "booking",
    inquiryId: oid(PROJECT),
  });
  world.put("Payment", {
    submitId: oid(PROJECT),
    day: "2026-10-05",
    cents: 1_200_00,
  });
  const move = (submitId: string, day: string, before: string, after: string) =>
    world.put("AuditLog", {
      entityType: "submit",
      entityId: oid(submitId),
      submitId: oid(submitId),
      action: "update",
      changes: [{ field: "currentStepId", before, after }],
      createdAt: new Date(`${day}T10:00:00Z`),
    });
  world.get("Submit", PROJECT)!.createdAt = new Date("2026-09-01T10:00:00Z");
  move(PROJECT, "2026-09-11", PRIVATE_STEP, STEP);
});

const ask = async (who: Who, query = YEAR) =>
  world.call(who, await route(), {}, { query });
const read = async (who: Who, key: string, query = YEAR) => {
  const { body } = await ask(who, query);
  return body.data
    .find((section: any) => section.key === key)
    ?.rows.map((row: any) => [
      row.key,
      row.amount,
      ...(row.before ? [row.before.amount] : []),
    ]);
};

describe("the numbers of the company", () => {
  it("are complete for who reads everything", async () => {
    expect(await read("olga", "revenue")).toEqual([
      ["offered", 0],
      ["accepted", 0],
      ["billed", 21_000_00],
      ["paid", 1_200_00],
    ]);
    // Written down by the office: the team that was there; else nobody.
    expect(await read("olga", "hours")).toEqual([
      [id(40), 8],
      ["none", 8],
    ]);
    expect(await read("olga", "stepDays")).toEqual([
      ["Kalkulation prüfen", 10],
    ]);
  });

  it("are only about the projects somebody may read", async () => {
    expect(await read("preis", "revenue")).toContainEqual(["billed", 1_000_00]);
    expect(await read("preis", "hours")).toEqual([[id(40), 8]]);
    expect(JSON.stringify((await ask("preis")).body)).not.toContain("Garage");
  });

  it("are never about another company", async () => {
    expect(await read(["hanna", HOLZ], "revenue")).toContainEqual([
      "billed",
      300_000_00,
    ]);
    const { body } = await ask(["hanna", HOLZ]);
    expect(JSON.stringify(body)).not.toMatch(/Karl|Garage|Team Muster/);
    expect(JSON.stringify((await ask("olga")).body)).not.toContain("Stall");
  });

  it("are for who manages prices, and only while the function is on", async () => {
    for (const who of ["otto", "mario", "karl", "fremd"] satisfies Who[]) {
      expect((await ask(who)).status, who).toBe(403);
    }
    await world.setSwitches({});
    expect((await ask("olga")).status).toBe(404);
  });

  it("leave out what the company does not use", async () => {
    await world.setSwitches({ evaluation: true });
    expect(await read("olga", "hours")).toBeUndefined();
    expect(await read("olga", "revenue")).toEqual([]);
  });

  it("stand next to those of an earlier time", async () => {
    const query = "?from=2027-01-01&to=2027-12-31&compare=before";
    expect(await read("olga", "revenue", query)).toContainEqual([
      "billed",
      0,
      21_000_00,
    ]);
    expect((await ask("olga", `${YEAR}&compare=x`)).status).toBe(400);
  });
});
