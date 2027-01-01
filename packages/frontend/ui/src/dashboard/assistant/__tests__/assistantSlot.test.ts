import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

// On the overview the card stands inside the page. A page without the place
// has no assistant at all, and nothing says so.
describe("the place of the assistant on the overview", () => {
  it("is on the page of the office", () => {
    expect(source("submits/detail/SubmitOverview.tsx")).toContain(
      "<AssistantSlot"
    );
  });

  it("is on both pages for customers", () => {
    expect(source("portal/customer/parts.tsx")).toContain("<AssistantSlot");
    for (const page of ["CustomerStart", "CustomerProgressPage"]) {
      expect(source(`portal/customer/${page}.tsx`)).toContain(
        "<CustomerColumns"
      );
    }
  });
});
