import { describe, expect, it } from "vitest";
import {
  isAccountOf,
  parseMailDomain,
  parseMetadata,
  parseSignInRules,
  signInStage,
} from "../signInRules";

describe("the domain of the e-mail addresses", () => {
  it.each([
    ["firma.at", "firma.at"],
    ["@Firma.at", "firma.at"],
    ["anna@firma.at", "firma.at"],
    ["büro.at", "xn--bro-hoa.at"],
  ])("reads %s", (typed, value) => {
    expect(parseMailDomain(typed)).toEqual({ value });
  });

  it.each([
    "",
    "firma",
    "firma.at/x",
    "firma.at:80",
    "fir ma.at",
    "10.0.0.1",
    "anna@gmail.com",
    "gmx.at",
  ])("refuses „%s“", (typed) => {
    expect(parseMailDomain(typed)).toHaveProperty("error");
  });
});

describe("what the provider says about itself", () => {
  it("is an address or a file", () => {
    expect(parseMetadata({ metadataUrl: "https://id.example/meta" })).toEqual({
      value: { metadataUrl: "https://id.example/meta" },
    });
    const file = "<md:EntityDescriptor></md:EntityDescriptor>";
    expect(parseMetadata({ metadata: file })).toEqual({
      value: { metadata: file },
    });
    for (const wrong of [
      { metadataUrl: "http://id.example" },
      { metadataUrl: "https://user:x@id.example" },
      { metadata: "<html></html>" },
      {},
    ]) {
      expect(parseMetadata(wrong)).toHaveProperty("error");
    }
  });
});

describe("who comes in", () => {
  it("never makes somebody an admin by themselves", () => {
    expect(parseSignInRules({ role: "management" }, [])).toHaveProperty(
      "errors.role"
    );
  });
  it("wants an admin with another way in", () => {
    const admin = "65a1b2c3d4e5f60718293a4b";
    const other = "65a1b2c3d4e5f60718293a4c";
    const rules = { role: "installer", only: true };
    expect(parseSignInRules(rules, [admin])).toHaveProperty(
      "errors.emergencyIds"
    );
    expect(
      parseSignInRules({ ...rules, emergencyIds: [other] }, [admin])
    ).toHaveProperty("errors.emergencyIds");
    expect(
      parseSignInRules({ ...rules, emergencyIds: [admin, admin] }, [admin])
    ).toEqual({ value: { ...rules, emergencyIds: [admin] } });
  });
  it("counts only accounts of this company", () => {
    const signIn = {
      connectionId: "c1",
      domain: "firma.at",
      provenAt: new Date(),
    };
    const account = { connectionId: "c1", domain: "firma.at", isActive: true };
    expect(isAccountOf(signIn, [account])).toBe(true);
    expect(isAccountOf(signIn, [{ ...account, isActive: false }])).toBe(false);
    expect(
      isAccountOf(signIn, [{ ...account, connectionId: "c2", domain: "x.at" }])
    ).toBe(false);
    // Typed, but never proved.
    expect(
      isAccountOf({ ...signIn, connectionId: null, provenAt: null }, [account])
    ).toBe(false);
  });
});

it("knows the next step", () => {
  const signIn = {
    domain: "firma.at",
    provenAt: null as Date | null,
    connectionId: null as string | null,
    hasMetadata: false,
    isActive: false,
  };
  expect(signInStage(null)).toBe("domain");
  expect(signInStage(signIn)).toBe("proof");
  signIn.provenAt = new Date();
  expect(signInStage(signIn)).toBe("provider");
  signIn.connectionId = "c1";
  expect(signInStage(signIn)).toBe("metadata");
  signIn.hasMetadata = true;
  expect(signInStage(signIn)).toBe("ready");
  signIn.isActive = true;
  expect(signInStage(signIn)).toBe("active");
});
