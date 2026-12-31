import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

const SUBMIT = "0123456789abcdef01234567";
const CHAT = "111111111111111111111111";
const DB_USER = "222222222222222222222222";
const PATH = `/user-upload/dashboard/${SUBMIT}/synergy-upload-1-plan.pdf`;
const ANSWER = "/user-upload/funnel/a-b/synergy-upload-1-dach.jpg";

const { login, rights, stored, log, storage } = vi.hoisted(() => ({
  login: { userId: "user_1" as string | null },
  rights: { accessRights: [] as string[], emails: [] as string[] },
  stored: { chat: null as any, message: null as any, submit: null as any },
  log: vi.fn(),
  storage: vi.fn(),
}));

const lean = (value: () => unknown) => ({ lean: async () => value() });
vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("./operatorRoutes")).operatorRoutes()
);
vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: login.userId }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: { findById: () => lean(() => stored.submit) },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/chat", () => ({
  default: {
    findOne: (filter: any) =>
      lean(() => (filter._id === CHAT ? stored.chat : null)),
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/message", () => ({
  default: {
    findOne: (filter: any) =>
      lean(() =>
        stored.message?.assets.some(
          (file: any) => file.filePath === filter["assets.filePath"]
        )
          ? stored.message
          : null
      ),
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/models/fileAccess", () => ({
  default: { updateOne: log },
}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", async () => {
  const { deriveAccess } =
    await import("@com.synergy/frontend-backend-dashboard/access");
  const getAccessContextForUserId = async (userId: string) =>
    deriveAccess({
      company: OPERATOR_COMPANY,
      userId,
      dbUserId: DB_USER,
      accessRights: rights.accessRights,
    });
  return {
    getAccessContextForUserId,
    getCurrentUser: async () =>
      login.userId ? getAccessContextForUserId(login.userId) : null,
    getClerkEmailAddresses: async () => rights.emails,
  };
});

