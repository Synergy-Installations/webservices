import { describe, expect, it } from "vitest";
import { OPERATOR_SECTIONS } from "../../../operator/sections";
import { PERSONAL_SECTIONS } from "../../../personal/sections";
import { SETTINGS_SECTIONS } from "../../../settings/sections";
import type { Viewer } from "../../viewer";
import { type Section, sectionAt, visibleSections } from "../section";

const CUSTOMER: Viewer = {
  isAdmin: false,
  isOperator: true,
  isMontageAdmin: false,
  canViewMontageCalendar: false,
  canSeePrices: false,
  canManageOffers: false,
  canSeeContacts: false,
  canSearchUsers: false,
  canSignUpTeam: true,
  isWithoutCompany: true,
  hasJobs: false,
};
const OPERATOR: Viewer = { ...CUSTOMER, isAdmin: true, isMontageAdmin: true };
const COMPANY: Viewer = { ...OPERATOR, isOperator: false };
const OFFICE: Viewer = { ...CUSTOMER, canManageOffers: true };
const on = () => true;
const off = () => false;
const keys = (
  sections: readonly Section[],
  viewer: Viewer,
  isOn: () => boolean
) => visibleSections(sections, viewer, isOn).map(({ key }) => key);

describe.each([
  ["Einstellungen", SETTINGS_SECTIONS],
  ["Betreiber", OPERATOR_SECTIONS],
  ["Persönliche Einstellungen", PERSONAL_SECTIONS],
])("%s", (_name, sections) => {
  it("every section has an address of its own and a sentence", () => {
    const all = sections.map(({ key }) => key);
    expect(new Set(all).size).toBe(all.length);
    for (const { key, name, description } of sections) {
      expect(key).toMatch(/^[a-z]+$/);
      expect(name.trim(), key).toBeTruthy();
      expect(description, key).toMatch(/^[^.]+\.$/);
    }
  });
});

describe("while everything is switched off", () => {
  it("the settings have what they had before", () => {
    const before = ["funktionen", "firma", "montagekalender", "claude"];
    expect(keys(SETTINGS_SECTIONS, OPERATOR, off)).toEqual(before);
    expect(keys(SETTINGS_SECTIONS, COMPANY, off)).toEqual(before);
  });

  it("whoever does jobs for others still says when they have time", () => {
    const viewer = { ...COMPANY, hasJobs: true };
    expect(keys(SETTINGS_SECTIONS, viewer, off)).toContain("verfuegbarkeit");
    expect(
      keys(SETTINGS_SECTIONS, { ...viewer, isAdmin: false }, off)
    ).not.toContain("verfuegbarkeit");
  });

  it("there is nothing for the operator and nothing personal", () => {
    expect(keys(OPERATOR_SECTIONS, OPERATOR, off)).toEqual([]);
    expect(keys(PERSONAL_SECTIONS, OPERATOR, off)).toEqual([]);
  });
});

describe("who sees what", () => {
  it.each([
    ["customers", CUSTOMER],
    ["the office", OFFICE],
  ])("%s have no settings of the company", (_who, viewer) => {
    expect(keys(SETTINGS_SECTIONS, viewer, on)).toEqual([]);
    expect(keys(OPERATOR_SECTIONS, viewer, on)).toEqual([]);
    expect(keys(PERSONAL_SECTIONS, viewer, on)).not.toEqual([]);
  });

  it("only admins of SYNERGIE look after the platform", () => {
    expect(keys(OPERATOR_SECTIONS, COMPANY, on)).toEqual([]);
    expect(keys(OPERATOR_SECTIONS, OPERATOR, on)).toContain("firmen");
  });

  it("what other companies need from SYNERGIE is not offered to itself", () => {
    const only = ["adressen", "abo", "support"];
    expect(keys(SETTINGS_SECTIONS, COMPANY, on)).toEqual(
      expect.arrayContaining(only)
    );
    for (const key of only) {
      expect(keys(SETTINGS_SECTIONS, OPERATOR, on)).not.toContain(key);
    }
  });
});

describe("sectionAt", () => {
  const base = "/dashboard/einstellungen";
  const visible = visibleSections(SETTINGS_SECTIONS, OPERATOR, off);
  it.each([
    [base, "funktionen", false],
    [`${base}/`, "funktionen", false],
    [`${base}/firma`, "firma", false],
    [`${base}/firma/logo`, "firma", true],
    // Switched off, and not there at all.
    [`${base}/regeln`, undefined, false],
    [`${base}/regeln/1`, undefined, false],
    [`${base}/nichts`, undefined, false],
  ])("%s", (path, key, isDeeper) => {
    const found = sectionAt(path, base, visible);
    expect(found.section?.key).toBe(key);
    expect(found.isDeeper).toBe(isDeeper);
  });

  it("finds nothing for somebody without sections", () => {
    expect(sectionAt(base, base, [])).toEqual({
      section: null,
      isDeeper: false,
    });
  });
});
