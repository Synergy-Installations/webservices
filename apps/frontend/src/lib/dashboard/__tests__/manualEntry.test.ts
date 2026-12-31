import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

const SUBMIT = "0123456789abcdef01234567";
const OLD = "alt@example.com";
const NEW = "neu@example.com";
const ME = "222222222222222222222222";
const OLD_CUSTOMER = "333333333333333333333333";
const NEW_CUSTOMER = "444444444444444444444444";

const { me, stored, saved, joined, left, booking, revoked } = vi.hoisted(
  () => ({
    me: { accessRights: [] as string[], email: "" },
    stored: { submit: {} as any },
    saved: vi.fn(),
    /** The members, whenever they were changed. */
    joined: vi.fn(),
    left: vi.fn(),
    booking: vi.fn(),
    revoked: vi.fn(),
  })
);

vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("./operatorRoutes")).operatorRoutes()
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/portal/assignmentStore",
  () => ({
    takesPartAs: async () => null,
    changeMembers: async (_id: string, change: (members: any) => any) => {
      const members = change(stored.submit.members);
      joined(members.map((member: any) => member.userUid));
      return members;
    },
  })
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/portal/customerCompany",
  () => ({ settleCustomerCompany: async () => {} })
);
// „Kontakte“ has its own tests.
vi.mock("@com.synergy/frontend-backend-dashboard/daily/contactStore", () => ({
  relinkSubmit: async () => {},
}));
vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: "user_1" }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
  default: async () => {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: { findById: () => ({ lean: async () => stored.submit }) },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/booking", () => ({
  default: { updateMany: booking },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/invitation", () => ({
  default: {
    find: () => ({ lean: async () => [{ clerkInvitationId: "inv_1" }] }),
    updateMany: async () => {},
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/user", () => ({
  default: {
    find: ({ emailAddress }: any) => ({
      lean: async () =>
        emailAddress.$regex?.includes("alt") ||
        String(emailAddress).includes("alt")
          ? [{ _id: "333333333333333333333333" }]
          : [],
    }),
  },
}));
vi.mock("../../../app/[locale]/api/dashboard/_audit", () => ({
  setWithAudit: async (_model: unknown, _filter: unknown, update: unknown) => {
    saved(update);
    return true;
  },
}));
vi.mock("../../../app/[locale]/api/dashboard/_defaultMembers", () => ({
  resolveDefaultMembers: async () => ({
    customer: { userUid: "444444444444444444444444", userAuthId: null },
    companies: [],
  }),
}));
vi.mock("../../../app/[locale]/api/dashboard/_invitations", () => ({
  revokeClerkInvitation: revoked,
}));
vi.mock("../../../app/[locale]/api/dashboard/_memberAccounts", () => ({
  leaveSubmitContent: left,
  toObjectId: (id: string) => id,
}));
vi.mock("../../../app/[locale]/api/dashboard/_stepAssignments", () => ({}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", async () => {
  const { deriveAccess } =
    await import("@com.synergy/frontend-backend-dashboard/access");
  return {
    getAccessContextForUserId: async (userId: string) =>
      deriveAccess({
        company: OPERATOR_COMPANY,
        userId,
        dbUserId: "222222222222222222222222",
        accessRights: me.accessRights,
      }),
    getClerkEmailAddresses: async () => [me.email],
    json: (body: unknown, status = 200) => Response.json(body, { status }),
  };
});

import { PUT } from "../../../app/[locale]/api/dashboard/submits/[id]/manual/route";

const FORM = {
  firstName: "Anna",
  lastName: "Berger",
  phone: "0660 123456",
  address: "Weg 2",
  services: ["Speicher"],
  note: "",
  source: "phone",
};
const put = (body: object) =>
  PUT(
    new NextRequest("http://localhost/api", {
      method: "PUT",
      body: JSON.stringify({ ...FORM, ...body }),
    }),
    { params: { id: SUBMIT } }
  );

