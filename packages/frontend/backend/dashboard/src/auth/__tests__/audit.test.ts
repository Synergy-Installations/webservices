import { describe, it, expect } from "vitest";
import {
  AUDIT_MAX_PAGE_SIZE,
  AUDIT_PAGE_SIZE,
  auditExpiresAt,
  auditLabel,
  auditProjection,
  collectAuditRefs,
  deletionChanges,
  diffAudited,
  isKeptForever,
  namedChanges,
  membersByUser,
  parseAuditQuery,
  parseAuditRetention,
} from "../audit";

const USER_A = "64b7f0c2a1b2c3d4e5f60718";
const USER_B = "64b7f0c2a1b2c3d4e5f60719";
const USER_C = "64b7f0c2a1b2c3d4e5f6071a";
const TEAM = "64b7f0c2a1b2c3d4e5f6071b";

const status = (code: string, message = code, color = "blue") => ({
  code,
  message,
  color,
});

describe("diffAudited — Anfrage (submit)", () => {
  it("logs a status change with value before and after", () => {
    const changes = diffAudited(
      "submit",
      { status: { ...status("new"), _id: "subdoc-id" } },
      { status: status("checked", "Geprüft", "green") }
    );
    expect(changes).toEqual([
      {
        field: "status",
        before: status("new"),
        after: { code: "checked", message: "Geprüft", color: "green" },
      },
    ]);
  });

  it("logs nothing when the values stay the same", () => {
    const stored = {
      status: { ...status("new"), _id: "subdoc-id" },
      visibility: "private",
      emailAddress: "kunde@example.com",
      members: [{ userUid: USER_A, rights: ["read"], modifiedAt: new Date(0) }],
    };
    expect(
      diffAudited("submit", stored, {
        status: status("new"),
        visibility: "private",
        emailAddress: "kunde@example.com",
        // A new modifiedAt and an added userAuthId are not a change.
        members: [
          { userUid: USER_A, userAuthId: "user_a", rights: ["read"], modifiedAt: new Date() },
        ],
      })
    ).toEqual([]);
  });

  it("only compares the fields the write sets", () => {
    expect(
      diffAudited(
        "submit",
        { status: status("new"), visibility: "public" },
        { title: "Neuer Titel", data: { any: "thing" } }
      )
    ).toEqual([]);
  });

  it("ignores fields that are not audited", () => {
    expect(
      diffAudited("submit", { title: "Alt" }, { title: "Neu", visibility: "private" })
    ).toEqual([]);
  });

  it("treats a missing visibility as the default 'private'", () => {
    expect(diffAudited("submit", {}, { visibility: "private" })).toEqual([]);
    expect(diffAudited("submit", {}, { visibility: "public" })).toEqual([
      { field: "visibility", before: "private", after: "public" },
    ]);
  });

  it("logs a new e-mail address (it decides who owns the Anfrage)", () => {
    expect(
      diffAudited(
        "submit",
        { emailAddress: "alt@example.com" },
        { emailAddress: "neu@example.com" }
      )
    ).toEqual([
      { field: "emailAddress", before: "alt@example.com", after: "neu@example.com" },
    ]);
  });

  it("keeps the order of AUDITED_FIELDS", () => {
    const changes = diffAudited(
      "submit",
      { status: status("a"), visibility: "private", emailAddress: "a@x.at" },
      { emailAddress: "b@x.at", visibility: "public", status: status("b") }
    );
    expect(changes.map((change) => change.field)).toEqual([
      "status",
      "visibility",
      "emailAddress",
    ]);
  });

  it("logs a removed status as null", () => {
    expect(diffAudited("submit", { status: status("new") }, { status: null })).toEqual([
      { field: "status", before: status("new"), after: null },
    ]);
  });
});

