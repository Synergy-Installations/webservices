import { describe, it, expect } from "vitest";
import {
  deriveAccess,
  canManageTeamBlocks,
  canViewMontageCalendar,
  canReadSubmit,
  canReadAllSubmitContent,
  isReadableContent,
  normalizeAccessRights,
  readableContentFilter,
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

describe("canReadAllSubmitContent", () => {
  const kinds = ["steps", "chats", "vaults", "messages", "assets"] as const;

  it("admins and all:submits see every part of an inquiry", () => {
    for (const kind of kinds) {
      expect(
        canReadAllSubmitContent(ctx({ accessRights: ["all:*"] }), kind)
      ).toBe(true);
      expect(
        canReadAllSubmitContent(ctx({ accessRights: ["all:submits"] }), kind)
      ).toBe(true);
    }
  });

  it("the old per-kind rights only count for their own kind", () => {
    const steps = ctx({ accessRights: ["all:steps"] });
    expect(canReadAllSubmitContent(steps, "steps")).toBe(true);
    expect(canReadAllSubmitContent(steps, "chats")).toBe(false);
    const chats = ctx({ accessRights: ["all:chats"] });
    expect(canReadAllSubmitContent(chats, "chats")).toBe(true);
    expect(canReadAllSubmitContent(chats, "vaults")).toBe(false);
  });

  it("customers, members, Monteure and montage admins do not", () => {
    for (const kind of kinds) {
      expect(canReadAllSubmitContent(ctx(), kind)).toBe(false);
      expect(
        canReadAllSubmitContent(ctx({ accessRights: ["submit:*"] }), kind)
      ).toBe(false);
      expect(
        canReadAllSubmitContent(ctx({ accessRights: ["montage:*"] }), kind)
      ).toBe(false);
      expect(
        canReadAllSubmitContent(
          ctx({ montageTeamId: "t1", montageTeamExists: true }),
          kind
        )
      ).toBe(false);
    }
  });
});

describe("isReadableContent", () => {
  it("public parts are readable for everyone, even logged out", () => {
    expect(isReadableContent({ visibility: "public" }, undefined)).toBe(true);
    expect(isReadableContent({ visibility: "public" }, "user_1")).toBe(true);
  });

  it("private parts only for members with read right", () => {
    const item = {
      visibility: "private",
      members: [
        { userAuthId: "user_1", rights: ["read"] },
        { userAuthId: "user_2", rights: ["write:chats"] },
      ],
    };
    expect(isReadableContent(item, "user_1")).toBe(true);
    expect(isReadableContent(item, "user_2")).toBe(false);
    expect(isReadableContent(item, "user_3")).toBe(false);
  });

  it("a member without userAuthId never matches a logged-out visitor", () => {
    const item = { visibility: "private", members: [{ rights: ["read"] }] };
    expect(isReadableContent(item, undefined)).toBe(false);
    expect(isReadableContent(item, null)).toBe(false);
  });

  it("missing parts are not readable", () => {
    expect(isReadableContent(null, "user_1")).toBe(false);
    expect(isReadableContent(undefined, "user_1")).toBe(false);
  });
});

describe("readableContentFilter", () => {
  it("logged-out visitors only get public parts", () => {
    expect(readableContentFilter(undefined)).toEqual({
      $or: [{ visibility: "public" }],
    });
    expect(readableContentFilter(null)).toEqual({
      $or: [{ visibility: "public" }],
    });
  });

  it("logged-in users also get the parts they are a member of", () => {
    expect(readableContentFilter("user_1")).toEqual({
      $or: [
        { visibility: "public" },
        {
          members: {
            $elemMatch: { userAuthId: "user_1", rights: { $in: ["read"] } },
          },
        },
      ],
    });
  });
});
