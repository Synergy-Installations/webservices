import { describe, expect, it } from "vitest";
import { FEATURE_KEYS, type FeatureKey } from "../../platform/features";
import { SAVED_ANSWERS } from "../answers";
import {
  chapterAbout,
  chaptersFor,
  filled,
  isPage,
  stepsOf,
  TOUR_CHAPTERS,
  type TourKind,
  type TourProject,
  type TourViewer,
} from "../chapters";

const SAMPLE: TourProject = { id: "p1", stepId: "s1", isSample: true };
const OWN: TourProject = { id: "p2", stepId: null, isSample: false };
const viewer = (kind: TourKind, over: Partial<TourViewer> = {}) => ({
  kind,
  hasAssistant: true,
  hasJobs: kind === "guest",
  canSeePrices: kind === "admin",
  canManageOffers: kind === "admin",
  canViewCalendar: kind !== "customer" && kind !== "guest",
  ...over,
});
const on = () => true;
const off = () => false;
const only =
  (...features: FeatureKey[]) =>
  (feature: FeatureKey) =>
    features.includes(feature);
const keys = (...args: Parameters<typeof chaptersFor>) =>
  chaptersFor(...args).map(({ key }) => key);

describe("the chapters", () => {
  it("have keys that can be stored, each once", () => {
    const all = TOUR_CHAPTERS.map(({ key }) => key);
    expect(new Set(all).size).toBe(all.length);
    for (const { key, steps } of TOUR_CHAPTERS) {
      const own = steps.map((step) => step.key);
      expect(new Set(own).size, key).toBe(own.length);
      expect(steps.length, key).toBeGreaterThan(0);
      for (const name of [key, ...own])
        expect(name).toMatch(/^[a-zA-Z]{1,40}$/);
    }
  });

  it("speak short and politely", () => {
    for (const { title, short, steps } of TOUR_CHAPTERS) {
      for (const text of [
        title,
        short,
        ...steps.flatMap((s) => [s.title, s.text]),
      ]) {
        expect(text.length, text).toBeLessThan(290);
        expect(text, text).not.toMatch(/\b(du|dein|deine|dir|dich)\b/);
      }
    }
  });

  it("know functions and stored answers there are", () => {
    for (const { feature, steps } of TOUR_CHAPTERS) {
      for (const entry of [feature, ...steps.map((step) => step.feature)]) {
        if (entry) expect(FEATURE_KEYS).toContain(entry);
      }
      for (const { goal, isInAssistant } of steps) {
        if (goal.by !== "ask") continue;
        expect(isInAssistant).toBe(true);
        expect(SAVED_ANSWERS).toHaveProperty(goal.answer);
      }
    }
  });

  it("always say how a step gets done", () => {
    for (const { key, steps } of TOUR_CHAPTERS) {
      for (const { goal, places, isInAssistant, page } of steps) {
        // Somebody has to be able to find it.
        expect(!!places || !!page || !!isInAssistant, key).toBe(true);
        if (goal.by === "press") expect(places?.length, key).toBe(1);
        if (goal.by === "save")
          expect(goal.what.length, key).toBeGreaterThan(0);
      }
    }
  });
});

