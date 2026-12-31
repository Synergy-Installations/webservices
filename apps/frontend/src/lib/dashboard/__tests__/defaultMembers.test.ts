import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { clerk, created } = vi.hoisted(() => ({
  clerk: vi.fn(),
  created: vi.fn(),
}));
const none = vi.hoisted(() => () => {
  const query = { sort: () => query, lean: async () => null };
  return query;
});

vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({ users: { getUserList: clerk } }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/user", () => ({
  default: {
    findOne: none,
    create: async (doc: any) => {
      created(doc);
      return { _id: `id-${doc.emailAddress}`, ...doc };
    },
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/invitation", () => ({
  default: {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/sendDashboardMail", () => ({
  sendDashboardMail: vi.fn(),
}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", () => ({
  getAccessContextForUserId: vi.fn(),
}));
vi.mock("../../../app/[locale]/api/dashboard/_memberAccounts", () => ({
  toObjectId: (id: string) => id,
}));

import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { resolveDefaultMembers } from "../../../app/[locale]/api/dashboard/_defaultMembers";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("a new Anfrage does not wait for Clerk longer than three seconds", async () => {
  // Never answers.
  clerk.mockImplementation(() => new Promise(() => {}));
  let people: Awaited<ReturnType<typeof resolveDefaultMembers>> | undefined;
  const done = runAsCompany(OPERATOR_ID, () =>
    resolveDefaultMembers({
      emailAddress: "kunde@example.com",
      person: { firstName: "Anna", lastName: "Berger", phoneNumber: null },
    })
  ).then((result) => (people = result));
  await vi.advanceTimersByTimeAsync(2_900);
  expect(people).toBeUndefined();
  await vi.advanceTimersByTimeAsync(200);
  await done;
  // Both take part without a login; signing up links them.
  expect(people?.customer).toEqual({
    userUid: "id-kunde@example.com",
    userAuthId: null,
  });
  expect(people?.companies).toHaveLength(1);
  expect(clerk).toHaveBeenCalledTimes(1);
  expect(created.mock.calls[0][0]).toMatchObject({ firstName: "Anna" });
});