describe("diffAudited — members", () => {
  it("logs one change per added, removed or changed member", () => {
    const changes = diffAudited(
      "submit",
      {
        members: [
          { userUid: USER_A, rights: ["read"] },
          { userUid: USER_B, rights: ["read", "write"] },
        ],
      },
      {
        members: [
          { userUid: USER_A, rights: ["read", "write"] },
          { userUid: USER_C, rights: ["read"] },
        ],
      }
    );
    expect(changes).toEqual([
      { field: "members", key: USER_A, before: ["read"], after: ["read", "write"] },
      { field: "members", key: USER_B, before: ["read", "write"], after: null },
      { field: "members", key: USER_C, before: null, after: ["read"] },
    ]);
  });

  it("ignores the order of members and rights", () => {
    expect(
      diffAudited(
        "chat",
        {
          members: [
            { userUid: USER_B, rights: ["write", "read"] },
            { userUid: USER_A, rights: ["read"] },
          ],
        },
        {
          members: [
            { userUid: USER_A, rights: ["read"] },
            { userUid: USER_B, rights: ["read", "write"] },
          ],
        }
      )
    ).toEqual([]);
  });

  it("removing every member logs each of them", () => {
    expect(
      diffAudited("vault", { members: [{ userUid: USER_A, rights: ["read"] }] }, { members: [] })
    ).toEqual([{ field: "members", key: USER_A, before: ["read"], after: null }]);
  });

  it("tells a member without rights from no member", () => {
    expect(
      diffAudited("step", { members: [] }, { members: [{ userUid: USER_A, rights: [] }] })
    ).toEqual([{ field: "members", key: USER_A, before: null, after: [] }]);
  });
});

describe("membersByUser", () => {
  it("merges several entries of the same user and sorts the rights", () => {
    const members = membersByUser([
      { userUid: USER_A, rights: ["write"] },
      { userUid: { _id: USER_A }, rights: ["read", "write"] },
    ]);
    expect(Object.fromEntries(members)).toEqual({ [USER_A]: ["read", "write"] });
  });

  it("keys old entries without user id by their Clerk id and drops the rest", () => {
    const members = membersByUser([
      { userAuthId: "user_old", rights: ["read"] },
      { rights: ["read"] },
      null,
      "garbage",
      { userUid: "not-an-id", rights: ["read"] },
    ]);
    expect(Object.fromEntries(members)).toEqual({ "auth:user_old": ["read"] });
  });

  it("drops rights that are not strings", () => {
    const members = membersByUser([{ userUid: USER_A, rights: ["read", 1, null] }]);
    expect(members.get(USER_A)).toEqual(["read"]);
  });

  it("returns nothing for anything but a list", () => {
    expect(membersByUser(undefined).size).toBe(0);
    expect(membersByUser({ userUid: USER_A }).size).toBe(0);
  });
});

describe("diffAudited — steps, chats and vaults", () => {
  it("only logs visibility and members", () => {
    expect(
      diffAudited(
        "step",
        { visibility: "private", status: status("a") },
        { visibility: "public", status: status("b"), title: "x" }
      )
    ).toEqual([{ field: "visibility", before: "private", after: "public" }]);
  });

  it("logs the starting values of a new entity (before = null)", () => {
    expect(
      diffAudited("vault", null, {
        visibility: "private",
        members: [{ userUid: USER_A, rights: ["read", "write", "assignRights"] }],
      })
    ).toEqual([
      { field: "visibility", before: null, after: "private" },
      {
        field: "members",
        key: USER_A,
        before: null,
        after: ["assignRights", "read", "write"],
      },
    ]);
  });
});

describe("deletionChanges — a deleted step, chat or vault", () => {
  it("every audited field and member goes to null", () => {
    expect(
      deletionChanges("step", {
        visibility: "public",
        title: "Montage",
        members: [
          { userUid: USER_B, rights: ["read", "messages"] },
          { userUid: USER_A, rights: ["read"] },
        ],
      })
    ).toEqual([
      { field: "visibility", before: "public", after: null },
      { field: "members", key: USER_A, before: ["read"], after: null },
      {
        field: "members",
        key: USER_B,
        before: ["messages", "read"],
        after: null,
      },
    ]);
  });

  it("is never empty: a private step without members still has a change", () => {
    expect(deletionChanges("step", {})).toEqual([
      { field: "visibility", before: "private", after: null },
    ]);
  });
});

