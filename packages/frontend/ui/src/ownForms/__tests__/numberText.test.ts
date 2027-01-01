import { describe, expect, it } from "vitest";
import { numberText } from "../fields";

describe("the number field of a questionnaire", () => {
  it("leaves alone what somebody types, letter by letter", () => {
    for (const typed of ["1", "1.", "1.2", "1.25", "1.250", "1,5", "ca. 3"]) {
      expect(numberText(typed, "de")).toBe(typed);
      expect(numberText(typed, "en")).toBe(typed);
    }
  });

  it("writes the number of the slider in the language of the form", () => {
    expect(numberText(2.5, "de")).toBe("2,5");
    expect(numberText(2.5, "en")).toBe("2.5");
    expect(numberText(undefined, "de")).toBe("");
  });
});