describe("who sees which", () => {
  it("the new parts only while they are switched on", () => {
    const base = ["overview", "assistant", "appointment", "messages"];
    expect(keys(viewer("admin"), off, SAMPLE)).toEqual([
      ...base,
      "limits",
      "again",
    ]);
    const isOn = only(
      "customerRequests",
      "services",
      "questionnaires",
      "processes",
      "dataImport"
    );
    expect(keys(viewer("admin"), isOn, SAMPLE)).toEqual([
      "overview",
      "assistant",
      "requests",
      "appointment",
      "messages",
      "services",
      "questionnaires",
      "processes",
      "import",
      "limits",
      "again",
    ]);
    // Setting the company up is for its admins.
    expect(keys(viewer("office"), isOn, SAMPLE)).toEqual([
      "overview",
      "assistant",
      "requests",
      "appointment",
      "messages",
      "limits",
      "again",
    ]);
  });

  it("no offers without the right to them", () => {
    const office = (over: Partial<TourViewer>) =>
      keys(viewer("office", over), only("offers"), SAMPLE);
    expect(office({})).not.toContain("offers");
    expect(office({ canManageOffers: true })).not.toContain("offers");
    expect(office({ canManageOffers: true, canSeePrices: true })).toContain(
      "offers"
    );
  });

  it("nobody is shown an assistant that is switched off", () => {
    for (const kind of ["admin", "office", "crew", "customer"] as const) {
      const quiet = viewer(kind, { hasAssistant: false });
      const project = kind === "admin" || kind === "office" ? SAMPLE : OWN;
      const chapters = chaptersFor(quiet, on, project);
      const steps = chapters.flatMap((chapter) =>
        stepsOf(chapter, quiet, on, project)
      );
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.filter(({ isInAssistant }) => isInAssistant)).toEqual([]);
      expect(chapters.map(({ key }) => key)).not.toContain("limits");
    }
    // The rest of a chapter stays.
    const quiet = viewer("admin", { hasAssistant: false });
    expect(keys(quiet, on, SAMPLE)).toEqual(
      expect.arrayContaining(["overview", "requests", "offers", "import"])
    );
  });

  it("Monteure, Subfirmen and customers have their own, shorter one", () => {
    expect(keys(viewer("crew"), on, OWN)).toEqual([
      "today",
      "crewCalendar",
      "crewProject",
      "crewAssistant",
      "limits",
      "again",
    ]);
    expect(keys(viewer("guest"), on, OWN)).toEqual([
      "jobs",
      "crewProject",
      "crewAssistant",
      "limits",
      "again",
    ]);
    expect(keys(viewer("customer"), on, OWN)).toEqual([
      "customerProject",
      "customerAssistant",
      "again",
    ]);
  });

  it("nothing where there is nothing to show", () => {
    const customer = viewer("customer", { hasAssistant: false });
    expect(keys(customer, on, null)).toEqual([]);
    expect(keys(customer, on, OWN)).toEqual(["customerProject", "again"]);
  });

  it("not what the company has hidden", () => {
    expect(
      keys(viewer("admin"), off, SAMPLE, { hidden: ["messages", "limits"] })
    ).toEqual(["overview", "assistant", "appointment", "again"]);
  });

  it("outside of the office nothing is changed in a real project", () => {
    for (const kind of ["crew", "guest", "customer"] as const) {
      for (const chapter of chaptersFor(viewer(kind), on, OWN)) {
        for (const { goal } of stepsOf(chapter, viewer(kind), on, OWN)) {
          expect(goal.by, `${kind}: ${chapter.key}`).not.toBe("save");
        }
      }
    }
  });
});

describe("addresses", () => {
  it("are filled in, and a step without its address is left out", () => {
    expect(filled("/dashboard/submits/{project}/steps/{step}", SAMPLE)).toBe(
      "/dashboard/submits/p1/steps/s1"
    );
    const [overview] = TOUR_CHAPTERS;
    const steps = (project: TourProject | null) =>
      stepsOf(overview, viewer("admin"), on, project).map(({ key }) => key);
    expect(steps(SAMPLE)).toEqual(["project", "tabs", "step", "task"]);
    expect(steps({ ...SAMPLE, stepId: null })).toEqual([
      "project",
      "tabs",
      "step",
    ]);
    expect(steps(null)).toEqual([]);
  });

  it("match a page with or without what follows", () => {
    expect(isPage("/dashboard/", "/dashboard")).toBe(true);
    expect(isPage("/dashboard?x=1", "/dashboard")).toBe(true);
    expect(isPage("/dashboard/heute", "/dashboard")).toBe(false);
    expect(isPage("/a/chats", "/a/chats*")).toBe(true);
    expect(isPage("/a/chats/1/messages", "/a/chats*")).toBe(true);
    expect(isPage("/a/chatsomething", "/a/chats*")).toBe(false);
    expect(isPage("/a/steps", "/a/steps/*")).toBe(false);
    expect(isPage("/a/steps/", "/a/steps/*")).toBe(false);
    expect(isPage("/a/steps/1/general", "/a/steps/*")).toBe(true);
  });

  it("„Zeig mir diese Seite“ finds the closest chapter", () => {
    const own = chaptersFor(viewer("admin"), on, SAMPLE);
    const about = (path: string) => chapterAbout(path, own)?.key;
    expect(about("/dashboard")).toBe("overview");
    expect(about("/dashboard/submits/p9/steps")).toBe("overview");
    expect(about("/dashboard/einstellungen/ablaeufe")).toBe("processes");
    expect(about("/dashboard/montagekalender/verwaltung")).toBe("appointment");
    expect(about("/dashboard/einstellungen/firma")).toBeUndefined();
  });
});
