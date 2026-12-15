import { describe, expect, it } from "vitest";
import {
  fileKind,
  fileMetaLine,
  fileSizeLabel,
  isViewable,
} from "../assetDisplay";

describe("fileSizeLabel", () => {
  it("uses the unit people know", () => {
    expect(fileSizeLabel(512)).toBe("512 Byte");
    expect(fileSizeLabel(812_000)).toBe("812 KB");
    expect(fileSizeLabel(2_400_000)).toBe("2,4 MB");
    expect(fileSizeLabel(999_700)).toBe("1 MB");
    expect(fileSizeLabel(1_500_000_000)).toBe("1,5 GB");
  });

  it("is empty without a size", () => {
    expect(fileSizeLabel(undefined)).toBe("");
    expect(fileSizeLabel(NaN)).toBe("");
  });
});

describe("fileKind", () => {
  it("goes by the type, and by the ending when there is none", () => {
    expect(fileKind("image/jpeg", "dach.jpg")).toBe("image");
    expect(fileKind("", "Dach.JPG")).toBe("image");
    expect(fileKind("application/pdf", "plan")).toBe("pdf");
    expect(fileKind("text/csv", "liste.csv")).toBe("table");
    expect(fileKind("application/zip", "bilder.zip")).toBe("file");
    expect(fileKind(undefined, undefined)).toBe("file");
  });
});

describe("isViewable", () => {
  it("is true for pictures and PDFs only, never for SVG", () => {
    expect(isViewable("image/png", "a.png")).toBe(true);
    expect(isViewable("application/pdf", "a.pdf")).toBe(true);
    expect(isViewable("image/svg+xml", "a.svg")).toBe(false);
    expect(isViewable("application/msword", "a.doc")).toBe(false);
  });
});

describe("fileMetaLine", () => {
  it("joins who, when and how big", () => {
    expect(
      fileMetaLine({
        firstName: "Anna",
        lastName: "Beispiel",
        createdAt: new Date(2026, 11, 15, 12),
        size: 2_400_000,
      })
    ).toBe("Anna Beispiel · 15. Dezember 2026 · 2,4 MB");
  });

  it("leaves out what is missing", () => {
    expect(fileMetaLine({ size: 34_000 })).toBe("34 KB");
    expect(fileMetaLine({ firstName: " ", createdAt: "kaputt" })).toBe("");
  });
});