beforeEach(() => {
  [saved, joined, left, booking, revoked].forEach((mock) => mock.mockReset());
  me.accessRights = [];
  me.email = "firma@example.com";
  stored.submit = {
    emailAddress: OLD,
    members: [
      { userUid: ME, rights: ["read", "write", "assignRights"] },
      { userUid: OLD_CUSTOMER, rights: ["read", "write"] },
    ],
    manual: {
      ...FORM,
      address: "Weg 1",
      createdBy: { userId: "user_9", dbUserId: "9", name: "Büro" },
    },
    data: {},
  };
});

describe("who may change what was typed", () => {
  it("members with „Rechte zuteilen“; who entered it stays", async () => {
    const response = await put({
      createdBy: { name: "Jemand anders" },
      members: [],
    });
    expect(response.status).toBe(200);
    const [update] = saved.mock.calls[0];
    expect(update).toEqual({
      manual: {
        ...FORM,
        createdBy: { userId: "user_9", dbUserId: "9", name: "Büro" },
      },
    });
    expect(booking.mock.calls[0][1].$set).toMatchObject({ address: "Weg 2" });
  });

  it("not members without that right", async () => {
    stored.submit.members[0].rights = ["read", "write"];
    expect((await put({})).status).toBe(403);
    expect(saved).not.toHaveBeenCalled();
  });

  it("not the customer, even with that right", async () => {
    me.email = OLD;
    expect((await put({})).status).toBe(403);
    expect(saved).not.toHaveBeenCalled();
  });

  it("nobody in an Anfrage from the questionnaire", async () => {
    me.accessRights = ["all:*"];
    stored.submit.manual = null;
    expect((await put({})).status).toBe(404);
  });

  it("not with wrong values", async () => {
    const response = await put({ phone: "abc" });
    expect(response.status).toBe(400);
    expect((await response.json()).fields.phone).toBeTruthy();
  });
});

describe("another e-mail address", () => {
  it("is for admins only", async () => {
    const response = await put({ email: NEW, previousEmail: OLD });
    expect(response.status).toBe(403);
    expect(saved).not.toHaveBeenCalled();
    // The same address in other letters is no change.
    expect((await put({ email: "ALT@example.com" })).status).toBe(200);
    expect(saved.mock.calls[0][0]).not.toHaveProperty("emailAddress");
  });

  it("puts the new customer in place of the old one, everywhere", async () => {
    me.accessRights = ["all:*"];
    const response = await put({ email: NEW, previousEmail: OLD });
    expect(response.status).toBe(200);
    const [update] = saved.mock.calls[0];
    expect(update.emailAddress).toBe(NEW);
    expect(joined).toHaveBeenCalledWith([ME, NEW_CUSTOMER]);
    // First out of steps, conversations and folders; the address comes last,
    // so that trying again completes what failed on the way.
    expect(left.mock.calls[0][1].emailAddress).toBe(NEW);
    const [leaves, joins, saves] = [left, joined, saved].map(
      (mock) => mock.mock.invocationCallOrder[0]
    );
    expect(leaves).toBeLessThan(joins);
    expect(joins).toBeLessThan(saves);
    expect(revoked).toHaveBeenCalledWith("inv_1");
    expect(booking.mock.calls[0][1].$set.email).toBe(NEW);
  });

  it("is refused if the admin was asked about another one", async () => {
    me.accessRights = ["all:*"];
    const response = await put({ email: NEW, previousEmail: "x@example.com" });
    expect(response.status).toBe(409);
    expect((await put({ email: NEW })).status).toBe(409);
    expect(saved).not.toHaveBeenCalled();
  });

  it("can be taken away: then no customer sees the Anfrage", async () => {
    me.accessRights = ["all:*"];
    expect((await put({ email: "", previousEmail: OLD })).status).toBe(200);
    const [update] = saved.mock.calls[0];
    expect(update.emailAddress).toBe("");
    expect(joined).toHaveBeenCalledWith([ME]);
  });

  it("says so if the old address belongs to somebody who works on it", async () => {
    me.accessRights = ["all:*"];
    stored.submit.members[1].rights.push("assignRights");
    const response = await put({ email: NEW, previousEmail: OLD });
    expect((await response.json()).data.oldCustomerStays).toBe(true);
    expect(left).not.toHaveBeenCalled();
  });
});
