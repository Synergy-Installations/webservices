import { describe, it, expect } from "vitest";
import {
  addedMemberIds,
  dashboardLinks,
  idsOutsideProject,
  messageRecipientIds,
  officeMissesMessage,
} from "../participants";

const ADMIN = "64b7f0c2a1b2c3d4e5f60701";
const SUB = "64b7f0c2a1b2c3d4e5f60702";
const GUEST = "64b7f0c2a1b2c3d4e5f60703";
const PROJECT = "64b7f0c2a1b2c3d4e5f60704";

const member = (userUid: string, rights: string[]) => ({ userUid, rights });

describe("messageRecipientIds", () => {
  const step = {
    visibility: "private",
    members: [
      member(ADMIN, ["read", "messages", "documents", "edit"]),
      member(SUB, ["read", "messages", "documents"]),
      member(GUEST, ["assignRights"]),
    ],
  };

  it("the step's readers, never the sender", () => {
    expect(messageRecipientIds({ content: step, senderDbUserId: SUB })).toEqual(
      [ADMIN]
    );
    expect(
      messageRecipientIds({ content: step, senderDbUserId: ADMIN })
    ).toEqual([SUB]);
  });

  it("members of the Anfrage only for public steps", () => {
    const submitMembers = [member(PROJECT, ["read"]), member(SUB, ["read"])];
    expect(
      messageRecipientIds({ content: step, submitMembers, senderDbUserId: SUB })
    ).toEqual([ADMIN]);
    expect(
      messageRecipientIds({
        content: { ...step, visibility: "public" },
        submitMembers,
        senderDbUserId: SUB,
      }).sort()
    ).toEqual([ADMIN, PROJECT].sort());
  });

  it("ids as ObjectId-like values, each once", () => {
    const oid = { toString: () => ADMIN };
    expect(
      messageRecipientIds({
        content: {
          members: [
            { userUid: oid, rights: ["read"] },
            member(ADMIN, ["read"]),
          ],
        },
      })
    ).toEqual([ADMIN]);
  });
});

describe("officeMissesMessage", () => {
  const customer = { accessRights: [] };
  const sub = {};

  it("a customer or Subfirma writes and nobody in the office gets it", () => {
    expect(officeMissesMessage({ sender: customer, recipients: [] })).toBe(
      true
    );
    expect(officeMissesMessage({ sender: sub, recipients: [customer] })).toBe(
      true
    );
    expect(officeMissesMessage({ sender: null, recipients: [] })).toBe(true);
  });

  it("someone in the office gets it or wrote it", () => {
    for (const right of ["all:*", "all:submits", "submit:*"]) {
      const office = { accessRights: [right] };
      expect(
        officeMissesMessage({ sender: sub, recipients: [customer, office] })
      ).toBe(false);
      expect(officeMissesMessage({ sender: office, recipients: [sub] })).toBe(
        false
      );
    }
  });
});

describe("addedMemberIds", () => {
  it("only who is new, not who added them", () => {
    const before = [member(ADMIN, ["read"])];
    const after = [
      member(ADMIN, ["read", "edit"]),
      member(SUB, ["read"]),
      member(GUEST, ["read"]),
    ];
    expect(addedMemberIds(before, after, GUEST)).toEqual([SUB]);
    expect(addedMemberIds(undefined, after, null)).toEqual([ADMIN, SUB, GUEST]);
  });
});

describe("idsOutsideProject", () => {
  const CUSTOMER = "64b7f0c2a1b2c3d4e5f60705";
  const project = {
    submitMembers: [member(PROJECT, ["read"]), member(SUB, ["read", "write"])],
    customerId: CUSTOMER,
    assignedByDbUserId: ADMIN,
  };

  it("members of the Anfrage, the customer and who assigns are fine", () => {
    expect(idsOutsideProject([PROJECT, SUB, CUSTOMER, ADMIN], project)).toEqual(
      []
    );
  });

  it("everyone else is outside", () => {
    expect(idsOutsideProject([SUB, GUEST], project)).toEqual([GUEST]);
    expect(idsOutsideProject([GUEST], {})).toEqual([GUEST]);
  });
});

describe("dashboardLinks", () => {
  it("paths of the dashboard, with language", () => {
    const links = dashboardLinks({
      origin: "https://vorschau.example.com/",
      locale: "at-AT",
      submitId: "s1",
    });
    expect(links.stepChatUrl("st1")).toBe(
      "https://vorschau.example.com/at-AT/dashboard/submits/s1/steps/st1/chat"
    );
    expect(links.chatUrl("c1")).toBe(
      "https://vorschau.example.com/at-AT/dashboard/submits/s1/chats/c1/messages"
    );
    expect(links.signUpUrl(links.stepUrl("st1"))).toBe(
      "https://vorschau.example.com/at-AT/sign-up?redirect_url=" +
        encodeURIComponent(
          "https://vorschau.example.com/at-AT/dashboard/submits/s1/steps/st1/general"
        )
    );
  });
});
