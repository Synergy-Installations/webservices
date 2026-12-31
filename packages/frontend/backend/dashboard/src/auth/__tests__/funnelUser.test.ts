import { describe, it, expect } from "vitest";
import { emailAddressFilter, funnelUserUpsert } from "../funnelUser";

/** Whether the filter built for `typed` matches a stored address. */
const matches = (typed: string, stored: string) => {
  const { $regex, $options } = emailAddressFilter(typed).emailAddress;
  return new RegExp($regex, $options).test(stored);
};

describe("emailAddressFilter", () => {
  it("matches the same address in any case", () => {
    expect(matches("Max.Muster@Example.com", "max.muster@example.com")).toBe(
      true
    );
  });

  it("matches only the whole address", () => {
    expect(matches("max@example.com", "xmax@example.com")).toBe(false);
    expect(matches("max@example.com", "max@example.com.evil")).toBe(false);
  });

  it("treats regex characters literally", () => {
    expect(matches("a+b@example.com", "a+b@example.com")).toBe(true);
    expect(matches("a+b@example.com", "aab@example.com")).toBe(false);
    expect(matches("max@example.com", "max@exampleXcom")).toBe(false);
    expect(matches(".*@example.com", "anyone@example.com")).toBe(false);
  });
});

describe("funnelUserUpsert", () => {
  it("needs a valid e-mail address", () => {
    expect(funnelUserUpsert(undefined)).toBeNull();
    expect(funnelUserUpsert(null)).toBeNull();
    expect(funnelUserUpsert("max@example.com")).toBeNull();
    expect(funnelUserUpsert({})).toBeNull();
    expect(funnelUserUpsert({ emailAddress: "no-at-sign" })).toBeNull();
    expect(funnelUserUpsert({ emailAddress: "max @example.com" })).toBeNull();
  });

  it("rejects query operators instead of an address", () => {
    expect(funnelUserUpsert({ emailAddress: { $ne: null } })).toBeNull();
    expect(funnelUserUpsert({ emailAddress: ["max@example.com"] })).toBeNull();
  });

  it("only inserts: a user that exists for the address stays untouched", () => {
    const upsert = funnelUserUpsert({ emailAddress: "max@example.com" });
    expect(Object.keys(upsert!.update)).toEqual(["$setOnInsert"]);
  });

  it("finds the address ignoring case and keeps it as typed", () => {
    const upsert = funnelUserUpsert({ emailAddress: " Max@Example.com " });
    expect(upsert!.filter).toEqual(emailAddressFilter("Max@Example.com"));
    expect(upsert!.update.$setOnInsert.emailAddress).toBe("Max@Example.com");
  });

  it("stores profile fields only — never rights, team, Clerk link or verification", () => {
    const upsert = funnelUserUpsert({
      emailAddress: "max@example.com",
      firstName: "  Max ",
      phoneNumber: "+43 1 234 567",
      status: "complete",
      accessRights: ["all:*"],
      montageTeamId: "64b000000000000000000000",
      createdUserAuthId: "user_123",
      verifications: { emailAddress: true },
    });
    expect(upsert!.update.$setOnInsert).toEqual({
      status: "missing_requirements",
      emailAddress: "max@example.com",
      firstName: "Max",
      lastName: null,
      phoneNumber: "+43 1 234 567",
    });
  });

  it("ignores non-text profile fields and caps long ones", () => {
    const upsert = funnelUserUpsert({
      emailAddress: "max@example.com",
      firstName: { $gt: "" },
      lastName: "x".repeat(500),
      phoneNumber: "1".repeat(80),
    });
    const fields = upsert!.update.$setOnInsert;
    expect(fields.firstName).toBeNull();
    expect(fields.lastName).toHaveLength(200);
    expect(fields.phoneNumber).toHaveLength(50);
  });
});