import { GET } from "../../../app/[locale]/api/dashboard/submits/[id]/files/route";
import { GET as openContactFile } from "../../../app/[locale]/api/dashboard/contact-files/route";
import {
  contactFileUrl,
  submitFileUrl,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";

const open = (
  file: Partial<Parameters<typeof submitFileUrl>[0]> = {},
  options: { download?: boolean; range?: string } = {}
) =>
  GET(
    new NextRequest(
      `http://localhost${submitFileUrl(
        {
          submitId: SUBMIT,
          kind: "chat",
          itemId: CHAT,
          filePath: PATH,
          ...file,
        },
        options
      )}`,
      { headers: options.range ? { range: options.range } : {} }
    ),
    { params: { id: file.submitId ?? SUBMIT } }
  );

beforeEach(() => {
  login.userId = "user_1";
  rights.accessRights = ["all:*"];
  rights.emails = ["someone@example.com"];
  stored.submit = {
    emailAddress: "kunde@example.com",
    members: [],
    data: {
      a: {
        form: {
          b: { selected: { selectedFiles: [{ name: "Dach", uid: ANSWER }] } },
        },
      },
    },
  };
  stored.chat = { visibility: "private", members: [] };
  stored.message = { assets: [{ name: "Plan.pdf", filePath: PATH }] };
  log.mockReset().mockResolvedValue({});
  storage
    .mockReset()
    .mockImplementation(
      async () =>
        new Response("file", { headers: { "content-type": "application/pdf" } })
    );
  vi.stubGlobal("fetch", storage);
  vi.stubEnv("BUNNY_PULL_HOSTNAME", "open.example.com");
  vi.stubEnv("BUNNY_PRIVATE_HOSTNAME", "");
  vi.stubEnv("BUNNY_PRIVATE_TOKEN_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("who may open a file", () => {
  it("nobody without a login", async () => {
    login.userId = null;
    expect((await open()).status).toBe(401);
    expect(storage).not.toHaveBeenCalled();
  });

  it("not who may not read the conversation, not even as the customer", async () => {
    rights.accessRights = [];
    rights.emails = ["kunde@example.com"];
    expect((await open()).status).toBe(403);
    // Shared with everybody who takes part: now the customer may.
    stored.chat = { visibility: "public", members: [] };
    expect((await open()).status).toBe(200);
    // Somebody else's Anfrage stays closed.
    rights.emails = ["other@example.com"];
    expect((await open()).status).toBe(403);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("a Subfirma that takes part in the conversation", async () => {
    rights.accessRights = [];
    stored.chat.members = [{ userUid: DB_USER, rights: ["read"] }];
    expect((await open()).status).toBe(200);
  });

  it("the answers only with the Anfrage", async () => {
    const answer = { kind: "answers", itemId: "", filePath: ANSWER } as const;
    expect((await open(answer)).status).toBe(200);
    rights.accessRights = [];
    expect((await open(answer)).status).toBe(403);
  });
});

it("opens files of the contact form for the office only", async () => {
  const contact = (path: string) =>
    openContactFile(new NextRequest(`http://localhost${contactFileUrl(path)}`));
  const path = "/user-upload/contact-form/x/synergy-upload-1-a.pdf";
  expect((await contact(path)).status).toBe(200);
  expect((await contact(ANSWER)).status).toBe(404);
  rights.accessRights = [];
  expect((await contact(path)).status).toBe(403);
  login.userId = null;
  expect((await contact(path)).status).toBe(401);
});

describe("only files that hang there", () => {
  it.each([
    ["another file", { filePath: `${PATH}x` }],
    ["another conversation", { itemId: "333333333333333333333333" }],
    ["no id", { itemId: "abc" }],
    ["a picture of the website", { filePath: "/frontend/landingPage/a.jpg" }],
    ["another kind", { kind: "other" as any }],
    ["a file that is not in the answers", { kind: "answers" as const }],
  ])("404 for %s", async (_name, file) => {
    expect((await open(file)).status).toBe(404);
    expect(storage).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("not a file of another Anfrage that was written into a message", async () => {
    const foreign = PATH.replace(SUBMIT, "ffffffffffffffffffffffff");
    stored.message = { assets: [{ name: "x", filePath: foreign }] };
    expect((await open({ filePath: foreign })).status).toBe(404);
  });
});

describe("how the file is sent", () => {
  it("goes through the server without a private zone", async () => {
    const response = await open();
    expect(await response.text()).toBe("file");
    expect(response.headers.get("content-disposition")).toMatch(/^inline/);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(
      JSON.stringify(Array.from(response.headers.entries()))
    ).not.toContain("open.example.com");
  });

  it("passes on the parts a video player asks for and counts them once", async () => {
    storage.mockImplementation(
      async () =>
        new Response("part", {
          status: 206,
          headers: {
            "content-type": "video/mp4",
            "content-range": "bytes 10-13/100",
          },
        })
    );
    const response = await open({}, { range: "bytes=10-13" });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 10-13/100");
    expect(storage.mock.calls[0][1].headers.Range).toBe("bytes=10-13");
    expect(log).not.toHaveBeenCalled();
    await open({}, { range: "bytes=0-9" });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("never shows a web page inside the dashboard", async () => {
    storage.mockResolvedValue(
      new Response("<script>", { headers: { "content-type": "text/html" } })
    );
    const response = await open();
    expect(response.headers.get("content-disposition")).toMatch(/^attachment/);
  });

  it("sends to a signed address, but downloads with the right name", async () => {
    vi.stubEnv("BUNNY_PRIVATE_HOSTNAME", "private.example.com");
    vi.stubEnv("BUNNY_PRIVATE_TOKEN_KEY", "key");
    const response = await open();
    expect(response.status).toBe(302);
    const address = new URL(response.headers.get("location")!);
    expect(address.host).toBe("private.example.com");
    const left = Number(address.searchParams.get("expires")) - Date.now() / 1e3;
    expect(left).toBeGreaterThan(290);
    expect(left).toBeLessThanOrEqual(300);
    expect(storage).not.toHaveBeenCalled();

    const download = await open({}, { download: true });
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toContain(
      'attachment; filename="Plan.pdf"'
    );
    expect(log.mock.calls.map(([filter]) => filter.action)).toEqual([
      "view",
      "download",
    ]);
  });

  it("opens the file even if the log fails, and says so if the storage does", async () => {
    log.mockRejectedValue(new Error("no database"));
    expect((await open()).status).toBe(200);
    storage.mockResolvedValue(new Response("", { status: 500 }));
    const response = await open();
    expect(response.status).toBe(502);
    expect(await response.text()).toContain("noch einmal");
    storage.mockResolvedValue(new Response("", { status: 404 }));
    expect((await open()).status).toBe(404);
  });
});
