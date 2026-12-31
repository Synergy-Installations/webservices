import { describe, expect, it } from "vitest";
import {
  companyChanges,
  EMPTY_COMPANY,
  formatIban,
  parseCompany,
  readCompany,
} from "../company";

// Invented data; the IBANs are the usual examples from the documentation.
const COMPANY = {
  ...EMPTY_COMPANY,
  name: "Muster Montagen GmbH",
  street: "Musterstraße 1",
  postalCode: "1000",
  city: "Musterstadt",
  email: "buero@example.com",
  web: "www.example.com",
  uid: "ATU12345678",
  iban: "AT611904300234573201",
  bic: "MUSTATWW",
  logo: "/brand/synergie-logo-farbe.svg",
};

describe("parseCompany", () => {
  it("may stay empty", () => {
    expect(parseCompany(null)).toEqual({ value: EMPTY_COMPANY });
    expect(parseCompany({})).toEqual({ value: EMPTY_COMPANY });
  });

  it("tidies up what was typed", () => {
    expect(
      parseCompany({
        ...COMPANY,
        name: "  Muster   Montagen GmbH ",
        iban: "at61 1904 3002 3457 3201",
        uid: "atu 12345678",
        bic: "mustatww",
        somethingElse: "x",
      })
    ).toEqual({ value: COMPANY });
  });

  it.each([
    ["iban", "AT611904300234573202"],
    ["iban", "AT61 1904"],
    ["iban", "DE00000000000000000000"],
    ["bic", "MUST"],
    ["uid", "12345678"],
    ["email", "buero"],
    ["web", "keine adresse"],
    ["logo", "https://example.com/logo.png"],
    ["logo", "/../secret.svg"],
    ["name", "x".repeat(121)],
  ])("refuses %s %s", (field, value) => {
    const result = parseCompany({ ...COMPANY, [field]: value });
    expect(result).toEqual({ errors: { [field]: expect.any(String) } });
  });

  it("takes foreign IBANs", () => {
    expect(
      parseCompany({ ...COMPANY, iban: "DE89370400440532013000" })
    ).toHaveProperty("value");
  });
});

describe("readCompany", () => {
  it("never trusts what is stored", () => {
    expect(readCompany(null)).toEqual(EMPTY_COMPANY);
    expect(
      readCompany({ _id: "company", name: 3, city: "Musterstadt", logo: "x" })
    ).toEqual({ ...EMPTY_COMPANY, city: "Musterstadt" });
  });
});

it("formats an IBAN in groups of four", () => {
  expect(formatIban(COMPANY.iban)).toBe("AT61 1904 3002 3457 3201");
  expect(formatIban("")).toBe("");
});

it("names each field in the Änderungsprotokoll", () => {
  expect(companyChanges(EMPTY_COMPANY, COMPANY)).toContainEqual({
    key: "UID-Nummer",
    before: null,
    after: "ATU12345678",
  });
});
