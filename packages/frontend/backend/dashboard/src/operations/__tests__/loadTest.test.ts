import { describe, expect, it } from "vitest";
import Submit from "../../db/models/submit";
import { runAsCompany } from "../../platform/companyContext";
import {
  inventedProject,
  LOAD_COMPANY,
  loadTestRefusal,
  resultsOf,
} from "../loadTest";

const HERE = "http://localhost:3000";

describe("the load test", () => {
  it("runs with dashboard-dev on this computer and nowhere else", () => {
    expect(
      loadTestRefusal({ database: "dashboard-dev", website: HERE })
    ).toBeNull();
    for (const database of [undefined, "", "dashboard", "dashboard-dev2"]) {
      expect(loadTestRefusal({ database, website: HERE })).toMatch(/Only with/);
    }
    for (const website of [
      "https://synergie.cc",
      "http://localhost.example.com",
      "http://name@localhost@synergie.cc",
      "",
    ]) {
      expect(
        loadTestRefusal({ database: "dashboard-dev", website })
      ).not.toBeNull();
    }
  });

  it("invents projects the database takes, each different", async () => {
    const now = new Date("2026-12-31T12:00:00Z");
    const projects = [0, 1, 7, 4999].map((n) => inventedProject(n, now));
    expect(new Set(projects.map(({ title }) => title)).size).toBe(4);
    for (const { steps: _steps, messages: _messages, ...project } of projects) {
      expect(project.emailAddress).toMatch(/@example\.com$/);
      await runAsCompany(LOAD_COMPANY._id, () => {
        const submit = new Submit({ data: {}, members: [], ...project });
        expect(submit.validateSync()).toBeUndefined();
        expect(submit.manual.note).toBe(project.manual.note);
      });
    }
  });

  it("puts the slowest first", () => {
    const times = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect(
      resultsOf([
        { route: "schnell", times: [1], failed: 0 },
        { route: "langsam", times, failed: 2 },
        { route: "nie", times: [], failed: 3 },
      ])
    ).toEqual([
      { route: "langsam", requests: 100, failed: 2, middleMs: 51, slowMs: 96 },
      { route: "schnell", requests: 1, failed: 0, middleMs: 1, slowMs: 1 },
      { route: "nie", requests: 0, failed: 3, middleMs: 0, slowMs: 0 },
    ]);
  });
});
