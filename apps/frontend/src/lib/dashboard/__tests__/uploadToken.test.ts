import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OPERATOR_COMPANY } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";

const SUBMIT = "0123456789abcdef01234567";
const PLACE = "111111111111111111111111";
const DB_USER = "222222222222222222222222";

const { stored, user } = vi.hoisted(() => {
  process.env.BUNNY_UPLOAD_ENDPOINT = "https://upload.example.com";
  process.env.UPLOAD_TOKEN_SECRET = "secret";
  return {
    stored: { submit: null as any, place: null as any },
    user: { accessRights: [] as string[] },
  };
});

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
}));
const model = (find: () => unknown) => ({
  default: {
    findById: () => ({ lean: async () => find() }),
    findOne: () => ({ lean: async () => find() }),
  },
});
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () =>
  model(() => stored.submit)
);
for (const name of ["step", "chat", "vault"]) {
  vi.doMock(`@com.synergy/frontend-backend-dashboard/${name}`, () =>
    model(() => stored.place)
  );
}
vi.mock("../../../app/[locale]/api/dashboard/_auth", async () => {
  const { deriveAccess } =
    await import("@com.synergy/frontend-backend-dashboard/access");
  return {
    getAccessContextForUserId: async (userId: string) =>
      deriveAccess({
        company: OPERATOR_COMPANY,
        userId,
        dbUserId: DB_USER,
        accessRights: user.accessRights,
      }),
    getClerkEmailAddresses: async () => ["guest@example.com"],
    json: (body: unknown, status = 200) => Response.json(body, { status }),
  };
});

const route = () =>
  import("../../../app/[locale]/api/dashboard/submits/[id]/upload-token/route");
// Loading it is slow when everything runs at once.
beforeAll(route, 30_000);

const ask = async (place: Record<string, string>) => {
  const { POST } = await route();
  return POST(
    new NextRequest("http://localhost/api", {
      method: "POST",
      body: JSON.stringify({ filename: "a.pdf", size: 1, ...place }),
    }),
    { params: { id: SUBMIT } }
  );
};
const member = (...rights: string[]) => ({ userUid: DB_USER, rights });

beforeEach(() => {
  user.accessRights = [];
  stored.submit = {
    emailAddress: "kunde@example.com",
    members: [member("read")],
  };
  stored.place = { visibility: "private", members: [] };
});

describe.each(["stepId", "chatId", "vaultId"])("upload into %s", (key) => {
  const place = { [key]: PLACE };

  it("gives no address for „Lesen“ alone", async () => {
    stored.place.members = [member("read")];
    expect((await ask(place)).status).toBe(403);
    stored.place.visibility = "public";
    expect((await ask(place)).status).toBe(403);
  });

  it("needs „Dokumente“ there, „Schreiben“ in messages is not enough", async () => {
    stored.place.members = [member("read", "messages")];
    expect((await ask(place)).status).toBe(403);
    stored.place.members = [member("read", "documents")];
    const response = await ask(place);
    expect(response.status).toBe(200);
    expect((await response.json()).path).toContain(
      `user-upload/dashboard/${SUBMIT}`
    );
  });

  it("answers 404 if it is not part of this Anfrage", async () => {
    stored.place = null;
    expect((await ask(place)).status).toBe(404);
  });
});

it("without a place the right to write in the Anfrage is needed", async () => {
  expect((await ask({})).status).toBe(403);
  stored.submit.members = [member("read", "write")];
  expect((await ask({})).status).toBe(200);
  user.accessRights = ["all:submits"];
  stored.submit.members = [];
  expect((await ask({})).status).toBe(403);
  expect((await ask({ stepId: "abc" })).status).toBe(400);
});
