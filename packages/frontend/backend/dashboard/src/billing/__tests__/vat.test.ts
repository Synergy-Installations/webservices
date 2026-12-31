import { describe, expect, it, vi } from "vitest";
import {
  COUNTRIES,
  EU_COUNTRIES,
  parseInvoiceData,
  readUid,
  taxFor,
  uidProblem,
  withTax,
} from "../vat";
import { checkUid } from "../vies";

const SETTINGS = {
  taxPercent: 20,
  reverseChargeNote: "Steuerschuld geht über",
  thirdCountryNote: "Nicht steuerbar",
};
const DATA = {
  company: "Muster GmbH",
  street: "Teststraße 1",
  postalCode: "1234",
  city: "Musterstadt",
  country: "DE",
  uid: "",
  email: "rechnung@example.com",
};

describe("tax", () => {
  it.each([
    ["AT", "none", "domestic", 20, ""],
    ["AT", "valid", "domestic", 20, ""],
    ["DE", "valid", "reverseCharge", 0, SETTINGS.reverseChargeNote],
    ["DE", "invalid", "euWithTax", 20, ""],
    ["DE", "pending", "euWithTax", 20, ""],
    ["DE", "none", "euWithTax", 20, ""],
    ["CH", "none", "thirdCountry", 0, SETTINGS.thirdCountryNote],
  ] as const)("%s, UID %s: %s", (country, uid, kind, percent, note) => {
    expect(taxFor(country, uid, SETTINGS)).toEqual({ kind, percent, note });
  });

  it("rounds to whole cents", () => {
    expect(withTax(1_111, 20)).toEqual({
      netCents: 1_111,
      taxCents: 222,
      grossCents: 1_333,
    });
  });

  it("knows the countries", () => {
    expect(EU_COUNTRIES).toHaveLength(27);
    expect(COUNTRIES).toEqual(expect.arrayContaining(["AT", "CH", "GR"]));
  });
});

describe("invoice data", () => {
  it("reads a UID however it is typed", () => {
    expect(readUid("de 123.456-789")).toBe("DE123456789");
    expect(uidProblem("DE123456789", "DE")).toBeNull();
    expect(uidProblem("DE123456789", "FR")).toBeTruthy();
    // Greece writes EL.
    expect(uidProblem("EL123456789", "GR")).toBeNull();
    expect(uidProblem("", "DE")).toBeNull();
  });

  it("says at each field what is missing", () => {
    expect(parseInvoiceData(DATA)).toEqual({ value: DATA });
    const parsed = parseInvoiceData({ country: "XX", email: "keine" });
    expect(Object.keys("errors" in parsed ? parsed.errors : {}).sort()).toEqual(
      ["city", "company", "country", "email", "postalCode", "street"]
    );
  });
});

describe("VIES", () => {
  const NOW = new Date("2027-01-02T10:00:00Z");
  const answer = (body: unknown) =>
    vi.fn(async () => ({ json: async () => body }) as Response);

  it("keeps the proof", async () => {
    const ask = answer({
      valid: true,
      requestIdentifier: "WAPI1",
      name: "---",
    });
    expect(
      await checkUid("DE", "DE123456789", "ATU12345678", ask, NOW)
    ).toEqual({
      state: "valid",
      uid: "DE123456789",
      checkedAt: NOW.toISOString(),
      requestId: "WAPI1",
      name: "",
    });
    const [, init] = ask.mock.calls[0] as unknown as [string, { body: string }];
    expect(JSON.parse(init.body)).toEqual({
      countryCode: "DE",
      vatNumber: "123456789",
      requesterMemberStateCode: "AT",
      requesterNumber: "U12345678",
    });
  });

  it("asks again later if VIES is busy or down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const check = (ask: typeof fetch) => checkUid("DE", "DE1", "", ask, NOW);
    expect(await check(answer({ valid: false }))).toMatchObject({
      state: "invalid",
    });
    expect(
      await check(answer({ errorWrappers: [{ error: "MS_UNAVAILABLE" }] }))
    ).toMatchObject({ state: "pending", checkedAt: null });
    expect(
      await check(answer({ errorWrappers: [{ error: "INVALID_INPUT" }] }))
    ).toMatchObject({ state: "invalid" });
    expect(
      await check(async () => {
        throw new Error("down");
      })
    ).toMatchObject({ state: "pending" });
    log.mockRestore();
  });

  it("does not ask where it changes nothing", async () => {
    const ask = answer({});
    expect(await checkUid("AT", "ATU12345678", "", ask)).toMatchObject({
      state: "none",
    });
    expect(await checkUid("CH", "", "", ask)).toMatchObject({ state: "none" });
    expect(ask).not.toHaveBeenCalled();
  });
});
