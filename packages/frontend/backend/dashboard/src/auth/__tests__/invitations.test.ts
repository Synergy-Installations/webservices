import { describe, it, expect } from "vitest";
import { OPERATOR_COMPANY } from "../../platform/companyRules";
import { deriveAccess } from "../access";
import {
  addMemberRights,
  canInviteToSubmit,
  checkInvitationLimits,
  customerFromForm,
  emailAddressRegex,
  hasAllRights,
  INVITATION_LIMITS,
  invitationLimitMessage,
  invitationLinks,
  memberLinkUpdate,
  normalizeEmailAddress,
  normalizeInvitationRights,
  parseInvitationInput,
  personLabel,
  removeMember,
  splitName,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "../invitations";

const ctx = (over: Partial<Parameters<typeof deriveAccess>[0]> = {}) =>
  deriveAccess({
    userId: "user_1",
    dbUserId: "db1",
    company: OPERATOR_COMPANY,
    ...over,
  });

const minutes = (n: number) => n * 60 * 1000;
const NOW = new Date("2026-12-09T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe("canInviteToSubmit", () => {
  const submit = {
    members: [
      { userAuthId: "user_1", rights: ["read", "write"] },
      { userUid: "db2", rights: ["read", "assignRights"] },
    ],
  };

  it("admins and members with Rechte zuteilen may invite", () => {
    expect(canInviteToSubmit(ctx({ accessRights: ["all:*"] }), {})).toBe(true);
    expect(
      canInviteToSubmit(ctx({ userId: "user_2", dbUserId: "db2" }), submit)
    ).toBe(true);
  });

  it("a customer or writer without Rechte zuteilen may not", () => {
    expect(canInviteToSubmit(ctx(), submit)).toBe(false);
    expect(
      canInviteToSubmit(ctx({ userId: "user_3", dbUserId: "db3" }), {})
    ).toBe(false);
    expect(canInviteToSubmit(ctx({ accessRights: ["submit:*"] }), {})).toBe(
      false
    );
  });
});

describe("normalizeEmailAddress", () => {
  it("trims and writes in lower case", () => {
    expect(normalizeEmailAddress("  Anna.Berger@Example.AT ")).toBe(
      "anna.berger@example.at"
    );
  });

  it("refuses what is not an e-mail address", () => {
    for (const value of [
      "",
      "   ",
      "anna",
      "anna@",
      "@example.at",
      "anna@example",
      "an na@example.at",
      null,
      42,
      `${"a".repeat(250)}@example.at`,
    ]) {
      expect(normalizeEmailAddress(value)).toBeNull();
    }
  });
});

describe("emailAddressRegex", () => {
  it("matches exactly this address in any case, no wildcards", () => {
    const { $regex, $options } = emailAddressRegex("a.b+c@x.at");
    const regex = new RegExp($regex, $options);
    expect(regex.test("A.B+C@X.AT")).toBe(true);
    expect(regex.test("aXb+c@x.at")).toBe(false);
    expect(regex.test("a.b+c@x.at.evil")).toBe(false);
  });
});

describe("parseInvitationInput", () => {
  it("refuses an invalid e-mail address with a German message", () => {
    expect(parseInvitationInput({ emailAddress: "nope" })).toEqual({
      error: "Bitte eine gültige E-Mail-Adresse angeben.",
    });
    expect(parseInvitationInput(null)).toHaveProperty("error");
    expect(parseInvitationInput("anna@example.at")).toHaveProperty("error");
  });

  it("reads e-mail, name and rights", () => {
    expect(
      parseInvitationInput({
        emailAddress: " Anna@Example.at",
        name: "  Anna   Maria Berger ",
        rights: ["assignRights", "write"],
      })
    ).toEqual({
      emailAddress: "anna@example.at",
      firstName: "Anna",
      lastName: "Maria Berger",
      rights: ["read", "write", "assignRights"],
    });
  });

  it("without rights: read and write", () => {
    expect(parseInvitationInput({ emailAddress: "anna@example.at" })).toEqual({
      emailAddress: "anna@example.at",
      firstName: null,
      lastName: null,
      rights: ["read", "write"],
    });
    // Chosen on purpose: read only stays possible.
    expect(
      parseInvitationInput({ emailAddress: "anna@example.at", rights: [] })
    ).toHaveProperty("rights", ["read"]);
  });
});

