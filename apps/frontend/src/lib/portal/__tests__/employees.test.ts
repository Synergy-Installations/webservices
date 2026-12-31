import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  as,
  asMember,
  call,
  get,
  HOLZ,
  joinCompany,
  openWorld,
  OPERATOR,
  type Person,
  PROJECTS,
  resetWorld,
  switchOn,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.setConfig({ testTimeout: 30_000 });

const load = async () => ({
  me: await import("../../../app/[locale]/api/dashboard/me/route"),
  submits: await import("../../../app/[locale]/api/dashboard/submits/route"),
  submit:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
  projectMe:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/me/route"),
  material:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/material/route"),
  papers:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/papers/route"),
  offers:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/offers/route"),
});
let route: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(resetWorld);

const ON = { materialList: {}, workDocuments: {}, offers: {}, stepTasks: {} };
const letIn = (project: keyof typeof PROJECTS, person: Person) => {
  get("Submit", PROJECTS[project])!.members.push(
    asMember(person, ["read", "write"])
  );
};

describe("employees without a team", () => {
  const asks = async (person: Person, project: keyof typeof PROJECTS) => {
    as(person);
    const params = { id: PROJECTS[project] };
    const status = async (name: "submit" | "material" | "papers" | "offers") =>
      (await call(route[name], params)).status;
    return {
      submit: await status("submit"),
      material: await status("material"),
      papers: await status("papers"),
      offers: await status("offers"),
    };
  };
  const NOTHING = { submit: 403, material: 403, papers: 403, offers: 403 };

  it("see in their projects what a Monteur sees, never prices", async () => {
    await switchOn(HOLZ, ON);
    letIn("holz", "hugo");
    expect(await asks("hugo", "holz")).toEqual({
      submit: 200,
      material: 200,
      papers: 200,
      offers: 403,
    });
    // Only where somebody let them in.
    expect(await asks("hugo", "holzOther")).toEqual(NOTHING);
    // Not a member of Holz: a guest, as before.
    letIn("holz", "karl");
    expect(await asks("karl", "holz")).toEqual({
      submit: 200,
      material: 403,
      papers: 403,
      offers: 403,
    });
  });

  it("nothing changes at SYNERGIE", async () => {
    await switchOn(OPERATOR, { companies: {}, ...ON });
    letIn("operator", "karl");
    expect(await asks("karl", "operator")).toEqual({
      submit: 200,
      material: 403,
      papers: 403,
      offers: 403,
    });
    // Also for somebody who works elsewhere.
    letIn("operator", "hugo");
    expect((await asks("hugo", "operator")).material).toBe(403);
  });

  it("the dashboard knows it, and nobody is taken for a team", async () => {
    await switchOn(HOLZ, ON);
    as("hugo");
    const { body } = await call(route.me);
    expect(body.data).toMatchObject({
      role: "monteur",
      worksHere: true,
      montageTeam: null,
      company: { id: HOLZ },
    });
    // „crew“ knows about the material list, not about prices.
    expect(body.data.features).toHaveProperty("materialList");
    expect(body.data.features).not.toHaveProperty("projectClosing");
    as("karl");
    const guest = (await call(route.me)).body.data;
    expect(guest.role).toBe("customer");
    expect(guest).not.toHaveProperty("worksHere");
  });

  it("whoever left is a guest again", async () => {
    await switchOn(HOLZ, ON);
    letIn("holz", "dirk");
    joinCompany(HOLZ, "dirk", [], false);
    expect((await asks("dirk", "holz")).material).toBe(403);
  });
});

describe("the address of a company", () => {
  const list = async (person: Person, host?: string) => {
    as(person);
    const { body } = await call(route.submits, {}, { host });
    return body.data.map(({ title }: any) => title).sort();
  };
  const elsewhere = async (person: Person, host?: string) => {
    as(person);
    return (await call(route.me, {}, { host })).body.data.elsewhere;
  };

  it("shows only its projects and how many there are elsewhere", async () => {
    letIn("operator", "dirk");
    letIn("holz", "dirk");
    letIn("dach", "dirk");
    const everything = ["Projekt dach", "Projekt holz", "Projekt operator"];
    expect(await list("dirk")).toEqual(everything);
    expect(await elsewhere("dirk")).toBeUndefined();
    for (const host of ["dach.synergie.cc", "portal.dach.example"]) {
      expect(await list("dirk", host)).toEqual(["Projekt dach"]);
      const more = await elsewhere("dirk", host);
      expect(more).toEqual({ count: 2, url: "https://synergie.cc/dashboard" });
      as("dirk");
      const { body } = await call(route.me, {}, { host });
      expect(body.data.guestOf).toEqual([]);
      expect(JSON.stringify(body)).not.toContain("Holz");
    }
  });

  it("says nothing without other projects", async () => {
    expect(await list("kira", "holz.synergie.cc")).toEqual(["Projekt holz"]);
    expect(await elsewhere("kira", "holz.synergie.cc")).toBeUndefined();
    // At the address of a stranger there is nothing, only the number.
    expect(await list("kira", "zaun.synergie.cc")).toEqual([]);
    expect(await elsewhere("kira", "zaun.synergie.cc")).toMatchObject({
      count: 1,
    });
  });
});
