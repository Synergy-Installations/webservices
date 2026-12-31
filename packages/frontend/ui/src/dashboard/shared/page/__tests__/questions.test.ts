import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const DASHBOARD = join(__dirname, "../../..");

const sources = readdirSync(DASHBOARD, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes("__tests__"))
  .map((file) => ({
    file: relative(DASHBOARD, join(DASHBOARD, file)),
    text: readFileSync(join(DASHBOARD, file), "utf8"),
  }));

const filesWith = (pattern: RegExp) =>
  sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file);

describe("questions and windows of the dashboard", () => {
  it("ask in the page, not in a window of the browser", () => {
    expect(sources.length).toBeGreaterThan(300);
    expect(filesWith(/window\.(confirm|alert)\(/)).toEqual([]);
  });

  // A dialog of its own forgets the keyboard: use <ModalDialog>.
  it("open windows with the shared part", () => {
    expect(filesWith(/<dialog\b/)).toEqual(["shared/page/ModalDialog.tsx"]);
    expect(filesWith(/fixed inset-0|aria-modal|role="dialog"/)).toEqual([
      // No window over the page but a part of it: closed, it keeps what was
      // typed, and next to it the page stays usable.
      "assistant/AssistantProvider.tsx",
    ]);
  });
});
