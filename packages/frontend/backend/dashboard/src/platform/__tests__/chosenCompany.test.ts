import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chosenCompany,
  companyHeaders,
  forgetCompany,
  isChoiceOfOther,
  noteCompanyPerson,
  rememberCompany,
} from "../chosenCompany";

const COMPANY = "2e095aa1010a28f887b4ea98";

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("window", {
    location: { protocol: "https:" },
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    },
  });
  vi.stubGlobal("document", { cookie: "" });
});

afterEach(() => vi.unstubAllGlobals());

describe("the company of this tab", () => {
  it("goes with every request until it is forgotten", () => {
    expect(rememberCompany(COMPANY)).toBe(true);
    expect(companyHeaders()).toEqual({ "x-company": COMPANY });
    forgetCompany();
    expect(chosenCompany()).toBeNull();
    expect(companyHeaders()).toEqual({});
  });

  it("belongs to the person who chose it, not to the next login", () => {
    rememberCompany(COMPANY);
    noteCompanyPerson("anna");
    expect(isChoiceOfOther("anna")).toBe(false);
    expect(isChoiceOfOther("bernd")).toBe(true);
    // Once only: afterwards nobody's choice is left.
    forgetCompany();
    expect(isChoiceOfOther("bernd")).toBe(false);
  });

  it("does not blame anybody if the browser keeps nothing", () => {
    vi.stubGlobal("window", {
      location: { protocol: "https:" },
      get sessionStorage() {
        throw new Error("blocked");
      },
    });
    expect(rememberCompany(COMPANY)).toBe(false);
    noteCompanyPerson("anna");
    expect(isChoiceOfOther("bernd")).toBe(false);
  });
});
