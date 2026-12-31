import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, checkRateLimit, createSubmit, loadFeatures, noteFailure } =
  vi.hoisted(() => ({
    noteFailure: vi.fn(),
    loadFeatures: vi.fn(),
    sendMail: vi.fn(),
    checkRateLimit: vi.fn(),
    createSubmit: vi.fn(),
  }));
vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("../../dashboard/__tests__/operatorRoutes")).operatorRoutes()
);
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMail };
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/closing/noteFailure", () => ({
  noteFailure,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/rateLimit", () => ({
  checkRateLimit,
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  () => ({ loadFeatures })
);
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("../../../app/[locale]/api/dashboard/_createSubmit", () => ({
  createSubmit,
}));

import { resolveFeatures } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { configuratorPayloadsOf } from "@com.synergy/frontend-backend-dashboard/submitSources";
import { POST } from "../../../app/[locale]/api/energieberater/anfrage/route";

const VISITOR = "visitor@example.com";
const TYPED = "Kunde, bitte sofort 0123 456 anrufen";
const CASE = {
  version: 1,
  topic: "storage",
  building: "house",
  product: "storage",
  answers: { pvKwp: 8, pvAge: "new", powerUse: 4000, daytime: "unsure" },
};

const request = (changes: Record<string, unknown> = {}) =>
  POST(
    new NextRequest("http://localhost/api/energieberater/anfrage", {
      method: "POST",
      body: JSON.stringify({
        case: CASE,
        contact: {
          name: TYPED,
          email: VISITOR,
          phone: "+43 123 456",
          address: TYPED,
          message: TYPED,
        },
        consent: true,
        locale: "at-AT",
        data: {
          contact: {
            form: {
              name: {
                uid: "submit-form-name",
                selected: { inputValue: "Eva Muster" },
              },
            },
          },
        },
        ...changes,
      }),
    })
  );

const ON = {
  adviser: { on: true, config: { electricityCt: 30 } },
  adviserStorage: { on: true },
};

beforeEach(() => {
  noteFailure.mockReset().mockResolvedValue(undefined);
  loadFeatures.mockReset().mockResolvedValue(resolveFeatures(ON));
  sendMail.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  checkRateLimit
    .mockReset()
    .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  createSubmit
    .mockReset()
    .mockResolvedValue({ _id: "65a1b2c3d4e5f60718293a4b" });
});

describe("energieberater/anfrage", () => {
  it("stores the checked answers with the prices of the server", async () => {
    const rates = { prices: { electricityCt: { value: 1 } } };
    const response = await request({ case: { ...CASE, rates } });
    expect(response.status).toBe(201);
    const [input] = createSubmit.mock.calls[0];
    expect(input).toMatchObject({
      source: "adviser-storage",
      title: "Energieberater: Stromspeicher",
      emailAddress: VISITOR,
      person: { firstName: "Eva", lastName: "Muster" },
    });
    const [stored] = configuratorPayloadsOf(input.data);
    expect(stored).toMatchObject({
      kind: "adviser-storage",
      payload: { ...CASE, rates: { prices: { electricityCt: { value: 30 } } } },
    });
  });

  it("repeats nothing typed freely in the visitor's mail", async () => {
    await request({ locale: "en" });
    const mailTo = (to: string) =>
      sendMail.mock.calls.map(([mail]) => mail).find((mail) => mail.to === to);
    expect(mailTo("office@synergie.cc").text).toContain(TYPED);
    expect(mailTo(VISITOR).subject).toBe("Your enquiry to SYNERGIE");
    expect(JSON.stringify(mailTo(VISITOR))).not.toContain(TYPED);
  });

  it("keeps the Anfrage and notes it when an e-mail does not go out", async () => {
    sendMail.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await request()).status).toBe(201);
    expect(noteFailure).toHaveBeenCalledTimes(2);
    expect(noteFailure).toHaveBeenCalledWith(
      "formMail",
      expect.any(Error),
      "65a1b2c3d4e5f60718293a4b"
    );
  });

  it("is not there while the Berater or the product is switched off", async () => {
    loadFeatures.mockResolvedValue(resolveFeatures(null));
    expect((await request()).status).toBe(404);
    loadFeatures.mockResolvedValue(
      resolveFeatures({
        ...ON,
        adviserStorage: { on: false },
        adviserTariff: { on: true },
      })
    );
    expect((await request()).status).toBe(404);
    expect(createSubmit).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each([
    ["unanswered questions", { case: { ...CASE, answers: {} } }],
    ["no consent", { consent: false }],
    ["no contact", { contact: { name: "Eva" } }],
    ["no questionnaire", { data: null }],
  ])("refuses %s without counting it", async (_name, changes) => {
    expect((await request(changes)).status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(createSubmit).not.toHaveBeenCalled();
  });

  it("stores and sends nothing above the limit or from a program", async () => {
    expect((await request({ extraNote: "x" })).status).toBe(200);
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    expect((await request()).status).toBe(429);
    expect(checkRateLimit.mock.calls.map(([route]) => route)).toEqual([
      "adviser-request",
    ]);
    expect(createSubmit).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});
