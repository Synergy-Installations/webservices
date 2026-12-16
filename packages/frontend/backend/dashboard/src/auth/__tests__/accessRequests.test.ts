import { describe, expect, it } from "vitest";
import {
  ACCESS_REQUEST_LIMITS,
  accessRequestRecipients,
  accessRequestRefusal,
  accessRequestReviewUrl,
  canDecideAccessRequest,
  checkAccessRequest,
  decidableSubmitsFilter,
  ownAccessRequestView,
  parseAccessDecision,
  parseAccessRequestInput,
} from "../accessRequests";

const now = new Date("2026-12-10T12:00:00.000Z");
const hoursAgo = (hours: number) =>
  new Date(now.getTime() - hours * 60 * 60 * 1000);

describe("parseAccessRequestInput", () => {
  it("keeps a short note, tidied up", () => {
    expect(
      parseAccessRequestInput({
        message: "  Hallo,\r\n\r\n\r\n ich bin   der Elektriker.  ",
      })
    ).toEqual({ message: "Hallo,\n\nich bin der Elektriker." });
  });

  it("works without a note", () => {
    expect(parseAccessRequestInput({})).toEqual({ message: "" });
    expect(parseAccessRequestInput(null)).toEqual({ message: "" });
    expect(parseAccessRequestInput({ message: 42 })).toEqual({ message: "" });
  });

  it("cuts long notes", () => {
    const { message } = parseAccessRequestInput({ message: "a".repeat(900) });
    expect(message).toHaveLength(ACCESS_REQUEST_LIMITS.messageMaxLength);
  });
});

describe("parseAccessDecision", () => {
  it("knows approve and reject only", () => {
    expect(parseAccessDecision({ decision: "approve" })).toEqual({
      decision: "approve",
    });
    expect(parseAccessDecision({ decision: "reject" })).toEqual({
      decision: "reject",
    });
    expect(parseAccessDecision({ decision: "maybe" })).toHaveProperty("error");
    expect(parseAccessDecision(undefined)).toHaveProperty("error");
  });
});

describe("checkAccessRequest", () => {
  it("lets people ask who never asked", () => {
    expect(
      checkAccessRequest({ existing: null, openRequests: 0, now })
    ).toEqual({ ok: true });
  });

  it("refuses a second request while one is open", () => {
    expect(
      checkAccessRequest({
        existing: { status: "pending", requestedAt: hoursAgo(1) },
        openRequests: 1,
        now,
      })
    ).toEqual({ ok: false, reason: "pending" });
  });

  it("waits a day after a no", () => {
    const check = checkAccessRequest({
      existing: { status: "rejected", decidedAt: hoursAgo(3) },
      openRequests: 0,
      now,
    });
    expect(check).toEqual({
      ok: false,
      reason: "cooldown",
      retryAt: new Date(
        hoursAgo(3).getTime() +
          ACCESS_REQUEST_LIMITS.cooldownHours * 60 * 60 * 1000
      ),
    });
    expect(
      checkAccessRequest({
        existing: { status: "rejected", decidedAt: hoursAgo(25) },
        openRequests: 0,
        now,
      })
    ).toEqual({ ok: true });
  });

  it("lets people ask again who were confirmed and removed since", () => {
    expect(
      checkAccessRequest({
        existing: { status: "approved", decidedAt: hoursAgo(1) },
        openRequests: 0,
        now,
      })
    ).toEqual({ ok: true });
  });

  it("limits open requests across projects", () => {
    expect(
      checkAccessRequest({
        existing: null,
        openRequests: ACCESS_REQUEST_LIMITS.openPerUser,
        now,
      })
    ).toEqual({ ok: false, reason: "too-many" });
  });
});

describe("accessRequestRefusal", () => {
  it("says how long to wait after a no", () => {
    expect(
      accessRequestRefusal(
        {
          ok: false,
          reason: "cooldown",
          retryAt: new Date(now.getTime() + 3 * 60 * 60 * 1000 - 1000),
        },
        now
      )
    ).toBe(
      "Ihr Antrag wurde abgelehnt. Sie können in 3 Stunden einen neuen Antrag stellen."
    );
    expect(
      accessRequestRefusal(
        {
          ok: false,
          reason: "cooldown",
          retryAt: new Date(now.getTime() + 20 * 60 * 1000),
        },
        now
      )
    ).toBe(
      "Ihr Antrag wurde abgelehnt. Sie können in 20 Minuten einen neuen Antrag stellen."
    );
  });

  it("explains an open request and the limit", () => {
    expect(accessRequestRefusal({ ok: false, reason: "pending" }, now)).toMatch(
      /schon gestellt/
    );
    expect(
      accessRequestRefusal({ ok: false, reason: "too-many" }, now)
    ).toMatch(/offene Anträge/);
  });
});

