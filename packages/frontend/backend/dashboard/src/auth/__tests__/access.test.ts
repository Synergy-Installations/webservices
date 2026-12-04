import { describe, it, expect } from "vitest";
import {
  deriveAccess,
  canManageTeamBlocks,
  canViewMontageCalendar,
  canReadSubmit,
  normalizeAccessRights,
} from "../access";

const ctx = (over: Partial<Parameters<typeof deriveAccess>[0]> = {}) =>
  deriveAccess({ userId: "user_1", dbUserId: "db1", ...over });

const noEmails = async () => {
  throw new Error("should not be called");
};

describe("normalizeAccessRights", () => {
  it("accepts arrays, plain strings and lists typed by hand", () => {
    expect(normalizeAccessRights(["all:*"])).toEqual(["all:*"]);
    expect(normalizeAccessRights("all:*")).toEqual(["all:*"]);
    expect(normalizeAccessRights(" all:*, montage:* ")).toEqual([
      "all:*",
      "montage:*",
    ]);
  });

  it("drops garbage, duplicates and non-strings", () => {
    expect(normalizeAccessRights(["a", "l", "l", ":", "*"])).toEqual([]);
    expect(normalizeAccessRights(["all:*", "all:*", 3, null])).toEqual([
      "all:*",
    ]);
    expect(normalizeAccessRights(undefined)).toEqual([]);
    expect(normalizeAccessRights({ all: true })).toEqual([]);
  });
});

describe("deriveAccess", () => {
  it("a hand-typed string right makes an admin", () => {
    expect(ctx({ accessRights: "all:*" }).isAdmin).toBe(true);
  });

  it("customer by default", () => {
    const c = ctx();
    expect(c.role).toBe("customer");
    expect(canViewMontageCalendar(c)).toBe(false);
  });

  it("all:* is admin + montage admin", () => {
    const c = ctx({ accessRights: ["all:*"] });
    expect(c).toMatchObject({
      role: "admin",
      isAdmin: true,
      isMontageAdmin: true,
    });
  });

  it("montage:* is montage admin but not full admin", () => {
    const c = ctx({ accessRights: ["montage:*"] });
    expect(c).toMatchObject({
      role: "admin",
      isAdmin: false,
      isMontageAdmin: true,
    });
  });

  it("team member of an active team is a Monteur", () => {
    const c = ctx({ montageTeamId: "t1", montageTeamExists: true });
    expect(c.role).toBe("monteur");
    expect(canViewMontageCalendar(c)).toBe(true);
  });

  it("member of a deleted team loses access", () => {
    const c = ctx({ montageTeamId: "t1", montageTeamExists: false });
    expect(c.role).toBe("customer");
    expect(c.montageTeamId).toBeNull();
  });
});

describe("canManageTeamBlocks", () => {
  it("Monteur only for own team, admin for all", () => {
    const monteur = ctx({ montageTeamId: "t1", montageTeamExists: true });
    expect(canManageTeamBlocks(monteur, "t1")).toBe(true);
    expect(canManageTeamBlocks(monteur, "t2")).toBe(false);
    expect(
      canManageTeamBlocks(ctx({ accessRights: ["montage:*"] }), "t2")
    ).toBe(true);
    expect(canManageTeamBlocks(ctx(), "t1")).toBe(false);
  });
});

describe("canReadSubmit", () => {
  it("admins and all:submits without e-mail lookup", async () => {
    expect(
      await canReadSubmit(ctx({ accessRights: ["all:*"] }), {}, noEmails)
    ).toBe(true);
    expect(
      await canReadSubmit(ctx({ accessRights: ["all:submits"] }), {}, noEmails)
    ).toBe(true);
  });

  it("members with read right", async () => {
    const submit = {
      members: [{ userAuthId: "user_1", rights: ["read"] }],
    };
    expect(await canReadSubmit(ctx(), submit, noEmails)).toBe(true);
    const noRead = { members: [{ userAuthId: "user_1", rights: [] }] };
    expect(await canReadSubmit(ctx(), noRead, async () => [])).toBe(false);
  });

  it("customer via (case-insensitive) verified e-mail", async () => {
    const submit = { emailAddress: "Kunde@Example.at" };
    expect(
      await canReadSubmit(ctx(), submit, async () => ["kunde@example.at"])
    ).toBe(true);
    expect(
      await canReadSubmit(ctx(), submit, async () => ["other@example.at"])
    ).toBe(false);
  });

  it("a Monteur cannot read arbitrary submits", async () => {
    const monteur = ctx({ montageTeamId: "t1", montageTeamExists: true });
    expect(
      await canReadSubmit(monteur, { emailAddress: "x@y.at" }, async () => [])
    ).toBe(false);
  });
});
