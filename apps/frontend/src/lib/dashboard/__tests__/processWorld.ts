import type { World } from "./dailyWorld";
import { PROJECT } from "./dailyWorld";

/** Shared by the tests of „Abläufe“: processes, runs and their steps. */

type Blocks = object[];

export const taskFor = (id: string, title = `Aufgabe ${id}`) => ({
  id,
  kind: "action",
  action: { kind: "taskFor", title, note: "", personId: "", days: 2 },
});
export const mailTo = (id: string, to = "customer", more: object = {}) => ({
  id,
  kind: "action",
  action: {
    kind: "mail",
    to,
    personId: "",
    subject: `Betreff ${id}`,
    body: "Guten Tag {{kunde.name}}",
    confirmed: true,
    ...more,
  },
});
export const waitFor = (
  id: string,
  events: string[],
  days = 3,
  blocks: Blocks = []
) => ({
  id,
  kind: "wait",
  until: { kind: "event", events },
  late: { days, blocks },
});
export const pauseOf = (id: string, amount: number, unit = "days") => ({
  id,
  kind: "wait",
  until: { kind: "duration", amount, unit },
  late: null,
});
export const approval = (id: string, no: Blocks = [], more: object = {}) => ({
  id,
  kind: "approval",
  text: "Passt das so?",
  to: "office",
  personId: "",
  days: 5,
  no,
  ...more,
});
export const assistant = (id: string, more: object = {}) => ({
  id,
  kind: "assistant",
  instruction: "Sieh nach, was fehlt.",
  allowed: [],
  messages: [],
  result: "text",
  options: [],
  days: 7,
  confirmed: true,
  ...more,
});

export const process = (blocks: Blocks, more: object = {}) => ({
  id: "ablauf",
  name: "Ablauf Muster",
  note: "",
  isOn: true,
  isDraft: false,
  version: 1,
  origin: "",
  trigger: { kind: "event", event: "offerAccepted" },
  conditions: [],
  inputs: [],
  blocks,
  ...more,
});

export const inDays = (days: number): Date =>
  new Date(Date.now() + days * 24 * 60 * 60_000);

export class Processes {
  constructor(private world: World) {}

  async set(
    processes: object[],
    { isPaused = false, company = "synergie" } = {}
  ) {
    const key =
      company === "synergie" ? "setup-processes" : `setup-processes:${company}`;
    this.world.db.of("CompanySetup").set(key, {
      _id: key,
      ...(company === "synergie" ? {} : { tenantId: company }),
      value: { isPaused, processes },
      version: 1,
      updatedAt: new Date(),
    });
    await this.world.forgetCaches();
  }

  /** As if it happened in the dashboard. */
  async happens(
    name: string,
    data: object = {},
    { submitId = PROJECT, company = "synergie" } = {}
  ) {
    const { emitEvent } =
      await import("@com.synergy/frontend-backend-dashboard/platform/events");
    await this.world.in(company, () =>
      emitEvent(name as never, { submitId, byUserId: null, ...data } as never)
    );
  }

  async hourly(now: Date, more: object = {}, company = "synergie") {
    const { runProcesses } =
      await import("@com.synergy/frontend-backend-dashboard/processes/hourly");
    return this.world.in(company, () =>
      runProcesses({ now: () => now, until: Date.now() + 20_000, ...more })
    );
  }

  runs = () =>
    this.world
      .list("ProcessRun")
      .map(({ processId, state, blockId, note, wait, version }) => ({
        processId,
        state,
        at: blockId,
        note,
        waits: wait?.for ?? null,
        version,
      }));
  run = () => this.world.list("ProcessRun")[0];
  /** What was done, in order: „block: state“. */
  steps = () =>
    this.world
      .list("ProcessStep")
      .map(({ blockId, state }) => `${blockId}: ${state}`);
  tasks = () => this.world.list("Task").map(({ title }) => title);
}
