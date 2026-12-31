import { describe, expect, it } from "vitest";
import { parseSlug, SLUG_LENGTH } from "../../platform/companyRules";
import { mayTryInSample } from "../sampleRules";
import { SAMPLE_STEPS } from "../sampleContent";
import { parseSignUp, slugsFor } from "../signUpRules";
import { isStartOver, startSteps } from "../startSteps";

const FORM = {
  name: "  Zimmerei   Neu ",
  kind: "business",
  street: "Musterweg 3",
  postalCode: "1010",
  city: "Musterstadt",
};

describe("the form", () => {
  it("cleans up what was typed", () => {
    expect(parseSignUp({ ...FORM, uid: "atu 12345678" })).toEqual({
      value: { ...FORM, name: "Zimmerei Neu", uid: "ATU12345678" },
    });
  });

  it("says what is missing, and nothing about fields it does not show", () => {
    const answer = parseSignUp({ iban: "x" });
    expect("errors" in answer && Object.keys(answer.errors).sort()).toEqual([
      "city",
      "kind",
      "name",
      "postalCode",
      "street",
    ]);
  });
});

describe("the address nobody has to think about", () => {
  it("comes from the name, with others if it is taken", () => {
    expect(slugsFor("Zimmerei Neu GmbH", "4711")).toEqual([
      "zimmerei-neu",
      "zimmerei-neu-2",
      "zimmerei-neu-4711",
    ]);
  });

  it("is always a valid one", () => {
    for (const name of [
      "",
      "SYNERGIE",
      "a",
      "日本",
      "x".repeat(90),
      "A-".repeat(30),
    ]) {
      const slugs = slugsFor(name, "4711");
      expect(slugs.length).toBeGreaterThan(0);
      for (const slug of slugs) {
        expect(parseSlug(slug)).toEqual({ value: slug });
        expect(slug.length).toBeLessThanOrEqual(SLUG_LENGTH.max);
      }
    }
  });
});

describe("the sample project", () => {
  it("is for reading and trying, nothing else", () => {
    const at = (part: string) => `/at-AT/api/dashboard/submits/1${part}`;
    expect(mayTryInSample("GET", at("/offers"))).toBe(true);
    expect(mayTryInSample("PUT", at("/steps/2"))).toBe(true);
    for (const part of ["", "/offers", "/invoices", "/invitations", "/booking"])
      expect(mayTryInSample("POST", at(part))).toBe(false);
  });

  it("stands at one step", () => {
    expect(SAMPLE_STEPS.filter(({ isCurrent }) => isCurrent)).toHaveLength(1);
  });
});

it("„So geht’s los“ knows when it is over", () => {
  const list = { done: { look: true, people: false } };
  expect(startSteps(list).map(({ key, isDone }) => [key, isDone])).toEqual([
    ["look", true],
    ["people", false],
  ]);
  expect(isStartOver(list)).toBe(false);
  expect(isStartOver({ done: { look: true, people: true } })).toBe(true);
});