describe("auditLabel", () => {
  it("keeps the name in one line, at most 200 characters", () => {
    expect(auditLabel("  Montage\n  Dach ")).toBe("Montage Dach");
    expect(auditLabel("x".repeat(300))).toHaveLength(200);
    expect(auditLabel("   ")).toBeNull();
    expect(auditLabel(42)).toBeNull();
  });
});

describe("diffAudited — users", () => {
  it("logs rights as sorted lists", () => {
    expect(
      diffAudited(
        "user",
        { accessRights: ["all:status"] },
        { accessRights: ["submit:*", "all:status"], accessRightsSyncedAt: new Date() }
      )
    ).toEqual([
      {
        field: "accessRights",
        before: ["all:status"],
        after: ["all:status", "submit:*"],
      },
    ]);
  });

  it("reads hand-typed rights like the access checks do", () => {
    expect(
      diffAudited("user", { accessRights: "all:*" }, { accessRights: ["all:*"] })
    ).toEqual([]);
    expect(diffAudited("user", {}, { accessRights: [] })).toEqual([]);
  });

  it("logs the Montageteam as id or null", () => {
    expect(
      diffAudited("user", { montageTeamId: null }, { montageTeamId: TEAM })
    ).toEqual([{ field: "montageTeamId", before: null, after: TEAM }]);
    expect(
      diffAudited(
        "user",
        { montageTeamId: { toString: () => TEAM } },
        { montageTeamId: null }
      )
    ).toEqual([{ field: "montageTeamId", before: TEAM, after: null }]);
    expect(
      diffAudited("user", { montageTeamId: TEAM }, { montageTeamId: TEAM.toUpperCase() })
    ).toEqual([]);
  });
});

describe("auditProjection", () => {
  it("lists the audited fields", () => {
    expect(auditProjection("submit")).toBe(
      "status currentStepId visibility members emailAddress"
    );
    expect(auditProjection("user")).toBe("accessRights montageTeamId");
  });
});

describe("retention", () => {
  const now = new Date("2026-12-09T10:00:00.000Z");
  const visibility = [{ field: "visibility" as const, before: "private", after: "public" }];
  const statusChange = [{ field: "status" as const, before: null, after: status("new") }];

  it("keeps entries unless a whole number of days is set", () => {
    for (const value of [undefined, null, "", "keep", "KEEP", "0", "-5", "1.5", "90 Tage", "abc"]) {
      expect(parseAuditRetention(value)).toBeNull();
    }
    expect(parseAuditRetention("90")).toBe(90);
    expect(parseAuditRetention(" 30 ")).toBe(30);
  });

  it("sets no expiry while entries are kept", () => {
    expect(auditExpiresAt("submit", visibility, null, now)).toBeNull();
  });

  it("expires entries after the set number of days", () => {
    expect(auditExpiresAt("chat", visibility, 90, now)).toEqual(
      new Date("2027-03-09T10:00:00.000Z")
    );
  });

  it("never expires the status history of an Anfrage", () => {
    expect(isKeptForever("submit", statusChange)).toBe(true);
    expect(isKeptForever("submit", [...visibility, ...statusChange])).toBe(true);
    expect(auditExpiresAt("submit", statusChange, 90, now)).toBeNull();
    expect(isKeptForever("submit", visibility)).toBe(false);
    expect(isKeptForever("user", statusChange)).toBe(false);
  });
});

describe("namedChanges", () => {
  it("keeps what changed, under its own name", () => {
    expect(
      namedChanges("setting", [
        { key: "Puffertage", before: 0, after: 1 },
        { key: "Vorlauf", before: 2, after: 2 },
        { key: "Betriebsurlaub", before: ["2026-12-24"], after: ["2026-12-24"] },
        { key: "Telefon", before: undefined, after: null },
        { key: "Name", before: undefined, after: "Muster GmbH" },
      ])
    ).toEqual([
      { field: "setting", key: "Puffertage", before: 0, after: 1 },
      { field: "setting", key: "Name", before: null, after: "Muster GmbH" },
    ]);
  });

  it("keeps who released something for good, other entries only for a while", () => {
    const change = { key: "Fassung 1", before: "Entwurf", after: "Freigegeben" };
    expect(isKeptForever("offer", namedChanges("release", [change]))).toBe(
      true
    );
    expect(isKeptForever("offer", namedChanges("value", [change]))).toBe(false);
  });
});

