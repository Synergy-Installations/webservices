import { describe, expect, it } from "vitest";
import { assistantLayout, isBottomBusy } from "../assistantLayout";

describe("where the assistant stands", () => {
  const at = (
    page: "overview" | "steps",
    isOpen = false,
    isColumnWide = false
  ) => assistantLayout({ page, isOpen, isColumnWide });

  it("is a card on the overview, and a column where there is room", () => {
    expect(at("overview")).toBe("card");
    expect(at("overview", true)).toBe("window");
    expect(at("overview", false, true)).toBe("column");
    expect(at("overview", true, true)).toBe("column");
  });

  it("is a button elsewhere, whatever the width", () => {
    expect(at("steps")).toBe("button");
    expect(at("steps", false, true)).toBe("button");
    expect(at("steps", true)).toBe("window");
  });

  it("makes room for „Senden“ and „Speichern“", () => {
    expect(isBottomBusy("messages")).toBe(true);
    expect(isBottomBusy("steps")).toBe(true);
    expect(isBottomBusy("submits")).toBe(false);
  });
});