describe("normalizeInvitationRights", () => {
  it("always includes read, drops unknown and admin rights", () => {
    expect(normalizeInvitationRights(undefined)).toEqual(["read"]);
    expect(normalizeInvitationRights(["all:*", "write:chats", 1])).toEqual([
      "read",
    ]);
    expect(normalizeInvitationRights(["write", "write"])).toEqual([
      "read",
      "write",
    ]);
  });
});

describe("splitName", () => {
  it("first word is the first name", () => {
    expect(splitName("Anna")).toEqual({ firstName: "Anna", lastName: null });
    expect(splitName("")).toEqual({ firstName: null, lastName: null });
    expect(splitName(undefined)).toEqual({ firstName: null, lastName: null });
  });
});

describe("checkInvitationLimits", () => {
  it("allows the first mail", () => {
    expect(
      checkInvitationLimits({ now: NOW, submitSends: [], addressSends: [] })
    ).toEqual({ ok: true });
  });

  it("the same address at most once in 10 minutes", () => {
    const result = checkInvitationLimits({
      now: NOW,
      submitSends: [],
      addressSends: [ago(minutes(4))],
    });
    expect(result).toEqual({
      ok: false,
      reason: "address",
      retryAfterSeconds: 6 * 60,
    });
    expect(
      checkInvitationLimits({
        now: NOW,
        submitSends: [],
        addressSends: [ago(minutes(10))],
      })
    ).toEqual({ ok: true });
  });

  it("at most 30 mails per project and hour", () => {
    const sends = (count: number, start: number) =>
      Array.from({ length: count }, (_, i) => ago(minutes(start - i)));
    expect(
      checkInvitationLimits({
        now: NOW,
        submitSends: sends(29, 50),
        addressSends: [],
      })
    ).toEqual({ ok: true });

    const full = checkInvitationLimits({
      now: NOW,
      submitSends: sends(30, 50),
      addressSends: [],
    });
    // The oldest counted mail (50 minutes ago) is an hour old in 10 minutes.
    expect(full).toEqual({
      ok: false,
      reason: "submit",
      retryAfterSeconds: 10 * 60,
    });
  });

  it("mails older than an hour do not count", () => {
    const old = Array.from({ length: 40 }, (_, i) => ago(minutes(61 + i)));
    expect(
      checkInvitationLimits({ now: NOW, submitSends: old, addressSends: [] })
    ).toEqual({ ok: true });
  });

  it("explains the refusal in German", () => {
    expect(
      invitationLimitMessage({
        ok: false,
        reason: "address",
        retryAfterSeconds: 61,
      })
    ).toContain("in 2 Minuten");
    expect(
      invitationLimitMessage({
        ok: false,
        reason: "submit",
        retryAfterSeconds: 10,
      })
    ).toContain(`${INVITATION_LIMITS.perSubmitPerHour} Einladungen`);
  });
});

describe("addMemberRights", () => {
  const modifiedAt = new Date("2026-01-01T00:00:00Z");

  it("adds a new member by Mongo user id, without a Clerk id", () => {
    expect(
      addMemberRights(
        [{ userUid: "db1", userAuthId: "user_1", rights: ["read"] }],
        { userUid: "db9", userAuthId: null, rights: ["read", "write"] },
        NOW
      )
    ).toEqual([
      { userUid: "db1", userAuthId: "user_1", rights: ["read"] },
      { userUid: "db9", rights: ["read", "write"], modifiedAt: NOW },
    ]);
  });

  it("only adds rights to an existing member, never removes", () => {
    expect(
      addMemberRights(
        [
          {
            userUid: "db9",
            rights: ["read", "assignRights"],
            modifiedAt,
          } as never,
        ],
        { userUid: "db9", userAuthId: "user_9", rights: ["read", "write"] },
        NOW
      )
    ).toEqual([
      {
        userUid: "db9",
        userAuthId: "user_9",
        rights: ["read", "write", "assignRights"],
        modifiedAt: NOW,
      },
    ]);
  });

  it("finds old entries by Clerk id and keeps old rights", () => {
    expect(
      addMemberRights(
        [{ userAuthId: "user_9", rights: ["write:chats"] }],
        { userUid: "db9", userAuthId: "user_9", rights: ["read"] },
        NOW
      )
    ).toEqual([
      {
        userUid: "db9",
        userAuthId: "user_9",
        rights: ["read", "write:chats"],
        modifiedAt: NOW,
      },
    ]);
  });

  it("hasAllRights says when nothing would change", () => {
    const members = [{ userUid: "db9", rights: ["read", "write"] }];
    expect(hasAllRights(members, "db9", ["read"])).toBe(true);
    expect(hasAllRights(members, "db9", ["read", "assignRights"])).toBe(false);
    expect(hasAllRights(members, "db8", ["read"])).toBe(false);
  });

  it("removeMember takes out only this user", () => {
    expect(
      removeMember(
        [
          { userUid: "db1", rights: ["read"] },
          { userUid: "db9", rights: ["read"] },
        ],
        "db9"
      )
    ).toEqual([{ userUid: "db1", rights: ["read"] }]);
  });
});