describe("parseAuditQuery", () => {
  const parse = (query: string) => parseAuditQuery(new URLSearchParams(query));

  it("lists everything, newest first, 50 per page by default", () => {
    expect(parse("")).toEqual({ filter: {}, limit: AUDIT_PAGE_SIZE });
  });

  it("filters by entity, Anfrage, actor and field", () => {
    expect(
      parse(
        `entityType=submit&entityId=${USER_A}&submitId=${USER_B}&actorId=${USER_C}&field=status`
      )
    ).toEqual({
      filter: {
        entityType: "submit",
        entityId: USER_A,
        submitId: USER_B,
        "actor.dbUserId": USER_C,
        "changes.field": "status",
      },
      limit: AUDIT_PAGE_SIZE,
    });
  });

  it("pages with the id of the last entry", () => {
    expect(parse(`cursor=${USER_A}&limit=10`)).toEqual({
      filter: { _id: { $lt: USER_A } },
      limit: 10,
    });
  });

  it("caps the page size", () => {
    expect(parse("limit=10000")).toMatchObject({ limit: AUDIT_MAX_PAGE_SIZE });
    for (const limit of ["0", "-1", "abc", "2.5"]) {
      expect(parse(`limit=${limit}`)).toMatchObject({ limit: AUDIT_PAGE_SIZE });
    }
  });

  it("rejects unknown types, fields and malformed ids", () => {
    expect(parse("entityType=booking")).toEqual({ error: "INVALID_ENTITY_TYPE" });
    expect(parse("field=title")).toEqual({ error: "INVALID_FIELD" });
    expect(parse("entityId=123")).toEqual({ error: "INVALID_ID" });
    expect(parse("submitId[$ne]=x")).toEqual({ filter: {}, limit: AUDIT_PAGE_SIZE });
    expect(parse("actorId=%7B%22%24ne%22%3A1%7D")).toEqual({ error: "INVALID_ID" });
    expect(parse("cursor=abc")).toEqual({ error: "INVALID_CURSOR" });
  });
});

describe("collectAuditRefs", () => {
  it("collects actors, changed users, members and teams once each", () => {
    const refs = collectAuditRefs([
      {
        actor: { dbUserId: USER_A },
        entityType: "user",
        entityId: USER_B,
        changes: [{ field: "montageTeamId", before: null, after: TEAM }],
      },
      {
        actor: { dbUserId: USER_A },
        entityType: "submit",
        entityId: USER_C,
        changes: [
          { field: "members", key: USER_C, before: null, after: ["read"] },
          { field: "members", key: "auth:user_old", before: ["read"], after: null },
          { field: "status", before: null, after: status("new") },
        ],
      },
    ]);
    expect(refs.userIds.sort()).toEqual([USER_A, USER_B, USER_C].sort());
    expect(refs.teamIds).toEqual([TEAM]);
    expect(refs.stepIds).toEqual([]);
  });

  it("collects the steps named as current step", () => {
    const refs = collectAuditRefs([
      {
        actor: { dbUserId: USER_A },
        entityType: "submit",
        entityId: USER_C,
        changes: [{ field: "currentStepId", before: TEAM, after: USER_B }],
      },
    ]);
    expect(refs.stepIds.sort()).toEqual([TEAM, USER_B].sort());
  });
});

describe("diffAudited — current step", () => {
  it("logs which step became the current one, as id", () => {
    expect(
      diffAudited(
        "submit",
        { currentStepId: null },
        { currentStepId: { toString: () => USER_B } }
      )
    ).toEqual([{ field: "currentStepId", before: null, after: USER_B }]);
    expect(
      diffAudited(
        "submit",
        { currentStepId: USER_B },
        { currentStepId: USER_B }
      )
    ).toEqual([]);
    // A document without the field counts as "no current step".
    expect(diffAudited("submit", {}, { currentStepId: null })).toEqual([]);
  });

  it("belongs to the status history, which is kept forever", () => {
    expect(
      isKeptForever("submit", [
        { field: "currentStepId", before: null, after: USER_B },
      ])
    ).toBe(true);
  });
});
