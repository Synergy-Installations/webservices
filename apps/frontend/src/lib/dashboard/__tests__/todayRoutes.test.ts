import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
  oid,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PROJECT,
  type World,
} from "./dailyWorld";

vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api/dashboard/today";
let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const SWITCHES = {
  todayPage: true,
  offers: true,
  projectClosing: true,
  invoiceDrafts: true,
  extraServices: true,
  teamConfirmation: true,
} as const;

const extra = (submitId: string, what: string, more: object = {}) =>
  world.put("ExtraService", {
    submitId: oid(submitId),
    day: "2026-05-04",
    what,
    persons: 1,
    hours: 1,
    state: "open",
    reason: "",
    sharedAt: null,
    confirmed: null,
    createdBy: PEOPLE.mario._id,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...more,
  });
const offer = (submitId: string, more: object = {}) =>
  world.put("Offer", {
    submitId: oid(submitId),
    seriesId: oid(id(90)),
    release: { state: "draft", version: 1, log: [] },
    content: { kind: "offer", lines: [{ id: "l1" }] },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...more,
  });
const booking = (
  submitId: string,
  status: "pending" | "declined",
  more: object = {}
) =>
  world.put("Booking", {
    inquiryId: oid(submitId),
    teamIds: [oid(id(40))],
    startDate: "2999-05-04",
    endDate: "2999-05-05",
    status: "confirmed",
    customerName: "Karl Kunde",
    teamResponses: [{ teamId: oid(id(40)), status }],
    createdAt: new Date(),
    ...more,
  });

beforeEach(async () => {
  await world.reset();
  await world.setSwitches(SWITCHES);
  await world.setSwitches(SWITCHES, HOLZ);
});

const waiting = async (who: Person | [Person, string]) => {
  const { status, body } = await world.call(
    who,
    await import(`${API}/route`)
  );
  expect(status).toBe(200);
  return body.data.waiting.map(
    ({ kind, detail }: { kind: string; detail: string }) => `${kind}: ${detail}`
  );
};

describe("„Wartet auf Sie“", () => {
  it("each person sees only what waits for them", async () => {
    extra(PROJECT, "Kabel getauscht");
    extra(OTHER_PROJECT, "Kamin versetzt");
    extra(PROJECT, "Dachluke", {
      state: "returned",
      reason: "Foto fehlt",
    });
    extra(HOLZ_PROJECT, "Balken gehobelt", { tenantId: HOLZ });
    offer(PROJECT);
    offer(HOLZ_PROJECT, { tenantId: HOLZ });
    world.put("Invoice", {
      submitId: oid(OTHER_PROJECT),
      release: { state: "draft", version: 1, log: [] },
      content: { kind: "final", lines: [] },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    booking(PROJECT, "pending");
    booking(OTHER_PROJECT, "declined", { teamIds: [oid(id(41))] });

    expect((await waiting("olga")).sort()).toEqual([
      "extraCheck: Kabel getauscht",
      "extraCheck: Kamin versetzt",
      "invoiceRelease: Schlussrechnung (Entwurf)",
      "offerRelease: Angebot (Entwurf)",
      "teamDeclined: 04.05.2999 bis 05.05.2999",
    ]);
    // Reads every Anfrage, but may write in none of these.
    expect(await waiting("otto")).toEqual([]);
    expect(await waiting("petra")).toEqual(["extraCheck: Kamin versetzt"]);
    expect(await waiting("mario")).toEqual([
      "teamAnswer: 04.05.2999 bis 05.05.2999",
      "extraReturned: Foto fehlt",
    ]);
    expect(await waiting("karl")).toEqual([]);
    expect(await waiting(["hanna", HOLZ])).toEqual([
      "extraCheck: Balken gehobelt",
      "offerRelease: Angebot (Entwurf)",
    ]);
  });

  it("nothing of a function that is off", async () => {
    offer(PROJECT);
    extra(PROJECT, "Kabel getauscht");
    await world.setSwitches({ todayPage: true });
    expect(await waiting("olga")).toEqual([]);
    await world.setSwitches({});
    const answer = await world.call("olga", await import(`${API}/route`));
    expect(answer.status).toBe(404);
  });
});

describe("„Lange nichts passiert“", () => {
  const quiet = async (who: Person | [Person, string]) =>
    world.call(who, await import(`${API}/quiet/route`));

  beforeEach(() => {
    for (const project of [PROJECT, OTHER_PROJECT, HOLZ_PROJECT]) {
      Object.assign(world.get("Submit", project)!, {
        createdAt: new Date("2025-01-01"),
        updatedAt: new Date("2025-01-02"),
      });
    }
  });

  it("is for the office, and only about what they may read", async () => {
    const paths = async (who: Person | [Person, string]) =>
      (await quiet(who)).body.data.projects.map(
        ({ path }: { path: string }) => path.split("/").at(-1)
      );
    expect((await paths("otto")).sort()).toEqual([PROJECT, OTHER_PROJECT]);
    expect(await paths("petra")).toEqual([OTHER_PROJECT]);
    expect(await paths(["hanna", HOLZ])).toEqual([HOLZ_PROJECT]);
    expect((await quiet("mario")).status).toBe(403);
    expect((await quiet("karl")).status).toBe(403);
  });
});
