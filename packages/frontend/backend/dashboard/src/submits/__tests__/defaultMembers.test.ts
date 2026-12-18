import { describe, expect, it } from "vitest";
import {
  COMPANY_RIGHTS,
  companyEmailsForSubmit,
  CUSTOMER_RIGHTS,
  DEFAULT_COMPANY_EMAIL,
  hasDefaultMembers,
  isAssignedCompanyEmail,
  withDefaultMembers,
} from "../defaultMembers";

const now = new Date("2026-12-18T10:00:00Z");
const office = { userUid: "office-uid", userAuthId: "user_office" };
const customer = { userUid: "customer-uid", userAuthId: null };

describe("companyEmailsForSubmit", () => {
  it("sends every Anfrage to SYNERGIE Montagen for now", () => {
    expect(companyEmailsForSubmit({ data: {} })).toEqual([
      DEFAULT_COMPANY_EMAIL,
    ]);
  });
});

describe("isAssignedCompanyEmail", () => {
  it("matches the company address regardless of case and spaces", () => {
    expect(isAssignedCompanyEmail(" Office@Synergie.cc ")).toBe(true);
  });

  it("is false for other addresses and non-strings", () => {
    expect(isAssignedCompanyEmail("kunde@example.com")).toBe(false);
    expect(isAssignedCompanyEmail(null)).toBe(false);
    expect(isAssignedCompanyEmail(undefined)).toBe(false);
  });
});

describe("withDefaultMembers", () => {
  it("adds the company with all rights and the customer with read + write", () => {
    const members = withDefaultMembers(
      [],
      { customer, companies: [office] },
      now
    );
    expect(members).toEqual([
      {
        userUid: "office-uid",
        userAuthId: "user_office",
        rights: [...COMPANY_RIGHTS],
        modifiedAt: now,
      },
      {
        userUid: "customer-uid",
        rights: [...CUSTOMER_RIGHTS],
        modifiedAt: now,
      },
    ]);
  });

  it("works without members and without a customer", () => {
    const members = withDefaultMembers(undefined, { companies: [office] }, now);
    expect(members).toHaveLength(1);
    expect(members[0].userUid).toBe("office-uid");
  });

  it("keeps existing members and their rights, only adds what is missing", () => {
    const creator = {
      userUid: "creator-uid",
      userAuthId: "user_creator",
      rights: ["read", "write", "assignRights"],
      modifiedAt: new Date("2026-01-01"),
    };
    const officeReadOnly = {
      userUid: "office-uid",
      userAuthId: "user_office",
      rights: ["read"],
      modifiedAt: new Date("2026-01-01"),
    };
    const members = withDefaultMembers(
      [creator, officeReadOnly],
      { customer, companies: [office] },
      now
    );
    expect(members[0]).toEqual(creator);
    expect(members[1].rights).toEqual([...COMPANY_RIGHTS]);
    expect(members[2].userUid).toBe("customer-uid");
    expect(members).toHaveLength(3);
  });

  it("adds no one twice when run again", () => {
    const once = withDefaultMembers([], { customer, companies: [office] }, now);
    const twice = withDefaultMembers(
      once,
      { customer, companies: [office] },
      now
    );
    expect(twice).toEqual(once);
  });

  it("finds an old entry by Clerk id and gives it the Mongo id", () => {
    const members = withDefaultMembers(
      [{ userAuthId: "user_office", rights: ["read"] }],
      { companies: [office] },
      now
    );
    expect(members).toHaveLength(1);
    expect(members[0].userUid).toBe("office-uid");
  });

  it("keeps the company's rights if the customer is the company's user", () => {
    const members = withDefaultMembers(
      [],
      { customer: office, companies: [office] },
      now
    );
    expect(members).toHaveLength(1);
    expect(members[0].rights).toEqual([...COMPANY_RIGHTS]);
  });
});

describe("hasDefaultMembers", () => {
  it("is true only once everyone has their rights", () => {
    const people = { customer, companies: [office] };
    expect(hasDefaultMembers([], people)).toBe(false);
    const members = withDefaultMembers([], people, now);
    expect(hasDefaultMembers(members as never, people)).toBe(true);
    expect(
      hasDefaultMembers(
        [
          { userUid: "office-uid", userAuthId: "user_office", rights: ["read"] },
          { userUid: "customer-uid", rights: ["read", "write"] },
        ],
        people
      )
    ).toBe(false);
  });

  it("is false while an old entry still lacks the Mongo id", () => {
    expect(
      hasDefaultMembers(
        [{ userAuthId: "user_office", rights: [...COMPANY_RIGHTS] }],
        { companies: [office] }
      )
    ).toBe(false);
  });
});
