import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { checkRateLimit, createSubmit, updateUser, schedule } = vi.hoisted(
  () => {
    process.env.BUNNY_UPLOAD_ENDPOINT = "https://upload.example.com";
    process.env.UPLOAD_TOKEN_SECRET = "test";
    return {
      checkRateLimit: vi.fn(),
      createSubmit: vi.fn(),
      updateUser: vi.fn(),
      schedule: vi.fn(),
    };
  }
);
vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("../../dashboard/__tests__/operatorRoutes")).operatorRoutes()
);
vi.mock("@com.synergy/frontend-backend-dashboard/rateLimit", () => ({
  checkRateLimit,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("@clerk/nextjs/server", () => ({}));
vi.mock("@com.synergy/frontend-backend-dashboard/item", () => ({}));
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: {
    findById: () => ({
      select: () => ({ lean: async () => ({ createdAt: new Date() }) }),
    }),
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/user", () => ({
  default: { updateOne: updateUser },
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  () => ({ isFeatureOn: async () => true })
);
// Every switch is on here; what the events set off is not the subject.
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/eventReceivers",
  () => ({ EVENT_RECEIVERS: [] })
);
vi.mock("@com.synergy/frontend-backend-dashboard/montageBooking", () => ({
  scheduleSubmit: schedule,
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails",
  () => ({ sendPlacedMails: async () => ({ sent: 0, failed: 0 }) })
);
vi.mock("../../../app/[locale]/api/dashboard/_auth", () => ({}));
vi.mock("../../../app/[locale]/api/dashboard/_memberAccounts", () => ({}));
vi.mock("../../../app/[locale]/api/dashboard/_currentStep", () => ({}));
vi.mock("../../../app/[locale]/api/dashboard/_createSubmit", () => ({
  createSubmit,
}));

import { POST as storeSubmit } from "../../../app/[locale]/api/dashboard/submits/route";
import { POST as storeUser } from "../../../app/[locale]/api/dashboard/users/route";
import { POST as book } from "../../../app/[locale]/api/funnel/montage/book/route";
import { POST as uploadToken } from "../../../app/[locale]/api/storage/upload-token/route";

const SUBMIT = "0123456789abcdef01234567";
const VISITOR = "visitor@example.com";

const upload = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  checkRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  createSubmit.mockResolvedValue({ _id: SUBMIT });
  schedule.mockResolvedValue({ bookingId: SUBMIT });
});

const post = (handler: any, body: unknown): Promise<Response> =>
  handler(
    new NextRequest("http://localhost/api", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: { locale: "at-AT" } }
  );

describe.each([
  {
    route: "funnel-submit",
    handler: storeSubmit,
    body: { emailAddress: VISITOR, data: {} },
    ok: 201,
    work: createSubmit,
  },
  {
    route: "funnel-user",
    handler: storeUser,
    body: { emailAddress: VISITOR },
    ok: 200,
    work: updateUser,
  },
  {
    route: "montage-booking",
    handler: book,
    body: { submitId: SUBMIT, startDate: "2027-03-01" },
    ok: 201,
    work: schedule,
  },
  {
    route: "form-upload",
    handler: uploadToken,
    body: {
      filename: "a.pdf",
      size: 10,
      area: "contact-form",
      scopeKey: "form",
    },
    ok: 200,
    work: upload,
  },
])("limit $route", ({ route, handler, body, ok, work }) => {
  it("works as before below the limit and counts once", async () => {
    expect((await post(handler, body)).status).toBe(ok);
    expect(checkRateLimit.mock.calls.map(([name]) => name)).toEqual([route]);
    if (work !== upload) expect(work).toHaveBeenCalledOnce();
  });

  it("does nothing above the limit and says it in a sentence", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    const response = await post(handler, body);
    expect(response.status).toBe(429);
    const answer = await response.json();
    expect(answer.message).toMatch(/\.$/);
    expect(answer.token).toBeUndefined();
    expect(work).not.toHaveBeenCalled();
  });

  it("does not count what is refused anyway", async () => {
    expect((await post(handler, {})).status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});
