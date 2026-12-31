import { describe, it, expect } from "vitest";
import { OPERATOR_COMPANY } from "../../platform/companyRules";
import {
  deriveAccess,
  canManageTeamBlocks,
  canViewMontageCalendar,
  canReadSubmit,
  canBookSubmit,
  canReadAllSubmitContent,
  canReadContent,
  isReadableContent,
  normalizeAccessRights,
  readableContentFilter,
  mayWriteInSubmit,
  memberRightsFor,
  canWriteAllSubmitContent,
  isSubmitOwner,
  canWriteSubmit,
  canDoInContent,
  contentCapabilities,
  contentCapabilitiesFor,
  normalizeContentRights,
  setContentRight,
  canManageContentAccess,
  getSubmitUpdateRights,
  canSearchUsers,
  canCreateProjects,
  canCreateSteps,
  canManageSubmitMembers,
  creatorContentRights,
} from "../access";

const ctx = (over: Partial<Parameters<typeof deriveAccess>[0]> = {}) =>
  deriveAccess({
    userId: "user_1",
    dbUserId: "db1",
    company: OPERATOR_COMPANY,
    ...over,
  });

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

describe("canBookSubmit", () => {
  const member = (...rights: string[]) => ({
    members: [{ userAuthId: "user_1", rights }],
  });

  it("montage admins and who manages the project, without e-mail lookup", async () => {
    expect(
      await canBookSubmit(ctx({ accessRights: ["montage:*"] }), {}, noEmails)
    ).toBe(true);
    expect(
      await canBookSubmit(
        ctx(),
        member("read", "write", "assignRights"),
        noEmails
      )
    ).toBe(true);
  });

  it("the customer by verified e-mail", async () => {
    expect(
      await canBookSubmit(
        ctx(),
        { emailAddress: "Kunde@example.com" },
        async () => ["kunde@example.com"]
      )
    ).toBe(true);
  });

  it("not everyone who may write, e.g. a Subfirma", async () => {
    const submit = {
      emailAddress: "kunde@example.com",
      ...member("read", "write"),
    };
    expect(
      await canBookSubmit(ctx(), submit, async () => ["sub@example.com"])
    ).toBe(false);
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

  it("an Anfrage is never public: a stored public visibility opens nothing", async () => {
    const old = { visibility: "public", emailAddress: "x@y.at" };
    expect(await canReadSubmit(ctx(), old, async () => [])).toBe(false);
    const monteur = ctx({ montageTeamId: "t1", montageTeamExists: true });
    expect(await canReadSubmit(monteur, old, async () => [])).toBe(false);
    // Members and the customer still read it.
    const withMember = {
      ...old,
      members: [{ userAuthId: "user_1", rights: ["read"] }],
    };
    expect(await canReadSubmit(ctx(), withMember, noEmails)).toBe(true);
    expect(await canReadSubmit(ctx(), old, async () => ["x@y.at"])).toBe(true);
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

  it("invited members are found by their Mongo user id", () => {
    const item = {
      visibility: "private",
      members: [{ userUid: "db9", rights: ["read"] }],
    };
    // Plain Clerk id (old callers): no Mongo id to compare.
    expect(isReadableContent(item, "user_9")).toBe(false);
    expect(isReadableContent(item, { userId: "user_9", dbUserId: "db9" })).toBe(
      true
    );
    expect(isReadableContent(item, { userId: "user_8", dbUserId: "db8" })).toBe(
      false
    );
    // Stored as ObjectId: compared as string.
    const asObjectId = {
      visibility: "private",
      members: [{ userUid: { toString: () => "db9" }, rights: ["read"] }],
    };
    expect(isReadableContent(asObjectId, { dbUserId: "db9" })).toBe(true);
  });

  it("a member by Mongo id still needs the read right", () => {
    const item = {
      visibility: "private",
      members: [{ userUid: "db9", rights: ["write"] }],
    };
    expect(isReadableContent(item, { userId: "user_9", dbUserId: "db9" })).toBe(
      false
    );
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

  it("also finds members by Mongo user id, as string and as ObjectId", () => {
    const toObjectId = (id: string) => ({ oid: id });
    expect(
      readableContentFilter({ userId: "user_1", dbUserId: "db1" }, toObjectId)
    ).toEqual({
      $or: [
        { visibility: "public" },
        {
          members: {
            $elemMatch: { userAuthId: "user_1", rights: { $in: ["read"] } },
          },
        },
        {
          members: {
            $elemMatch: {
              userUid: { $in: ["db1", { oid: "db1" }] },
              rights: { $in: ["read"] },
            },
          },
        },
      ],
    });
  });

  it("never builds a member clause for a missing id", () => {
    expect(readableContentFilter({ userId: null, dbUserId: null })).toEqual({
      $or: [{ visibility: "public" }],
    });
    expect(readableContentFilter({ dbUserId: "db1" })).toEqual({
      $or: [
        { visibility: "public" },
        {
          members: {
            $elemMatch: {
              userUid: { $in: ["db1"] },
              rights: { $in: ["read"] },
            },
          },
        },
      ],
    });
  });
});

const never = async (): Promise<boolean> => {
  throw new Error("should not be called");
};

describe("memberRightsFor", () => {
  it("matches by Clerk id or by Mongo user id and merges entries", () => {
    const members = [
      { userAuthId: "user_1", rights: ["read"] },
      { userUid: { toString: () => "db1" }, rights: ["write"] },
      { userAuthId: "user_2", rights: ["assignRights"] },
    ];
    expect(memberRightsFor(members, ctx()).sort()).toEqual(["read", "write"]);
  });

  it("an entry without ids never matches", () => {
    const members = [{ rights: ["write"] }, { userAuthId: "", rights: ["x"] }];
    expect(memberRightsFor(members, ctx())).toEqual([]);
    expect(memberRightsFor(undefined, ctx())).toEqual([]);
  });
});

describe("canWriteAllSubmitContent", () => {
  it("admins and the old per-kind rights, not all:submits", () => {
    expect(
      canWriteAllSubmitContent(ctx({ accessRights: ["all:*"] }), "chats")
    ).toBe(true);
    const legacy = ctx({ accessRights: ["all:chats"] });
    expect(canWriteAllSubmitContent(legacy, "chats")).toBe(true);
    expect(canWriteAllSubmitContent(legacy, "vaults")).toBe(false);
    expect(
      canWriteAllSubmitContent(ctx({ accessRights: ["all:submits"] }), "chats")
    ).toBe(false);
  });
});

describe("isSubmitOwner", () => {
  it("only via a matching verified e-mail address", async () => {
    const submit = { emailAddress: "Kunde@Example.at" };
    expect(await isSubmitOwner(submit, async () => ["kunde@example.at"])).toBe(
      true
    );
    expect(await isSubmitOwner(submit, async () => ["x@example.at"])).toBe(
      false
    );
    expect(await isSubmitOwner({}, noEmails)).toBe(false);
  });
});

describe("mayWriteInSubmit", () => {
  it("decides for the pages like canWriteSubmit", () => {
    const with_ = (...rights: string[]) => ({
      members: [{ userAuthId: "user_1", rights }],
    });
    expect(mayWriteInSubmit(ctx(), with_("read"), "chats", false)).toBe(false);
    expect(mayWriteInSubmit(ctx(), with_("read"), "chats", true)).toBe(true);
    expect(mayWriteInSubmit(ctx(), with_("write"), "vaults", false)).toBe(true);
    expect(
      mayWriteInSubmit(ctx({ accessRights: ["all:*"] }), {}, "chats", false)
    ).toBe(true);
  });
});

describe("canWriteSubmit", () => {
  it("admins and the old per-kind rights without e-mail lookup", async () => {
    expect(
      await canWriteSubmit(
        ctx({ accessRights: ["all:*"] }),
        {},
        "chats",
        noEmails
      )
    ).toBe(true);
    expect(
      await canWriteSubmit(
        ctx({ accessRights: ["all:messages"] }),
        {},
        "messages",
        noEmails
      )
    ).toBe(true);
  });

  it("members with write, or the old write:chats / write:vaults for their kind", async () => {
    const writer = {
      members: [{ userAuthId: "user_1", rights: ["read", "write"] }],
    };
    expect(await canWriteSubmit(ctx(), writer, "steps", noEmails)).toBe(true);

    const legacy = {
      members: [{ userAuthId: "user_1", rights: ["write:chats"] }],
    };
    expect(await canWriteSubmit(ctx(), legacy, "messages", noEmails)).toBe(
      true
    );
    expect(await canWriteSubmit(ctx(), legacy, "vaults", async () => [])).toBe(
      false
    );
  });

  it("the customer via verified e-mail", async () => {
    const submit = { emailAddress: "kunde@example.at" };
    expect(
      await canWriteSubmit(ctx(), submit, "chats", async () => [
        "KUNDE@example.at",
      ])
    ).toBe(true);
  });

  it("not for public Submits, readers or all:submits", async () => {
    const pub = { visibility: "public", emailAddress: "kunde@example.at" };
    expect(await canWriteSubmit(ctx(), pub, "chats", async () => [])).toBe(
      false
    );
    const reader = { members: [{ userAuthId: "user_1", rights: ["read"] }] };
    expect(await canWriteSubmit(ctx(), reader, "chats", async () => [])).toBe(
      false
    );
    expect(
      await canWriteSubmit(
        ctx({ accessRights: ["all:submits"] }),
        {},
        "chats",
        async () => []
      )
    ).toBe(false);
  });
});

describe("normalizeContentRights", () => {
  it("each right with what it includes, in a fixed order", () => {
    expect(normalizeContentRights(["edit"])).toEqual([
      "read",
      "messages",
      "documents",
      "edit",
    ]);
    expect(normalizeContentRights(["documents"])).toEqual([
      "read",
      "documents",
    ]);
    expect(normalizeContentRights(["assignRights", "messages"])).toEqual([
      "read",
      "messages",
      "assignRights",
    ]);
  });

  it("keeps old rights as they are", () => {
    expect(normalizeContentRights(["read", "write"])).toEqual([
      "read",
      "write",
    ]);
  });
});

describe("contentCapabilities", () => {
  it("old write counts as Schreiben and Dokumente, not as Bearbeiten", () => {
    expect(contentCapabilities(["read", "write"], "steps")).toEqual({
      read: true,
      messages: true,
      documents: true,
      edit: false,
      assignRights: false,
    });
  });

  it("old per-kind rights only for their kind", () => {
    expect(contentCapabilities(["write:chats"], "messages").messages).toBe(
      true
    );
    expect(contentCapabilities(["write:chats"], "assets").documents).toBe(
      false
    );
    expect(contentCapabilities(["write:vaults"], "assets").documents).toBe(
      true
    );
    expect(contentCapabilities(["write:vaults"], "steps").edit).toBe(false);
  });

  it("Bearbeiten includes Schreiben and Dokumente", () => {
    const edit = contentCapabilities(["edit"], "steps");
    expect(edit.messages && edit.documents && edit.edit).toBe(true);
  });

  it("reading still needs read itself", () => {
    expect(contentCapabilities(["write"], "steps").read).toBe(false);
  });
});

describe("setContentRight", () => {
  it("ticking a right ticks what it includes", () => {
    expect(setContentRight([], "edit", true, "steps")).toEqual([
      "read",
      "messages",
      "documents",
      "edit",
    ]);
    expect(setContentRight(["read"], "documents", true, "steps")).toEqual([
      "read",
      "documents",
    ]);
  });

  it("unticking takes away the rights that include it", () => {
    const all = ["read", "messages", "documents", "edit", "assignRights"];
    expect(setContentRight(all, "messages", false, "steps")).toEqual([
      "read",
      "documents",
      "assignRights",
    ]);
    expect(setContentRight(all, "read", false, "steps")).toEqual([
      "assignRights",
    ]);
  });

  it("turns old write into the new rights", () => {
    expect(setContentRight(["read", "write"], "edit", false, "steps")).toEqual([
      "read",
      "messages",
      "documents",
    ]);
  });
});

describe("contentCapabilitiesFor", () => {
  const sub = (rights: string[], visibility = "private") => ({
    visibility,
    members: [{ userAuthId: "user_1", rights }],
  });

  it("admins may do everything, also in parts without members", () => {
    const all = contentCapabilitiesFor(
      ctx({ accessRights: ["all:*"] }),
      null,
      "steps",
      false
    );
    expect(Object.values(all).every(Boolean)).toBe(true);
  });

  it("a sub with Schreiben and Dokumente does not edit", () => {
    const caps = contentCapabilitiesFor(
      ctx(),
      sub(["read", "messages", "documents"]),
      "steps",
      false
    );
    expect(caps).toEqual({
      read: true,
      messages: true,
      documents: true,
      edit: false,
      assignRights: false,
    });
  });

  it("public parts: writers of the Anfrage post and upload, never edit", () => {
    const caps = contentCapabilitiesFor(
      ctx(),
      sub([], "public"),
      "steps",
      true
    );
    expect(caps.read && caps.messages && caps.documents).toBe(true);
    expect(caps.edit).toBe(false);
  });
});

describe("canDoInContent", () => {
  const step = (rights: string[], visibility = "private") => ({
    visibility,
    members: [{ userAuthId: "user_1", rights }],
  });

  it("admins always, missing parts never", async () => {
    expect(
      await canDoInContent(
        ctx({ accessRights: ["all:*"] }),
        null,
        "edit",
        "steps",
        never
      )
    ).toBe(true);
    expect(
      await canDoInContent(ctx(), null, "messages", "messages", never)
    ).toBe(false);
  });

  it("each action needs its own right", async () => {
    const writer = step(["read", "messages"]);
    expect(
      await canDoInContent(ctx(), writer, "messages", "messages", never)
    ).toBe(true);
    expect(
      await canDoInContent(ctx(), writer, "documents", "messages", never)
    ).toBe(false);
    expect(await canDoInContent(ctx(), writer, "edit", "steps", never)).toBe(
      false
    );
    const editor = step(["edit"]);
    expect(await canDoInContent(ctx(), editor, "edit", "steps", never)).toBe(
      true
    );
  });

  it("old write entries keep writing and uploading, but do not edit", async () => {
    const legacy = step(["read", "write"]);
    expect(
      await canDoInContent(ctx(), legacy, "messages", "messages", never)
    ).toBe(true);
    expect(
      await canDoInContent(ctx(), legacy, "documents", "assets", never)
    ).toBe(true);
    expect(await canDoInContent(ctx(), legacy, "edit", "steps", never)).toBe(
      false
    );
  });

  it("public parts only for those who may write in the Anfrage, never edit", async () => {
    const open = step([], "public");
    expect(
      await canDoInContent(
        ctx(),
        open,
        "messages",
        "messages",
        async () => true
      )
    ).toBe(true);
    expect(
      await canDoInContent(
        ctx(),
        open,
        "messages",
        "messages",
        async () => false
      )
    ).toBe(false);
    expect(
      await canDoInContent(ctx(), open, "edit", "steps", async () => true)
    ).toBe(false);
  });

  it("private parts without membership stay closed", async () => {
    const reader = step(["read"]);
    expect(
      await canDoInContent(ctx(), reader, "messages", "messages", never)
    ).toBe(false);
  });
});

describe("canReadContent", () => {
  const part = (visibility: string, rights: string[] = []) => ({
    visibility,
    members: rights.length ? [{ userAuthId: "user_1", rights }] : [],
  });
  const yes = async () => true;
  const no = async () => false;

  it("logged-out visitors read nothing, not even public parts", async () => {
    // Even if the Anfrage were readable.
    expect(await canReadContent(null, part("public"), "steps", yes)).toBe(
      false
    );
    expect(
      await canReadContent(null, part("private", ["read"]), "messages", yes)
    ).toBe(false);
  });

  it("admins and all:submits read every part, without the Anfrage check", async () => {
    for (const accessRights of [["all:*"], ["all:submits"]]) {
      expect(
        await canReadContent(
          ctx({ accessRights }),
          part("private"),
          "vaults",
          never
        )
      ).toBe(true);
    }
  });

  it("the old per-kind rights only count for their own kind", async () => {
    const messages = ctx({ accessRights: ["all:messages"] });
    expect(
      await canReadContent(messages, part("private"), "messages", never)
    ).toBe(true);
    expect(await canReadContent(messages, part("private"), "assets", no)).toBe(
      false
    );
  });

  it("members with read right, by Clerk or Mongo id, without the Anfrage check", async () => {
    expect(
      await canReadContent(ctx(), part("private", ["read"]), "steps", never)
    ).toBe(true);
    const invited = {
      visibility: "private",
      members: [{ userUid: "db1", rights: ["read", "messages"] }],
    };
    expect(await canReadContent(ctx(), invited, "messages", never)).toBe(true);
    expect(
      await canReadContent(ctx(), part("private", ["write"]), "steps", never)
    ).toBe(false);
  });

  it("public parts only for those who may read the Anfrage", async () => {
    expect(await canReadContent(ctx(), part("public"), "steps", yes)).toBe(
      true
    );
    // Before, a public step of a private Anfrage was open to every account.
    expect(await canReadContent(ctx(), part("public"), "steps", no)).toBe(
      false
    );
    const monteur = ctx({ montageTeamId: "t1", montageTeamExists: true });
    expect(await canReadContent(monteur, part("public"), "messages", no)).toBe(
      false
    );
  });

  it("private parts stay closed to readers of the Anfrage who are no members", async () => {
    expect(await canReadContent(ctx(), part("private"), "chats", never)).toBe(
      false
    );
  });

  it("missing parts are not readable", async () => {
    expect(
      await canReadContent(
        ctx({ accessRights: ["all:*"] }),
        null,
        "steps",
        never
      )
    ).toBe(false);
    expect(await canReadContent(ctx(), undefined, "steps", never)).toBe(false);
  });
});

describe("canManageContentAccess", () => {
  it("admins and members with assignRights", () => {
    const vault = {
      members: [{ userAuthId: "user_1", rights: ["assignRights"] }],
    };
    expect(canManageContentAccess(ctx(), vault, "vaults")).toBe(true);
    expect(
      canManageContentAccess(ctx({ accessRights: ["all:*"] }), {}, "vaults")
    ).toBe(true);
    const writer = {
      members: [{ userAuthId: "user_1", rights: ["read", "write"] }],
    };
    expect(canManageContentAccess(ctx(), writer, "vaults")).toBe(false);
    expect(canManageContentAccess(ctx(), null, "vaults")).toBe(false);
  });
});

describe("getSubmitUpdateRights", () => {
  const none = { all: false, status: false, members: false, content: false };

  it("admins may change everything", () => {
    expect(
      getSubmitUpdateRights(ctx({ accessRights: ["all:*"] }), {}, false)
    ).toEqual({
      all: true,
      status: true,
      members: true,
      content: true,
    });
  });

  it("status follows its dashboard right; nobody changes the visibility", () => {
    expect(
      getSubmitUpdateRights(ctx({ accessRights: ["all:status"] }), {}, false)
    ).toEqual({
      ...none,
      status: true,
    });
    // "Projekte anlegen" used to switch an Anfrage to public; that is gone.
    expect(
      getSubmitUpdateRights(ctx({ accessRights: ["submit:*"] }), {}, false)
    ).toEqual(none);
  });

  it("the customer may change answers only, not members, status or visibility", () => {
    expect(getSubmitUpdateRights(ctx(), {}, true)).toEqual({
      ...none,
      content: true,
    });
  });

  it("members by their rights; all:submits reads only", () => {
    const submit = {
      members: [
        { userAuthId: "user_1", rights: ["write"] },
        { userAuthId: "user_2", rights: ["assignRights"] },
      ],
    };
    expect(getSubmitUpdateRights(ctx(), submit, false)).toEqual({
      ...none,
      content: true,
    });
    expect(
      getSubmitUpdateRights(
        ctx({ userId: "user_2", dbUserId: "db2" }),
        submit,
        false
      )
    ).toEqual({
      ...none,
      members: true,
    });
    expect(
      getSubmitUpdateRights(ctx({ accessRights: ["all:submits"] }), {}, false)
    ).toEqual(none);
  });
});

describe("canSearchUsers", () => {
  it("lets the office search: admins, all:submits and submit:*", () => {
    expect(canSearchUsers(ctx({ accessRights: ["all:*"] }))).toBe(true);
    expect(canSearchUsers(ctx({ accessRights: ["all:submits"] }))).toBe(true);
    expect(canSearchUsers(ctx({ accessRights: ["submit:*"] }))).toBe(true);
  });

  it("keeps customers, Monteure and other rights out", () => {
    expect(canSearchUsers(ctx())).toBe(false);
    expect(canSearchUsers(ctx({ montageTeamId: "team1" }))).toBe(false);
    expect(canSearchUsers(ctx({ accessRights: ["montage:*"] }))).toBe(false);
    expect(canSearchUsers(ctx({ accessRights: ["all:status"] }))).toBe(false);
  });
});

describe("canCreateProjects", () => {
  it("lets admins and 'Projekte anlegen' create Anfragen and use templates", () => {
    expect(canCreateProjects(ctx({ accessRights: ["all:*"] }))).toBe(true);
    expect(canCreateProjects(ctx({ accessRights: ["submit:*"] }))).toBe(true);
    expect(
      canCreateProjects(ctx({ accessRights: "all:status, submit:*" }))
    ).toBe(true);
  });

  it("reading every Anfrage or other rights are not enough", () => {
    for (const accessRights of [
      [],
      ["all:submits"],
      ["all:status"],
      ["montage:*"],
    ]) {
      expect(canCreateProjects(ctx({ accessRights }))).toBe(false);
    }
    expect(canCreateProjects(ctx({ montageTeamId: "team1" }))).toBe(false);
  });
});

describe("canCreateSteps", () => {
  const me = ctx({ dbUserId: "me" });
  const office = ctx({ dbUserId: "me", accessRights: ["submit:*"] });
  const submit = (...rights: string[]) => ({
    members: [{ userUid: "me", rights }],
  });

  it("the customer may not, also not as a member with every right", () => {
    expect(canCreateSteps(me, { members: [] }, true)).toBe(false);
    expect(
      canCreateSteps(me, submit("read", "write", "assignRights"), true)
    ).toBe(false);
  });

  it("a Subfirma may with „Schreiben“, not without", () => {
    expect(canCreateSteps(me, submit("read", "write"), false)).toBe(true);
    expect(canCreateSteps(me, submit("read"), false)).toBe(false);
    expect(canCreateSteps(me, submit("read", "assignRights"), false)).toBe(
      false
    );
  });

  it("„Projekte anlegen“ may where the person writes, admins everywhere", () => {
    expect(canCreateSteps(office, submit("read", "write"), false)).toBe(true);
    // Entered with the own e-mail address.
    expect(canCreateSteps(office, { members: [] }, true)).toBe(true);
    expect(canCreateSteps(office, { members: [] }, false)).toBe(false);
    for (const accessRights of [["all:*"], ["all:steps"]]) {
      expect(canCreateSteps(ctx({ accessRights }), { members: [] }, true)).toBe(
        true
      );
    }
  });
});

describe("canManageSubmitMembers", () => {
  const submit = {
    members: [
      { userAuthId: "user_1", rights: ["read", "write"] },
      { userUid: "db2", rights: ["read", "assignRights"] },
    ],
  };

  it("admins and members with assignRights (by Clerk or Mongo id)", () => {
    expect(canManageSubmitMembers(ctx({ accessRights: ["all:*"] }), {})).toBe(
      true
    );
    expect(
      canManageSubmitMembers(ctx({ userId: "user_2", dbUserId: "db2" }), submit)
    ).toBe(true);
  });

  it("not writers, readers or the customer by e-mail", () => {
    expect(canManageSubmitMembers(ctx(), submit)).toBe(false);
    expect(
      canManageSubmitMembers(ctx({ accessRights: ["submit:*"] }), {})
    ).toBe(false);
    expect(
      canManageSubmitMembers(ctx({ accessRights: ["all:submits"] }), {})
    ).toBe(false);
  });
});

describe("creatorContentRights", () => {
  const full = ["read", "messages", "documents", "edit"];

  it("only who may hand out rights may share what they create", () => {
    const submit = {
      members: [{ userAuthId: "user_2", rights: ["assignRights"] }],
    };
    expect(
      creatorContentRights(ctx({ userId: "user_2", dbUserId: "db2" }), submit)
    ).toEqual([...full, "assignRights"]);
    expect(creatorContentRights(ctx({ accessRights: ["all:*"] }), {})).toEqual([
      ...full,
      "assignRights",
    ]);
  });

  it("the customer may use and edit what they create, not share it", () => {
    expect(creatorContentRights(ctx(), {})).toEqual(full);
  });
});