describe("memberLinkUpdate (an account takes a pre-created user over)", () => {
  it("adds the Clerk id to member entries of these users without one", () => {
    const toObjectId = (id: string) => ({ oid: id });
    expect(
      memberLinkUpdate(["db9", "db7", "db9"], "user_9", toObjectId)
    ).toEqual({
      filter: {
        members: {
          $elemMatch: {
            userUid: {
              $in: ["db9", { oid: "db9" }, "db7", { oid: "db7" }],
            },
            userAuthId: { $in: [null, ""] },
          },
        },
      },
      update: { $set: { "members.$[member].userAuthId": "user_9" } },
      options: {
        arrayFilters: [
          {
            "member.userUid": {
              $in: ["db9", { oid: "db9" }, "db7", { oid: "db7" }],
            },
            "member.userAuthId": { $in: [null, ""] },
          },
        ],
      },
    });
  });

  it("never touches entries that already belong to an account", () => {
    const { options } = memberLinkUpdate(["db9"], "user_9");
    expect(options.arrayFilters[0]["member.userAuthId"]).toEqual({
      $in: [null, ""],
    });
  });
});

describe("invitationLinks", () => {
  it("project page and sign-up that leads back to it, on the same host", () => {
    expect(
      invitationLinks({
        origin: "https://preview.example.app/",
        locale: "at-AT",
        submitId: "abc123",
      })
    ).toEqual({
      projectUrl:
        "https://preview.example.app/at-AT/dashboard/submits/abc123/steps",
      signUpUrl:
        "https://preview.example.app/at-AT/sign-up?redirect_url=https%3A%2F%2Fpreview.example.app%2Fat-AT%2Fdashboard%2Fsubmits%2Fabc123%2Fsteps",
    });
  });
});

describe("submitHeading", () => {
  const data = {
    contact: {
      form: {
        a: { uid: "submit-form-name", selected: { inputValue: " Berger " } },
      },
    },
  };

  it("like the project page: title and name, else name, else Projekt", () => {
    expect(submitHeading({ title: "Dachsanierung", data })).toBe(
      "Dachsanierung – Berger"
    );
    expect(submitHeading({ title: "", data })).toBe("Berger");
    expect(submitHeading({ title: "Dach" })).toBe("Dach");
    expect(submitHeading({})).toBe("Projekt");
  });

  it("the fields to load are enough, also for one entered by hand", () => {
    const load = (submit: Record<string, unknown>) =>
      Object.fromEntries(
        SUBMIT_HEADING_FIELDS.split(" ").map((field) => [field, submit[field]])
      );
    const manual = { firstName: "Anna", lastName: "Berger" };
    expect(submitHeading(load({ title: "Dach", manual, note: "x" }))).toBe(
      "Dach – Anna Berger"
    );
    expect(submitHeading(load({ title: "Dach", data }))).toBe("Dach – Berger");
  });
});

describe("personLabel", () => {
  it("name, else e-mail address", () => {
    expect(personLabel({ firstName: "Anna", lastName: "Berger" })).toBe(
      "Anna Berger"
    );
    expect(personLabel({ firstName: " ", emailAddress: "a@x.at" })).toBe(
      "a@x.at"
    );
    expect(personLabel(null)).toBe("");
  });
});

describe("customerFromForm", () => {
  it("reads name and phone from the answers of the questionnaire", () => {
    const data = {
      submit: {
        form: {
          a: {
            uid: "submit-form-name",
            selected: { inputValue: "Anna Maria Berger" },
          },
          b: {
            uid: "submit-form-telephone",
            selected: { inputValue: " +43 1 234 " },
          },
        },
      },
    };
    expect(customerFromForm(data)).toEqual({
      firstName: "Anna",
      lastName: "Maria Berger",
      phoneNumber: "+43 1 234",
    });
  });

  it("is empty without answers", () => {
    for (const data of [null, undefined, "text", {}, { submit: {} }]) {
      expect(customerFromForm(data)).toEqual({
        firstName: null,
        lastName: null,
        phoneNumber: null,
      });
    }
  });
});
