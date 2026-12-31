import { describe, expect, it } from "vitest";
import {
  hereLabel,
  installedQuantity,
  MATERIAL_STATES,
  MaterialState,
  newOfferLines,
  NEXT_STATE,
  parseListedMaterial,
  parseMaterialStatus,
  whereItIs,
} from "../materialStatus";
import { readAmount, readPastedMaterial } from "../pasteMaterial";

const line = (over: object = {}) => ({
  name: "Muster-Schiene",
  quantity: 12,
  unit: "piece",
  source: "von Hand",
  assumed: false,
  asOf: "2027-01-03",
  ...over,
});

describe("state of the material", () => {
  it("counts what is here", () => {
    const states: MaterialState[] = [
      "open",
      "ordered",
      "delivered",
      "inStore",
      "onSite",
      "atDealer",
      "installed",
    ];
    expect(hereLabel(states.map((state) => ({ state })))).toBe("4 von 7 da");
    expect(hereLabel([])).toBe("0 von 0 da");
  });

  it("the button leads from every state to „Verbaut“", () => {
    for (const start of Object.keys(MATERIAL_STATES) as MaterialState[]) {
      let state: MaterialState | undefined = start;
      for (let n = 0; n < 6 && state !== "installed"; n++) {
        state = state && NEXT_STATE[state];
      }
      expect(state, start).toBe("installed");
    }
  });

  it("says where it is", () => {
    expect(whereItIs({ state: "inStore", dealer: "" })).toBe("Lager");
    expect(whereItIs({ state: "atDealer", dealer: "Muster Handel" })).toBe(
      "abzuholen bei Muster Handel"
    );
    expect(whereItIs({ state: "ordered", dealer: "" })).toBe("wird geliefert");
  });

  it("the closing gets what was really used", () => {
    const planned = { quantity: 12, installed: null };
    expect(installedQuantity({ ...planned, state: "onSite" })).toBeNull();
    expect(installedQuantity({ ...planned, state: "installed" })).toBe(12);
    expect(
      installedQuantity({ quantity: 12, installed: 0, state: "installed" })
    ).toBe(0);
  });

  it("checks what was sent", () => {
    expect(parseMaterialStatus({ state: "weg" })).toHaveProperty("error");
    expect(parseMaterialStatus({ installed: "viel" })).toHaveProperty("error");
    expect(parseMaterialStatus({ installed: "10,5" })).toEqual({
      value: { installed: 10.5 },
    });
    expect(parseMaterialStatus({ installed: "" })).toEqual({
      value: { installed: null },
    });
    // Unknown fields, like a price, never get in.
    expect(parseMaterialStatus({ note: " kurz ", cents: 5 })).toEqual({
      value: { note: "kurz" },
    });
  });

  it("a new line starts open", () => {
    expect(parseListedMaterial(line(), "2027-01-03")).toEqual({
      value: {
        ...line(),
        articleId: null,
        state: "open",
        installed: null,
        dealer: "",
        note: "",
      },
    });
    const typed = parseListedMaterial(
      line({ quantity: "1.200" }),
      "2027-01-03"
    );
    expect("value" in typed && typed.value.quantity).toBe(1200);
    expect(parseListedMaterial(line({ name: "" }), "2027-01-03")).toEqual({
      error: "Bitte eintragen, was gebraucht wird.",
    });
  });

  it("takes lines of an offer only once", () => {
    const offered = [
      { name: "A", source: "Angebot 2027-004" },
      { name: "B", source: "Angebot 2027-004" },
    ];
    expect(newOfferLines([offered[0]], offered)).toEqual([offered[1]]);
    expect(
      newOfferLines([{ name: "A", source: "von Hand" }], offered)
    ).toHaveLength(2);
  });
});

describe("pasted material", () => {
  it("finds the columns by their heading", () => {
    const { lines, problems } = readPastedMaterial(
      [
        "Projekt Muster\t\t\t\t",
        "Menge\tEinheit\tBezeichnung\tLieferant\tBemerkung",
        '12\tStk.\t"Schiene 3/4"""\tMuster Handel\t',
        "",
        "37,5\tm\tSolarkabel 6 mm²\t\tschwarz",
        "\t\t\t\t",
        "1.200\tStück\tSchraube\t\t",
      ].join("\r\n")
    );
    expect(problems).toEqual([]);
    expect(lines).toEqual([
      {
        name: 'Schiene 3/4"',
        quantity: 12,
        unit: "piece",
        dealer: "Muster Handel",
        note: "",
      },
      {
        name: "Solarkabel 6 mm²",
        quantity: 37.5,
        unit: "metre",
        dealer: "",
        note: "schwarz",
      },
      {
        name: "Schraube",
        quantity: 1200,
        unit: "piece",
        dealer: "",
        note: "",
      },
    ]);
  });

  it("guesses the columns without a heading", () => {
    const { lines } = readPastedMaterial(
      "Muster-Modul 440\t18\tStk\nKabel\t50 m\t"
    );
    expect(
      lines.map(({ name, quantity, unit }) => [name, quantity, unit])
    ).toEqual([
      ["Muster-Modul 440", 18, "piece"],
      ["Kabel", 50, "metre"],
    ]);
  });

  it("reads a simple list", () => {
    const { lines, problems } = readPastedMaterial(
      "12 x Modulklemme\n25 m Solarkabel\n3 Dachhaken lang\nEndkappen"
    );
    expect(
      lines.map(({ name, quantity, unit }) => [name, quantity, unit])
    ).toEqual([
      ["Modulklemme", 12, "piece"],
      ["Solarkabel", 25, "metre"],
      ["Dachhaken lang", 3, "piece"],
    ]);
    expect(problems).toEqual([{ text: "Endkappen", reason: "Menge fehlt" }]);
  });

  it("names what it cannot read instead of guessing", () => {
    const { lines, problems } = readPastedMaterial(
      "Artikel;Menge;Einheit\nSchiene;;Stk\nKleber;2;Eimer\n;4;Stk\nHaken;0;Stk"
    );
    expect(lines).toEqual([]);
    expect(problems.map((problem) => problem.reason)).toEqual([
      "Menge fehlt",
      "Einheit „Eimer“ unbekannt",
      "Name fehlt",
      "Menge ist 0",
    ]);
  });

  it("knows numbers as they are written here", () => {
    expect(readAmount("1.200,5")).toBe(1200.5);
    expect(readAmount("3,25")).toBe(3.25);
    expect(readAmount("12.5")).toBe(12.5);
    expect(readAmount("ca. 3")).toBeNull();
    expect(readPastedMaterial("  \n\t\t\n")).toEqual({
      lines: [],
      problems: [],
    });
  });
});
