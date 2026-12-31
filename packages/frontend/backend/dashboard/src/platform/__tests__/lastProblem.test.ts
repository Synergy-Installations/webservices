import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  lastPage,
  lastProblem,
  notePage,
  noteProblem,
  withoutIds,
} from "../lastProblem";

const NOW = new Date("2027-01-04T10:00:00Z");

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("what goes along with a question", () => {
  it("is an address without ids and without what somebody searched for", () => {
    expect(
      withoutIds("dashboard/submits/64b000000000000000000001/steps?q=Huber#x")
    ).toBe("dashboard/submits/…/steps");
    expect(withoutIds("dashboard/contacts/maria@example.com")).toBe(
      "dashboard/contacts/…"
    );
  });

  it("is a code, never a sentence of the answer", () => {
    noteProblem(
      { method: "PUT", url: "dashboard/offers/64b000000000000000000001" },
      { status: 409, data: { error: "Das Angebot für Huber ist gesendet." } },
      NOW
    );
    expect(lastProblem(NOW)).toBe("409 PUT dashboard/offers/…");
    noteProblem(
      { url: "dashboard/me" },
      { status: 403, data: { code: "COMPANY_CLOSED" } },
      NOW
    );
    expect(lastProblem(NOW)).toBe("403 COMPANY_CLOSED GET dashboard/me");
  });

  it("does not remember what is no error, nor something old", () => {
    noteProblem({ url: "dashboard/me" }, { status: 401 }, NOW);
    expect(lastProblem(NOW)).toBe("");
    noteProblem({ url: "dashboard/me" }, { status: "FETCH_ERROR" }, NOW);
    expect(lastProblem(NOW)).toBe("FETCH_ERROR GET dashboard/me");
    expect(lastProblem(new Date(NOW.getTime() + 31 * 60_000))).toBe("");
  });

  it("is the page before „Hilfe“", () => {
    notePage("/dashboard/angebote");
    notePage("/dashboard/hilfe/frage");
    expect(lastPage()).toBe("/dashboard/angebote");
  });

  it("nothing breaks where the browser keeps nothing", () => {
    vi.stubGlobal("window", {
      get sessionStorage() {
        throw new Error("not allowed");
      },
    });
    notePage("/dashboard/angebote");
    expect(lastPage()).toBe("");
    expect(lastProblem(NOW)).toBe("");
  });
});
