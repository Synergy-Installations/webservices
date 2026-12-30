import { beforeEach, describe, expect, it, vi } from "vitest";

const SUBMIT = "0123456789abcdef01234567";
const STEP = "111111111111111111111111";
const ITEM = "222222222222222222222222";
const OLD = "333333333333333333333333";
const PATH = `/user-upload/dashboard/${SUBMIT}/synergy-upload-1-foto.jpg`;
const photo = { name: "foto.jpg", filePath: PATH };

const { state } = vi.hoisted(() => ({
  state: {
    role: "office" as string,
    mayRead: true,
    seesTasks: true,
    isOn: true,
    step: null as any,
    services: [] as any[],
    papers: [] as any[],
    folder: null as any,
  },
}));

vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: {},
}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/access", async (load) => ({
  ...(await load<object>()),
  canReadContent: async () => state.mayRead,
  canReadSubmit: async () => state.mayRead,
  canSeeStepTasks: (_ctx: unknown, _step: unknown, isCustomer: boolean) =>
    state.seesTasks && !isCustomer,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/step", () => ({
  default: {
    findOne: (filter: any) => ({
      lean: async () => (filter._id === STEP ? state.step : null),
    }),
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/orders/workStore", () => ({
  readExtraServices: async () => state.services,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/documents/paperStore", () => ({
  readPapers: async () => state.papers,
  readHandover: async () => state.folder,
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/documents/projectFileStore",
  () => ({ readProjectFiles: async () => [photo] })
);
vi.mock("../../../app/[locale]/api/dashboard/_projectFiles", () => ({
  // This member of the office sees no files of the Anfrage.
  filesForUser: async () => [],
}));
vi.mock("../../../app/[locale]/api/dashboard/_order", () => ({
  roleIn: async () => state.role,
}));
vi.mock("../../../app/[locale]/api/dashboard/_features", () => ({
  requireFeature: async () =>
    state.isOn ? null : new Response(null, { status: 403 }),
}));

import {
  findOrderFile,
  refusePhotoUpload,
} from "../../../app/[locale]/api/dashboard/_orderFiles";

const gate = {
  ctx: {},
  submit: {},
  submitId: SUBMIT,
  getEmailAddresses: async () => [],
} as unknown as Parameters<typeof findOrderFile>[0];

const paper = (_id: string, release: string, version: number) => ({
  _id,
  submitId: SUBMIT,
  kind: "workInstruction",
  values: {},
  photos: [{ file: photo, caption: "", section: "photos" }],
  questions: [],
  revision: 1,
  release: { state: release, version, releasedAt: "2026-12-01T00:00:00Z" },
});

beforeEach(() => {
  Object.assign(state, {
    role: "office",
    mayRead: true,
    seesTasks: true,
    isOn: true,
    step: { tasks: [{ photos: [photo] }] },
    services: [{ _id: ITEM, photos: [photo], sharedAt: null }],
    papers: [paper(ITEM, "draft", 2), paper(OLD, "released", 1)],
    folder: {
      items: [{ filePath: PATH, group: "photos" }],
      release: { state: "draft", version: 1 },
    },
  });
});

describe("findOrderFile", () => {
  const as = async (role: string, kind: any, itemId = ITEM) => {
    state.role = role;
    return !!(await findOrderFile(gate, kind, itemId, PATH));
  };

  it("opens photos of tasks for whoever sees the tasks, not for customers", async () => {
    expect(await as("office", "task", STEP)).toBe(true);
    expect(await as("guest", "task", STEP)).toBe(true);
    expect(await as("customer", "task", STEP)).toBe(false);
    state.seesTasks = false;
    expect(await as("crew", "task", STEP)).toBe(false);
  });

  it("opens photos of extra work for the customer only once it is shared", async () => {
    expect(await as("crew", "extra")).toBe(true);
    expect(await as("guest", "extra")).toBe(false);
    expect(await as("customer", "extra")).toBe(false);
    state.services[0].sharedAt = "2026-12-01T00:00:00Z";
    expect(await as("customer", "extra")).toBe(true);
  });

  it("opens photos of papers for Monteure only once released", async () => {
    expect(await as("office", "paper")).toBe(true);
    expect(await as("crew", "paper")).toBe(false);
    expect(await as("crew", "paper", OLD)).toBe(true);
    expect(await as("customer", "paper", OLD)).toBe(false);
  });

  it("opens the Abschlussmappe for the customer only after the release", async () => {
    expect(await as("customer", "handover")).toBe(false);
    state.folder.release.state = "released";
    expect(await as("customer", "handover")).toBe(true);
    expect(await as("crew", "handover")).toBe(false);
    expect(await as("guest", "handover")).toBe(false);
  });

  it("does not open files through the folder that somebody may not see", async () => {
    expect(await as("office", "handover")).toBe(false);
  });

  it("knows only files that really hang there", async () => {
    expect(
      await findOrderFile(gate, "extra", ITEM, `${PATH}.other.jpg`)
    ).toBeNull();
    expect(await as("office", "extra", OLD)).toBe(false);
  });
});

describe("refusePhotoUpload", () => {
  const image = { contentType: "image/jpeg" };
  const status = async (...args: any[]) =>
    ((await (refusePhotoUpload as any)(gate, ...args)) as Response | null)
      ?.status ?? 200;

  it("lets Monteure upload photos of their work, customers and guests not", async () => {
    state.role = "crew";
    expect(await status("work", image)).toBe(200);
    state.role = "customer";
    expect(await status("work", image)).toBe(403);
    state.role = "guest";
    expect(await status("work", image)).toBe(403);
  });

  it("asks who sees the tasks of the step", async () => {
    state.role = "guest";
    expect(await status("task", { ...image, stepId: STEP })).toBe(200);
    state.seesTasks = false;
    expect(await status("task", { ...image, stepId: STEP })).toBe(404);
    expect(await status("task", image)).toBe(400);
  });

  it("takes nothing but photos, and nothing while switched off", async () => {
    expect(await status("work", { contentType: "application/pdf" })).toBe(400);
    expect(await status("work", {})).toBe(400);
    state.isOn = false;
    expect(await status("work", image)).toBe(403);
  });
});
