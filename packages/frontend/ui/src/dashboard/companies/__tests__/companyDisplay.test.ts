import { describe, expect, it } from "vitest";
import { suggestSlug } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import type { ListedCompany } from "@com.synergy/frontend-backend-dashboard/api/companies";
import {
  findCompanies,
  lastActive,
  numbersOf,
  planText,
} from "../../operator/companies/companyDisplay";
import { findPeople, personName } from "../../settings/people/personDisplay";
import { settingsProblem } from "../../settings/settingsProblem";
import { companyLabel } from "../useCompanyName";

const company = (over: Partial<ListedCompany> = {}): ListedCompany => ({
  id: "1",
  name: "Holz Müller",
  kind: "subcontractor",
  state: "active",
  slug: "holz-mueller",
  domains: [],
  createdAt: null,
  people: 3,
  projects: 1200,
  storage: 2_400_000,
  lastActiveAt: null,
  plan: null,
  withoutPlan: null,
  ...over,
});

describe("the list of the operator", () => {
  it("finds by name, address, kind, state and subscription", () => {
    const companies = [
      company(),
      company({
        id: "2",
        name: "Dach GmbH",
        kind: "business",
        slug: "dach",
        state: "readOnly",
        plan: "Groß",
      }),
    ];
    const found = (search: string) =>
      findCompanies(companies, search).map(({ id }) => id);
    expect(found("")).toEqual(["1", "2"]);
    expect(found("MÜLLER subfirma")).toEqual(["1"]);
    expect(found("nur lesen")).toEqual(["2"]);
    expect(found("groß")).toEqual(["2"]);
    expect(found("müller dach")).toEqual([]);
  });

  it("shows counts in words", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    expect(numbersOf(company(), now).map(({ value }) => value)).toEqual([
      "keines",
      "3",
      (1200).toLocaleString("de-AT"),
      "2,4 MB",
      "noch nie",
    ]);
    const withoutPlan = {
      lockAt: "2027-01-24T10:00:00Z",
      isLocked: false,
      extraTimeUntil: null,
    };
    expect(planText(company({ withoutPlan }))).toBe(
      "keines, geht noch bis 24.01.2027"
    );
    expect(
      planText(company({ withoutPlan: { ...withoutPlan, isLocked: true } }))
    ).toBe("keines, seit 24.01.2027 nur lesen");
    expect(lastActive("2027-01-10T00:30:00Z", now)).toBe("heute");
    expect(lastActive("2027-01-09T12:00:00Z", now)).toBe("gestern");
    expect(lastActive("2026-12-12T12:00:00Z", now)).toBe("12.12.2026");
  });

  it.each([
    ["Holz Müller GmbH & Co KG", "holz-mueller"],
    ["Élan Groß", "elan-gross"],
    ["Dashboard", ""],
    ["AB", ""],
  ])("suggests for „%s“ the slug „%s“", (name, slug) => {
    expect(suggestSlug(name)).toBe(slug);
  });
});

describe("people", () => {
  const eva = {
    firstName: "Eva",
    lastName: "Muster",
    emailAddress: "eva@holz.example",
  };
  const unnamed = {
    firstName: null,
    lastName: null,
    emailAddress: "karl@holz.example",
  };
  it("have a name or their address, and are found by both", () => {
    expect([eva, unnamed].map(personName)).toEqual([
      "Eva Muster",
      "karl@holz.example",
    ]);
    expect(findPeople([eva, unnamed], "muster EVA")).toEqual([eva]);
    expect(findPeople([eva, unnamed], "holz")).toHaveLength(2);
  });
});

describe("answers of the server", () => {
  it("whole sentences are shown, codes are not", () => {
    const said = (status: number, data: object) =>
      settingsProblem({ status, data }, "Geht nicht.").message;
    expect(said(409, { error: "Es ist kein Platz mehr.", code: "X" })).toBe(
      "Es ist kein Platz mehr."
    );
    expect(said(404, { error: "Not found" })).toBe("Geht nicht.");
    expect(
      settingsProblem({
        status: 409,
        data: { error: "Nicht gespeichert.", fields: { slug: "Vergeben." } },
      }).fields
    ).toEqual({ slug: "Vergeben." });
  });
});

describe("companyLabel", () => {
  it("keeps the wording of SYNERGIE", () => {
    const operator = { id: "synergie", name: "SYNERGIE Montagen" };
    expect(companyLabel(operator)).toBe("SYNERGIE");
    expect(companyLabel(null)).toBe("SYNERGIE");
    expect(companyLabel(operator, "Synergie")).toBe("Synergie");
    expect(companyLabel({ id: "1", name: "Holz" })).toBe("Holz");
  });
});
