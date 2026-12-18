import { describe, it, expect } from "vitest";
import { stepDeleteError, stepDeleteQuestion } from "../stepDelete";

describe("stepDeleteQuestion", () => {
  it("names the step and says that its chat and files go too", () => {
    const question = stepDeleteQuestion("  Montage Dach ", false);
    expect(question).toContain("Schritt „Montage Dach“ wirklich löschen?");
    expect(question).toContain("Nachrichten und Dateien");
    expect(question).not.toContain("aktuelle Schritt");
  });

  it("warns when it is the current step", () => {
    expect(stepDeleteQuestion("Montage", true)).toContain(
      "Das ist der aktuelle Schritt",
    );
  });

  it("without a title", () => {
    expect(stepDeleteQuestion("  ", false)).toContain(
      "Diesen Schritt wirklich löschen?",
    );
    expect(stepDeleteQuestion(null, false)).toContain(
      "Diesen Schritt wirklich löschen?",
    );
  });
});

describe("stepDeleteError", () => {
  it("passes on the server's reason", () => {
    expect(stepDeleteError({ data: { error: "Keine Rechte." } })).toBe(
      "Keine Rechte.",
    );
  });

  it("a general hint otherwise", () => {
    const hint = "Der Schritt konnte nicht gelöscht werden.";
    expect(stepDeleteError({ data: { error: "Not found" } })).toContain(hint);
    expect(stepDeleteError({ status: "FETCH_ERROR" })).toContain(hint);
    expect(stepDeleteError(null)).toContain(hint);
  });
});
