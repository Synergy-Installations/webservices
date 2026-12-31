import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, checkRateLimit, createSubmit, isFeatureOn } = vi.hoisted(
  () => ({
    isFeatureOn: vi.fn(),
    sendMail: vi.fn(),
    checkRateLimit: vi.fn(),
    createSubmit: vi.fn(),
  })
);
vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("../../dashboard/__tests__/operatorRoutes")).operatorRoutes()
);
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMail };
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/rateLimit", () => ({
  checkRateLimit,
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  () => ({ isFeatureOn })
);
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/pvPriceListStore", () => ({
  loadPriceList: async () => null,
}));
vi.mock("../../../app/[locale]/api/dashboard/_createSubmit", () => ({
  createSubmit,
}));

import {
  EMPTY_PV_PLAN,
  newPvArea,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { CONFIGURATORS } from "@com.synergy/frontend-backend-dashboard/submitSources";
import { POST } from "../../../app/[locale]/api/pv-konfigurator/anfrage/route";

const VISITOR = "visitor@example.com";
const TYPED = "Kunde, bitte sofort 0123 456 anrufen";

/** The questionnaire as the page sends it, with another plan than checked. */
const answers = () => ({
  contact: {
    form: {
      name: {
        uid: "submit-form-name",
        selected: { inputValue: "Eva Muster" },
      },
    },
  },
  pv: {
    form: {
      plan: {
        uid: CONFIGURATORS.pv.formUid,
        selected: { pvPlan: { version: "not checked" } },
      },
    },
  },
});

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
        data: answers(),
        ...changes,
      }),
    })
  );

beforeEach(() => {
  isFeatureOn.mockReset().mockResolvedValue(true);
  sendMail.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  checkRateLimit
    .mockReset()
    .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  createSubmit
    .mockReset()
    .mockResolvedValue({ _id: "65a1b2c3d4e5f60718293a4b" });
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

  it("stores the checked plan and the customer's name", async () => {
    await request();
    const [input] = createSubmit.mock.calls[0];
    expect(input).toMatchObject({
      source: "pv-configurator",
      emailAddress: VISITOR,
      person: { firstName: "Eva", lastName: "Muster" },
    });
    expect(input.data.pv.form.plan.selected.pvPlan).toMatchObject({
      situation: "house",
      areas: [{ areaM2: 40 }],
    });
  });

  it("is not there while the PV-Konfigurator is switched off", async () => {
    isFeatureOn.mockResolvedValue(false);
    expect((await request()).status).toBe(404);
    expect(isFeatureOn).toHaveBeenCalledWith("pvConfigurator");
    expect(createSubmit).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("refuses a questionnaire without the plan", async () => {
    expect((await request({ data: {} })).status).toBe(400);
    expect(createSubmit).not.toHaveBeenCalled();
  });

  it("stores and sends nothing above the limit", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    const response = await request();
    expect(response.status).toBe(429);
    expect((await response.json()).message).toMatch(/sehr viele Anfragen/);
    expect(createSubmit).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("counts an Anfrage once, not again when it is stored", async () => {
    await request();
    expect(checkRateLimit.mock.calls.map(([route]) => route)).toEqual([
      "pv-request",
    ]);
  });

  it("stores nothing a program filled in, but a filled-in address field", async () => {
    expect((await request({ extraNote: "x" })).status).toBe(200);
    expect(createSubmit).not.toHaveBeenCalled();
    expect((await request({ website: "https://example.com" })).status).toBe(
      201
    );
    expect(createSubmit).toHaveBeenCalledOnce();
  });

  it("does not count incomplete requests", async () => {
    expect((await request({ consent: false })).status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});
