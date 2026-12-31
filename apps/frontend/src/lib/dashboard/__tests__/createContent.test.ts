import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

const SUBMIT = "0123456789abcdef01234567";
const ME = "222222222222222222222222";
const OTHER = "333333333333333333333333";
const CUSTOMER = "kunde@example.com";

const { stored, me, created } = vi.hoisted(() => ({
  stored: { members: [] as any[] },
  me: { accessRights: [] as string[], email: "" },
  created: vi.fn(),
}));

vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("./operatorRoutes")).operatorRoutes()
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/portal/assignmentStore",
  () => ({ isGuestWorker: async () => false })
);
vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: "user_1" }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
  default: async () => {},
}));
// The answer with the step asks whether tasks are switched on.
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  () => ({ isFeatureOn: async () => false })
);
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: {
    findById: () => ({
      lean: async () => ({
        emailAddress: "kunde@example.com",
        members: stored.members,
      }),
    }),
  },
}));
const model = vi.hoisted(() => () => ({
  default: {
    create: async (doc: unknown) => {
      created(doc);
      return { _id: "444444444444444444444444", ...(doc as object) };
    },
    findOne: () => ({ sort: () => ({ lean: async () => null }) }),
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/step", () => model());
vi.mock("@com.synergy/frontend-backend-dashboard/chat", () => model());
vi.mock("@com.synergy/frontend-backend-dashboard/user", () => ({
  default: {
    find: () => ({ lean: async () => [{ _id: "333333333333333333333333" }] }),
  },
}));
vi.mock("../../../app/[locale]/api/dashboard/_audit", () => ({
  recordAudit: async () => {},
}));
vi.mock("../../../app/[locale]/api/dashboard/_invitations", () => ({
  linkLocale: () => "at-AT",
}));
vi.mock("../../../app/[locale]/api/dashboard/_memberAccounts", () => ({
  findCustomerId: async () => null,
}));
vi.mock("../../../app/[locale]/api/dashboard/_stepAssignments", () => ({
  sendStepAssignmentMails: async () => {},
}));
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

import { POST as addStep } from "../../../app/[locale]/api/dashboard/submits/[id]/steps/route";
import { POST as addChat } from "../../../app/[locale]/api/dashboard/submits/[id]/chats/route";

const post = (handler: typeof addStep, body: object): Promise<Response> =>
  handler(
    new NextRequest("http://localhost/api", {
      method: "POST",
      body: JSON.stringify({ title: "Neu", ...body }),
    }),
    { params: { id: SUBMIT } }
  );

beforeEach(() => {
  created.mockClear();
  me.accessRights = [];
  me.email = "firma@example.com";
  stored.members = [{ userUid: ME, rights: ["read", "write"] }];
});

describe("new step", () => {
  it("is refused for the customer with a sentence", async () => {
    me.email = CUSTOMER;
    const response = await post(addStep, {});
    expect(response.status).toBe(403);
    expect((await response.json()).error).toMatch(/^Schritte legt das Büro an/);
    expect(created).not.toHaveBeenCalled();
  });

  it("works for a Subfirma with „Schreiben“ only, and for admins", async () => {
    expect((await post(addStep, {})).status).toBe(201);
    stored.members = [{ userUid: ME, rights: ["read"] }];
    expect((await post(addStep, {})).status).toBe(403);
    me.accessRights = ["all:*"];
    expect((await post(addStep, {})).status).toBe(201);
  });
});

describe("new conversation", () => {
  it("stays possible for the customer, but never for other people", async () => {
    me.email = CUSTOMER;
    stored.members = [];
    const response = await post(addChat as typeof addStep, {
      members: [{ userUid: OTHER, rights: ["read"] }],
    });
    expect(response.status).toBe(201);
    const [chat] = created.mock.calls[0];
    expect(chat.visibility).toBe("private");
    expect(chat.members.map((member: any) => member.userUid)).toEqual([ME]);
  });

  it("is for everybody in the Anfrage if that was chosen", async () => {
    await post(addChat as typeof addStep, { visibility: "public" });
    expect(created.mock.calls[0][0].visibility).toBe("public");
  });
});
