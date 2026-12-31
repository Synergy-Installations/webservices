import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COLOR_FIELDS,
  colorProblem,
  contrastToWhite,
  darkEnough,
  LOOK_VARIABLES,
  lookVariables,
  parseColors,
  readColor,
} from "../look";

describe("colours of a company", () => {
  it("reads what people type", () => {
    expect(readColor("#1A5F7A")).toBe("#1a5f7a");
    expect(readColor(" 1a5f7a ")).toBe("#1a5f7a");
    expect(readColor("#abc")).toBe("#aabbcc");
    for (const wrong of ["", "blau", "#12", "#12345g", null, 5]) {
      expect(readColor(wrong)).toBeNull();
    }
  });

  it("knows how readable white text is on it", () => {
    expect(contrastToWhite("#ffffff")).toBeCloseTo(1);
    expect(contrastToWhite("#000000")).toBeCloseTo(21);
    // By the calculator of WebAIM: 4.54.
    expect(contrastToWhite("#767676")).toBeCloseTo(4.54, 2);
  });

  it("refuses what cannot be read and offers a darker one", () => {
    expect(colorProblem("color", "")).toBeNull();
    expect(colorProblem("color", "#1a5f7a")).toBeNull();
    expect(colorProblem("color", "gelb")?.suggestion).toBeUndefined();
    const problem = colorProblem("color", "#ffd400");
    expect(problem?.message).toContain("weiße Schrift");
    expect(colorProblem("color", problem?.suggestion)).toBeNull();
    // Lines and areas may be lighter than what text stands on.
    expect(colorProblem("accentColor", "#23b9d6")).toBeNull();
    expect(colorProblem("color", "#23b9d6")).not.toBeNull();
    expect(darkEnough("color", "#ffffff")).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("keeps the good one next to a wrong one", () => {
    expect(parseColors({ color: "#1A5F7A", accentColor: "" })).toEqual({
      value: { color: "#1a5f7a", accentColor: "" },
    });
    expect(parseColors({ color: "#fff", accentColor: "#23b9d6" })).toEqual({
      errors: { color: COLOR_FIELDS.color.tooLight },
    });
    expect(parseColors(null)).toEqual({
      value: { color: "", accentColor: "" },
    });
  });
});

describe("what the dashboard gets", () => {
  it("nothing without a choice, so everything stays as it was", () => {
    expect(lookVariables(null)).toEqual({});
    expect(lookVariables({ color: "", accentColor: "" })).toEqual({});
    expect(lookVariables({ color: "red; } body {" })).toEqual({});
  });

  it("the shades of the colour", () => {
    const variables = lookVariables({
      color: "#1a5f7a",
      accentColor: "#ff8800",
    });
    expect(variables["--brand-700"]).toBe("26 95 122");
    expect(variables["--brand-accent"]).toBe("255 136 0");
    expect(Object.keys(variables).sort()).toEqual([...LOOK_VARIABLES].sort());
    for (const value of Object.values(variables)) {
      expect(value).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
    }
  });

  it("Tailwind falls back to the colours from before", () => {
    const config = readFileSync(
      resolve(
        __dirname,
        "../../../../../shared/config-tailwind/tailwind.config.ts"
      ),
      "utf8"
    );
    // The numbers of tailwindcss/colors and of the brand guideline.
    const standards: Record<string, string> = {
      "50": "236 254 255",
      "100": "207 250 254",
      "700": "14 116 144",
      "800": "21 94 117",
      "900": "22 78 99",
      "950": "8 51 68",
      '"accent"': "35 185 214",
    };
    for (const [name, standard] of Object.entries(standards)) {
      expect(config).toContain(`brand(${name}, "${standard}")`);
    }
    expect(LOOK_VARIABLES).toHaveLength(Object.keys(standards).length);
  });
});
