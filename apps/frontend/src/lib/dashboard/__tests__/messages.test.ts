import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

const SUBMIT = "0123456789abcdef01234567";
const CHAT = "111111111111111111111111";
const STEP = "555555555555555555555555";
const ME = "222222222222222222222222";
const OTHER = "333333333333333333333333";
const MESSAGE = "444444444444444444444444";
const ID = "0123456789abcdef0123456789abcdef";

const { me, db, on, mail, event, audit, queries } = vi.hoisted(() => ({
  me: { accessRights: [] as string[] },
  db: {
    messages: [] as any[],
    reads: [] as any[],
    chatMembers: [] as any[],
  },
  on: { features: true },
  mail: vi.fn(),
  event: vi.fn(),
  audit: vi.fn(),
  queries: vi.fn(),
}));

vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("./operatorRoutes")).operatorRoutes()
);
vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: "user_1" }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
  default: async () => {},
}));
const { place, lean } = vi.hoisted(() => {
  const lean = (value: () => unknown) => ({ lean: async () => value() });
  const place = (id: string) => ({
    default: {
      findOne: (filter: any) =>
        lean(() =>
          filter._id === id
            ? { visibility: "private", members: db.chatMembers }
            : null
        ),
      distinct: async (_field: string, filter: any) => {
        queries("places");
        return filter._id.$in.filter((other: string) => other === id);
      },
    },
  });
  return { place, lean };
});
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: {
    findById: () =>
      lean(() => ({ emailAddress: "kunde@example.com", members: [] })),
    distinct: async () => {
      queries("submits");
      return ["0123456789abcdef01234567"];
    },
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/chat", () =>
  place("111111111111111111111111")
);
vi.mock("@com.synergy/frontend-backend-dashboard/step", () =>
  place("555555555555555555555555")
);
vi.mock("@com.synergy/frontend-backend-dashboard/message", () => ({
  default: {
    find: () => {
      queries("messages");
      return lean(() => db.messages);
    },
    findOne: (filter: any) => {
      const found = () =>
        db.messages.find((message) =>
          filter.clientId
            ? message.clientId === filter.clientId &&
              message.sentByUserId === filter.sentByUserId
            : message._id === filter._id
        ) ?? null;
      return { ...lean(found), then: (done: any) => done(found()) };
    },
    create: async (doc: any) => {
      // What the unique index does.
      const isThere = db.messages.some(
        (message) =>
          doc.clientId &&
          message.clientId === doc.clientId &&
          message.sentByUserId === doc.sentByUserId
      );
      if (isThere) throw Object.assign(new Error("duplicate"), { code: 11000 });
      const message = { _id: `m${db.messages.length}`, ...doc };
      db.messages.push(message);
      return message;
    },
    updateOne: async (filter: any, update: any) => {
      const message = db.messages.find(({ _id }) => _id === filter._id);
      Object.assign(message, update.$set);
    },
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/portal/sampleProject", () => ({
  findSample: async () => {
    queries("sample");
    return null;
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/models/messageRead", () => ({
  default: {
    find: () => {
      queries("reads");
      return lean(() => db.reads);
    },
    updateOne: async (filter: any, update: any) => {
      db.reads.push({ ...filter, ...update.$max });
    },
  },
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/sendMessageNotification",
  () => ({ default: mail })
);
vi.mock("@com.synergy/frontend-backend-dashboard/platform/events", () => ({
  emitEvent: event,
}));
vi.mock("../../../app/[locale]/api/dashboard/_audit", () => ({
  recordAudit: async () => {},
  recordChanges: audit,
}));
vi.mock("../../../app/[locale]/api/dashboard/_ownProjects", () => ({
  inOtherCompanies: async () => [],
}));
vi.mock("../../../app/[locale]/api/dashboard/_features", () => ({
  requireFeature: async () =>
    on.features ? null : Response.json({}, { status: 404 }),
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  // „Mitteilungen“ are off; noticeRoutes.test.ts has them on.
  () => ({ isFeatureOn: async () => false })
);
vi.mock("../../../app/[locale]/api/dashboard/_invitations", () => ({
  linkLocale: () => "at-AT",
}));
vi.mock("../../../app/[locale]/api/dashboard/_memberAccounts", () => ({
  toObjectId: (id: string) => id,
}));
vi.mock("../../../app/[locale]/api/dashboard/_stepAssignments", () => ({}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", async () => {
  const { canReadContent, deriveAccess } =
    await import("@com.synergy/frontend-backend-dashboard/access");
  const getAccessContextForUserId = async (userId: string) =>
    deriveAccess({
      company: OPERATOR_COMPANY,
      userId,
      dbUserId: "222222222222222222222222",
      accessRights: me.accessRights,
    });
  return {
    getAccessContextForUserId,
    requireUser: async () => ({ ctx: await getAccessContextForUserId("u") }),
    getClerkEmailAddresses: async () => ["firma@example.com"],
    readableContentFilterFor: async () => ({ $or: [] }),
    userCanReadContent: async (userId: string, _s: any, content: any) =>
      canReadContent(
        await getAccessContextForUserId(userId),
        content,
        "messages",
        async () => false
      ),
    json: (body: unknown, status = 200) => Response.json(body, { status }),
  };
});

import { POST as send } from "../../../app/[locale]/api/dashboard/submits/[id]/chats/[chatId]/messages/route";
import { POST as markRead } from "../../../app/[locale]/api/dashboard/submits/[id]/messages/read/route";
import { DELETE as takeBack } from "../../../app/[locale]/api/dashboard/submits/[id]/messages/[messageId]/route";
import { GET as countUnread } from "../../../app/[locale]/api/dashboard/messages/unread/route";

const request = (method: string, body?: object) =>
  new NextRequest("http://localhost/api", {
    method,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const post = (body: object) =>
  send(request("POST", body), { params: { id: SUBMIT, chatId: CHAT } });
const remove = () =>
  takeBack(request("DELETE"), { params: { id: SUBMIT, messageId: MESSAGE } });

beforeEach(() => {
  me.accessRights = [];
  on.features = true;
  db.messages = [];
  db.reads = [];
  db.chatMembers = [
    { userUid: ME, rights: ["read", "write", "write:messages"] },
  ];
  [mail, event, audit, queries].forEach((mock) => mock.mockReset());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sending", () => {
  it("stores and mails a message once, however often it arrives", async () => {
    const message = { message: "Hallo", clientId: ID };
    expect((await post(message)).status).toBe(201);
    const again = await post(message);
    expect(again.status).toBe(200);
    expect((await again.json()).data._id).toBe("m0");
    expect(db.messages).toHaveLength(1);
    expect(mail).toHaveBeenCalledTimes(1);
    expect(event.mock.calls).toEqual([
      [
        "messageCreated",
        {
          submitId: SUBMIT,
          byUserId: ME,
          messageId: "m0",
          chatId: CHAT,
          stepId: null,
        },
      ],
    ]);
  });

  it("also when both arrive at the same moment", async () => {
    const message = { message: "Hallo", clientId: ID };
    const answers = await Promise.all([post(message), post(message)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect(db.messages).toHaveLength(1);
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it("keeps the same text twice if it was written twice", async () => {
    await post({ message: "ok", clientId: ID });
    await post({ message: "ok", clientId: ID.replace("0", "1") });
    await post({ message: "ok" });
    expect(db.messages).toHaveLength(3);
  });

  it("is refused without „Schreiben“", async () => {
    db.chatMembers = [{ userUid: ME, rights: ["read"] }];
    expect((await post({ message: "Hallo" })).status).toBe(403);
    expect(db.messages).toHaveLength(0);
  });
});

describe("taking back", () => {
  const stored = (sentByUserId: string) => ({
    _id: MESSAGE,
    sentByUserId,
    chatId: CHAT,
    message: "Geheim",
    assets: [{ name: "a" }],
    createdAt: new Date("2026-01-10T08:00:00Z"),
  });

  it("removes text and files of the own message", async () => {
    db.messages = [stored(ME)];
    expect((await remove()).status).toBe(200);
    expect(db.messages[0]).toMatchObject({ message: "", assets: [] });
    expect(db.messages[0].deletedAt).toBeInstanceOf(Date);
    expect(audit).not.toHaveBeenCalled();
  });

  it("of others only for admins, noted without the text", async () => {
    db.messages = [stored(OTHER)];
    expect((await remove()).status).toBe(403);
    expect(db.messages[0].message).toBe("Geheim");
    me.accessRights = ["all:*"];
    expect((await remove()).status).toBe(200);
    expect(JSON.stringify(audit.mock.calls)).toContain("10.01.2026");
    expect(JSON.stringify(audit.mock.calls)).not.toContain("Geheim");
  });

  it("not while the function is off", async () => {
    on.features = false;
    db.messages = [stored(ME)];
    expect((await remove()).status).toBe(404);
    expect(db.messages[0].message).toBe("Geheim");
  });
});

describe("unread", () => {
  const unread = async () =>
    (await (await countUnread(request("GET"))).json()).data;
  const from = (count: number, fields: object) =>
    Array.from({ length: count }, () => ({
      submitId: SUBMIT,
      createdAt: new Date("2026-01-10T08:00:00Z"),
      ...fields,
    }));

  it("needs the same few queries for one message and for many", async () => {
    db.messages = from(1, { chatId: CHAT });
    await unread();
    const few = queries.mock.calls.length;
    queries.mockClear();
    db.messages = [
      ...from(40, { chatId: CHAT }),
      ...from(40, { stepId: STEP, chatId: OTHER }),
    ];
    expect(await unread()).toEqual({
      [SUBMIT]: { chats: 40, steps: 40, places: { [CHAT]: 40, [STEP]: 40 } },
    });
    expect(queries.mock.calls.length).toBe(few);
  });

  it("leaves out what the person may not read", async () => {
    db.messages = from(2, { chatId: OTHER });
    expect(await unread()).toEqual({});
  });

  it("is gone after opening the conversation", async () => {
    db.messages = from(2, { chatId: CHAT });
    const response = await markRead(
      request("POST", { chatId: CHAT, upTo: "2026-01-10T08:00:00Z" }),
      { params: { id: SUBMIT } }
    );
    expect(response.status).toBe(200);
    expect(await unread()).toEqual({});
  });

  it("nobody marks a conversation they may not read", async () => {
    db.chatMembers = [];
    const response = await markRead(
      request("POST", { chatId: CHAT, upTo: "2026-01-10T08:00:00Z" }),
      { params: { id: SUBMIT } }
    );
    expect(response.status).toBe(403);
    expect(db.reads).toHaveLength(0);
  });
});
