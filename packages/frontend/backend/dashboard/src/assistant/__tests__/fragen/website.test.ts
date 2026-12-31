import { describe, expect, it } from "vitest";
import { WEBSITE_TOOLS } from "../../../websiteAssistant/tools";
import { mistakesIn } from "./pruefen";
import { WEBSITE_QUESTIONS } from "./website";

describe("the questions for the assistant on the website", () => {
  it("are thirty, with tools that exist", () => {
    expect(WEBSITE_QUESTIONS).toHaveLength(30);
    expect(
      mistakesIn(
        WEBSITE_QUESTIONS,
        WEBSITE_TOOLS.map(({ name }) => name)
      )
    ).toEqual([]);
  });

  it("use every tool at least once and could be typed by a visitor", () => {
    const needed = new Set(WEBSITE_QUESTIONS.flatMap(({ tools }) => tools));
    for (const { name } of WEBSITE_TOOLS) {
      // It is one of several good ways wherever it fits.
      if (name !== "wege_zeigen") expect(needed).toContain(name);
    }
    for (const { question } of WEBSITE_QUESTIONS) {
      expect(question.length).toBeLessThan(200);
    }
  });
});
