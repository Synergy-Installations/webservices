import { describe, expect, it } from "vitest";
import { legalBlocks, legalNames, legalPath, parseLegalText } from "../legal";

const TERMS = {
  kind: "terms",
  label: "Jänner 2027",
  validFrom: "2027-01-15",
  changes: "",
  text: "# Allgemeines\nGilt für Firmen.",
};
const errorsOf = (body: unknown) => {
  const parsed = parseLegalText(body);
  return "errors" in parsed ? Object.keys(parsed.errors) : [];
};

describe("a version of a text", () => {
  it("needs a name, a day and something to read", () => {
    expect(parseLegalText(TERMS)).toEqual({
      value: { ...TERMS, services: [], pdf: null },
    });
    expect(errorsOf({ kind: "terms" })).toEqual(["label", "validFrom", "text"]);
    expect(errorsOf({ ...TERMS, kind: "other" })).toEqual(["kind"]);
    expect(errorsOf({ ...TERMS, validFrom: "2027-02-31" })).toEqual([
      "validFrom",
    ]);
  });

  it("takes only a real PDF of a sensible size instead of the text", () => {
    const pdf = (base64: string) => ({
      ...TERMS,
      text: "",
      pdf: { name: "AGB.pdf", base64 },
    });
    const real = Buffer.from("%PDF-1.7 test").toString("base64");
    expect(errorsOf(pdf(real))).toEqual([]);
    expect(errorsOf(pdf(Buffer.from("<html>").toString("base64")))).toContain(
      "pdf"
    );
    expect(errorsOf(pdf(`${real}"><script>`))).toContain("pdf");
    expect(errorsOf(pdf("JVBERi" + "A".repeat(4_100_000)))).toContain("pdf");
  });

  it("wants each service complete, and drops empty lines", () => {
    const services = [
      { name: "Speicher", purpose: "Dateien", place: "EU" },
      { name: "", purpose: " ", place: "" },
    ];
    const parsed = parseLegalText({
      ...TERMS,
      kind: "services",
      text: "wird nicht gebraucht",
      services,
    });
    expect(parsed).toMatchObject({
      value: { text: "", services: [services[0]] },
    });
    expect(errorsOf({ ...TERMS, kind: "services", services: [] })).toEqual([
      "services",
    ]);
    expect(
      errorsOf({ ...TERMS, kind: "services", services: [{ name: "Mail" }] })
    ).toEqual(["services"]);
  });
});

describe("showing a text", () => {
  it("knows headings, paragraphs and lists, and nothing else", () => {
    expect(
      legalBlocks(
        "# Eins\nErste Zeile\nzweite Zeile\n\n## Zwei\nDazu:\n- a\n- b\nDanach <b>x</b>"
      )
    ).toEqual([
      { type: "heading", level: 2, text: "Eins" },
      { type: "paragraph", text: "Erste Zeile\nzweite Zeile" },
      { type: "heading", level: 3, text: "Zwei" },
      { type: "paragraph", text: "Dazu:" },
      { type: "list", items: ["a", "b"] },
      { type: "paragraph", text: "Danach <b>x</b>" },
    ]);
    expect(legalBlocks("  \n\n")).toEqual([]);
  });

  it("has an address for the current and for one version", () => {
    expect(legalPath("terms")).toBe("/bedingungen/agb");
    expect(legalPath("processing", "x1")).toBe(
      "/bedingungen/auftragsverarbeitung?fassung=x1"
    );
    expect(
      legalNames([
        { name: "AGB", label: "1" },
        { name: "Auftragsverarbeitung", label: "2" },
      ])
    ).toBe("AGB (1) und Auftragsverarbeitung (2)");
  });
});
