import { describe, expect, it } from "vitest";
import { withoutContactData } from "../../redact";
import { unmasked } from "../unmask";

const STORED = {
  subject: "Ihr Termin",
  body: "Fragen? 0664 123 45 67",
  parts: [{ text: "Schreiben Sie an buero@example.com" }],
};
/** As Claude reads it. */
const SHOWN = {
  subject: "Ihr Termin",
  body: withoutContactData(STORED.body),
  parts: [{ text: withoutContactData(STORED.parts[0].text) }],
};

describe("a text that comes back from Claude", () => {
  it("has its numbers again where nothing was changed", () => {
    expect(SHOWN.body).not.toContain("0664");
    expect(unmasked({ ...SHOWN, subject: "Neuer Termin" }, STORED)).toEqual({
      value: { ...STORED, subject: "Neuer Termin" },
    });
  });

  it("is refused if a text with a number in it was changed", () => {
    expect(
      unmasked({ ...SHOWN, body: `Hallo! ${SHOWN.body}` }, STORED)
    ).toBeNull();
    expect(unmasked({ body: "Rufen Sie an: [Telefon]" }, STORED)).toBeNull();
  });

  it("stays as it is without such a place, also what is no text", () => {
    const value = { on: true, days: 3, list: ["a", null] };
    expect(unmasked(value, STORED)).toEqual({ value });
  });
});
