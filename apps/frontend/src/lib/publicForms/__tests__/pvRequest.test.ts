import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, checkRateLimit, createSubmit } = vi.hoisted(() => ({
  sendMail: vi.fn(),
  checkRateLimit: vi.fn(),
  createSubmit: vi.fn(),
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMail };
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/rateLimit", () => ({
  checkRateLimit,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/pvPriceListStore", () => ({
  loadPriceList: async () => null,
}));
vi.mock("../../../app/[locale]/api/dashboard/submits/route", () => ({
  POST: createSubmit,
}));

import {
  EMPTY_PV_PLAN,
  newPvArea,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { POST } from "../../../app/[locale]/api/pv-konfigurator/anfrage/route";

const VISITOR = "visitor@example.com";
const TYPED = "Kunde, bitte sofort 0123 456 anrufen";

const request = (changes: Record<string, unknown> = {}) =>
  POST(
    new NextRequest("http://localhost/api/pv-konfigurator/anfrage", {
      method: "POST",
      body: JSON.stringify({
        plan: {
          ...EMPTY_PV_PLAN,
          situation: "house",
          areas: [{ ...newPvArea("area-1"), areaM2: 40 }],
        },
        contact: {
          name: TYPED,
          email: VISITOR,
          phone: "+43 123 456",
          address: TYPED,
          message: TYPED,
        },
        consent: true,
        locale: "at-AT",
        data: {},
        ...changes,
      }),
    })
  );

beforeEach(() => {
  sendMail.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  checkRateLimit
    .mockReset()
    .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  createSubmit
    .mockReset()
    .mockImplementation(async () =>
      Response.json(
        { data: { _id: "65a1b2c3d4e5f60718293a4b" } },
        { status: 201 }
      )
    );
});

describe("pv-konfigurator/anfrage", () => {
  it("stores the Anfrage and repeats nothing typed in the visitor's mail", async () => {
    expect((await request()).status).toBe(201);
    expect(createSubmit).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledTimes(2);
    const mailTo = (to: string) =>
      sendMail.mock.calls.map(([mail]) => mail).find((mail) => mail.to === to);
    expect(mailTo("office@synergie.cc").text).toContain(TYPED);
    expect(JSON.stringify(mailTo(VISITOR))).not.toContain(TYPED);
  });

  it("stores and sends nothing above the limit", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    const response = await request();
    expect(response.status).toBe(429);
    expect((await response.json()).message).toMatch(/sehr viele Anfragen/);
    expect(createSubmit).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("does not count incomplete requests", async () => {
    expect((await request({ consent: false })).status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});
