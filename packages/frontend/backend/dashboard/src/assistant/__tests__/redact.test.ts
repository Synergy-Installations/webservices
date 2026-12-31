import { describe, expect, it } from "vitest";
import { contactDataOf, withoutContactData } from "../redact";

describe("withoutContactData", () => {
  it.each([
    ["Schreib an max.muster@example.at bitte", "Schreib an [E-Mail] bitte"],
    ['{"mail":"a+b@sub.example.com"}', '{"mail":"[E-Mail]"}'],
    ["0664 1234567", "[Telefon]"],
    ["0664/123 45 67", "[Telefon]"],
    ["+43 (0) 664 123 45-67", "[Telefon]"],
    ["0043 664 1234567", "[Telefon]"],
    ["0316 / 12.34.56", "[Telefon]"],
    ["0664 12.12.34", "[Telefon]"],
    ["Büro: 0316 123456-12, danke", "Büro: [Telefon], danke"],
    ["Tel. 664 123 45 67", "Tel. [Telefon]"],
    ['"phone":"664 1234567"', '"phone":"[Telefon]"'],
    [
      "Bin am 03.01.2027 unter 0664 1234567 da",
      "Bin am 03.01.2027 unter [Telefon] da",
    ],
    ["Konto AT61 1904 3002 3457 3201", "Konto [IBAN]"],
    ["at611904300234573201", "[IBAN]"],
    ["GB82 WEST 1234 5698 7654 32", "[IBAN]"],
    ["UID ATU12345678", "UID [UID]"],
    ["DE123456789", "[UID]"],
  ])("takes out: %s", (text, expected) => {
    expect(withoutContactData(text)).toBe(expected);
  });

  it.each([
    "Montage am 03.01.2027 und 04.01.2027, 08:00 bis 16:30",
    "vom 03.01. bis 05.01.27",
    "Telefon am 03.01.2027 um 10:00",
    "2027-01-03T08:00:00.000Z",
    "40 Module zu 1.234,50 €, zusammen 12.345.678,90 €",
    "0,07 € je kWh und 0.0707",
    "id 65f0123456789012345678ab und 650123456789012345678901",
    "0664a234-1234-4123-8123-0123456789ab",
    "IMG_0123456789.jpg und DSC-0012345678.jpg",
    "Hauptstraße 12, 8010 Graz",
    "Artikel SW10 5000 2000 1000",
    "Raster 0 0 0 0 0 0 0 0",
  ])("leaves alone: %s", (text) => {
    expect(withoutContactData(text)).toBe(text);
  });

  it("is quick with long rows of digits", () => {
    const start = Date.now();
    withoutContactData("0664 1 2 3 4 5 6 7 8 9 0 1 2 x ".repeat(5_000));
    expect(Date.now() - start).toBeLessThan(1_000);
  });
});

describe("contactDataOf", () => {
  it("finds what was taken out, each once", () => {
    expect(
      contactDataOf(
        "Anna Muster, 0664 123 45 67 oder +43 1 2345678, am 03.01.2027. " +
          "Mail: anna@example.com, noch einmal: anna@example.com, " +
          "Tel. 664 7654321, UID ATU12345678"
      )
    ).toEqual({
      emails: ["anna@example.com"],
      phones: ["0664 123 45 67", "+43 1 2345678", "664 7654321"],
    });
    expect(contactDataOf("Hauptstraße 12, 8010 Graz")).toEqual({
      emails: [],
      phones: [],
    });
  });
});