describe("ownAccessRequestView", () => {
  it("shows no request as none", () => {
    expect(ownAccessRequestView(null, now)).toEqual({
      status: "none",
      requestedAt: null,
      decidedAt: null,
      canRequest: true,
      retryAt: null,
    });
  });

  it("shows an open request", () => {
    expect(
      ownAccessRequestView({ status: "pending", requestedAt: hoursAgo(2) }, now)
    ).toEqual({
      status: "pending",
      requestedAt: hoursAgo(2).toISOString(),
      decidedAt: null,
      canRequest: false,
      retryAt: null,
    });
  });

  it("shows when a declined person may ask again", () => {
    const view = ownAccessRequestView(
      { status: "rejected", requestedAt: hoursAgo(5), decidedAt: hoursAgo(4) },
      now
    );
    expect(view.status).toBe("rejected");
    expect(view.canRequest).toBe(false);
    expect(view.retryAt).toBe(
      new Date(hoursAgo(4).getTime() + 24 * 60 * 60 * 1000).toISOString()
    );
  });
});

describe("accessRequestRecipients", () => {
  it("takes people with an account, each address once, not the person asking", () => {
    expect(
      accessRequestRecipients(
        [
          { emailAddress: "Office@Synergie.cc", createdUserAuthId: "user_1" },
          { emailAddress: "office@synergie.cc", createdUserAuthId: "user_2" },
          { emailAddress: "ohne-konto@example.com", createdUserAuthId: null },
          { emailAddress: "anna@example.com", createdUserAuthId: "user_3" },
          { emailAddress: "", createdUserAuthId: "user_4" },
          { emailAddress: "bob@example.com", createdUserAuthId: "user_5" },
        ],
        "ANNA@example.com"
      )
    ).toEqual(["office@synergie.cc", "bob@example.com"]);
  });

  it("stops at the limit", () => {
    const people = Array.from({ length: 30 }, (_, index) => ({
      emailAddress: `person${index}@example.com`,
      createdUserAuthId: `user_${index}`,
    }));
    expect(accessRequestRecipients(people, null)).toHaveLength(
      ACCESS_REQUEST_LIMITS.maxRecipients
    );
  });
});

describe("decidableSubmitsFilter", () => {
  it("finds Anfragen where the user hands out rights, by either id", () => {
    expect(
      decidableSubmitsFilter(
        { userId: "user_1", dbUserId: "db1" },
        (id) => `oid:${id}`
      )
    ).toEqual({
      members: {
        $elemMatch: {
          rights: "assignRights",
          $or: [
            { userAuthId: "user_1" },
            { userUid: { $in: ["db1", "oid:db1"] } },
          ],
        },
      },
    });
  });

  it("matches nothing without an id", () => {
    expect(decidableSubmitsFilter({ userId: "", dbUserId: null })).toEqual({
      _id: { $in: [] },
    });
  });
});

describe("canDecideAccessRequest", () => {
  const submit = {
    members: [
      { userAuthId: "user_admin", rights: ["read", "assignRights"] },
      { userAuthId: "user_writer", rights: ["read", "write"] },
    ],
  };

  it("lets the admin and members with Rechte zuteilen decide", () => {
    expect(
      canDecideAccessRequest(
        { userId: "user_x", dbUserId: "db_x", isAdmin: true },
        submit
      )
    ).toBe(true);
    expect(
      canDecideAccessRequest(
        { userId: "user_admin", dbUserId: "db_a", isAdmin: false },
        submit
      )
    ).toBe(true);
  });

  it("does not let writers decide", () => {
    expect(
      canDecideAccessRequest(
        { userId: "user_writer", dbUserId: "db_w", isAdmin: false },
        submit
      )
    ).toBe(false);
  });
});

describe("accessRequestReviewUrl", () => {
  it("links to the overview of the dashboard", () => {
    expect(
      accessRequestReviewUrl({
        origin: "https://synergie.cc/",
        locale: "at-AT",
      })
    ).toBe("https://synergie.cc/at-AT/dashboard");
  });
});
