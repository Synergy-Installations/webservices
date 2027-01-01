import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import type { Process } from "@com.synergy/frontend-backend-dashboard/processes/process";
import {
  processForService,
  SMALL_PROCESSES,
} from "@com.synergy/frontend-backend-dashboard/processes/shipped";
import {
  SHIPPED_KEYS,
  shippedService,
  startServices,
} from "@com.synergy/frontend-backend-dashboard/services/shipped";
import { createWorld, mails, type World } from "./dailyWorld";
import { inDays, Processes } from "./processWorld";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 60_000 });

const API = "../../../app/[locale]/api/dashboard";
const setupRoute = () => import(`${API}/settings/setup/[part]/route`);
const manualRoute = () => import(`${API}/submits/manual/route`);
const runRoute = () => import(`${API}/submits/[id]/processes/[runId]/route`);

let world: World;
let p: Processes;
beforeAll(async () => {
  world = await createWorld();
  p = new Processes(world);
  await import("@com.synergy/frontend-backend-dashboard/processes/hourly");
}, 120_000);
beforeEach(async () => {
  await world.reset();
  await world.setSwitches({
    processes: true,
    services: true,
    customerRequests: true,
    offers: true,
    allTasks: true,
    stepTasks: true,
    manualSubmit: true,
  });
});

/** As the page saves it. */
async function save(part: string, value: object) {
  const params = { part };
  const { body } = await world.call("olga", await setupRoute(), params);
  const answer = await world.call("olga", await setupRoute(), params, {
    method: "PUT",
    body: { value, version: body.data.version },
  });
  expect([answer.status, answer.body.error]).toEqual([200, undefined]);
}

/** Somebody has looked at it, agreed to what customers get, switched it on. */
const agreed = (blocks: readonly Block[]): Block[] =>
  JSON.parse(
    JSON.stringify(blocks).replaceAll('"confirmed":false', '"confirmed":true')
  );
const switchedOn = (process: Process): Process => ({
  ...process,
  isOn: true,
  isDraft: false,
  blocks: agreed(process.blocks),
});

const KEY = SHIPPED_KEYS.find((key) => /wallbox/i.test(key))!;

const newProject = async (): Promise<string> => {
  const { status, body } = await world.call(
    "olga",
    await manualRoute(),
    {},
    {
      body: {
        firstName: "Berta",
        lastName: "Beispiel",
        email: "berta@example.com",
        source: "phone",
        serviceKeys: [KEY],
      },
    }
  );
  expect([status, body.error]).toEqual([201, undefined]);
  return body.data._id;
};
const mailsToHer = () => mails.filter(({ to }) => to === "berta@example.com");

describe("the shipped process of a service", () => {
  it("goes from the questionnaire to the handover", async () => {
    const service = { ...shippedService(KEY), isOn: true };
    await save("services", { services: [...startServices(), service] });
    await save("processes", {
      isPaused: false,
      processes: [switchedOn(processForService(service))],
    });
    const submitId = await newProject();
    const at = () => p.runs()[0];
    const click = async (deed: string) =>
      world.call(
        "olga",
        await runRoute(),
        { id: submitId, runId: String(p.run()._id) },
        { body: { do: deed } }
      );

    // What the service needs is asked for, once.
    expect(at()).toMatchObject({ state: "waiting", at: "warten-auf-kunde" });
    expect(world.list("ProjectRequest").length).toBeGreaterThan(0);
    expect(mailsToHer().length).toBeGreaterThan(0);

    // Nobody answers: first a task, then it goes on without.
    await p.hourly(inDays(9));
    expect(at().at).toBe("noch-einmal-warten");
    expect(p.tasks()).toEqual(["Beim Kunden anrufen: Es fehlen noch Angaben"]);
    await p.hourly(inDays(24));
    expect(at()).toMatchObject({ state: "waiting", at: "freigabe" });
    expect(world.list("Offer")).toMatchObject([{ sentTo: null, release: { state: "draft" } }]);

    // Only a person lets it past here, and the offer goes out by hand.
    expect((await click("skip")).status).toBe(400);
    expect((await click("yes")).status).toBe(200);
    expect(at().at).toBe("warten-auf-antwort");
    await p.happens("offerAccepted", { offerId: "a" }, { submitId });

    // No day is free in this calendar: it stands still and says so.
    expect(at()).toMatchObject({
      state: "stuck",
      at: "termin",
      note: "Im Kalender ist gerade kein Tag frei.",
    });
    expect((await click("skip")).status).toBe(200);
    expect(at().at).toBe("warten-auf-termin");
    await p.happens("bookingCreated", { bookingId: "a" }, { submitId });
    expect(at().at).toBe("nach-der-montage");
    await p.hourly(inDays(130));
    expect(at().state).toBe("done");
    expect(p.tasks()).toContain(
      "Übergabe machen: Fotos, Unterlagen und Abnahme"
    );
  });
});

describe("what comes along", () => {
  it("can be saved as it is, switched off, and switched on after a look", async () => {
    const service = { ...shippedService(KEY), isOn: true };
    await save("services", { services: [...startServices(), service] });
    const all = [processForService(service), ...SMALL_PROCESSES];
    expect(all.map(({ isOn, isDraft }) => [isOn, isDraft])).toEqual(
      all.map(() => [false, true])
    );
    await save("processes", { isPaused: false, processes: all });
    await save("processes", {
      isPaused: false,
      processes: all.map(switchedOn),
    });
  });
});
