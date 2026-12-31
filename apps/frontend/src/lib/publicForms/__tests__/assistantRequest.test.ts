import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, checkRateLimit, createSubmit, isFeatureOn, noteFailure } =
  vi.hoisted(() => ({
    isFeatureOn: vi.fn(),
    sendMail: vi.fn(),
    checkRateLimit: vi.fn(),
    createSubmit: vi.fn(),
    noteFailure: vi.fn(),
  }));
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
vi.mock("@com.synergy/frontend-backend-dashboard/closing/noteFailure", () => ({
  noteFailure,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => undefined,
}));
vi.mock("../../../app/[locale]/api/dashboard/_createSubmit", () => ({
  createSubmit,
}));

import { POST } from "../../../app/[locale]/api/website-assistent/anfrage/route";

const VISITOR = "visitor@example.com";
const TYPED = "Kunde, bitte sofort 0123 456 anrufen";
const CONTACT = {
  name: TYPED,
  email: VISITOR,
  phone: "+43 123 456",
  address: TYPED,
  message: TYPED,
};

const request = (changes: Record<string, unknown> = {}) =>
  POST(
    new NextRequest("http://localhost/api/website-assistent/anfrage", {
      method: "POST",
      body: JSON.stringify({
        contact: CONTACT,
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

beforeEach(() => {
  isFeatureOn.mockReset().mockResolvedValue(true);
  noteFailure.mockReset().mockResolvedValue(undefined);
  sendMail.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  checkRateLimit
    .mockReset()
    .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  createSubmit
    .mockReset()
    .mockResolvedValue({ _id: "65a1b2c3d4e5f60718293a4b" });
});

const mailTo = (to: string) =>
  sendMail.mock.calls.map(([mail]) => mail).find((mail) => mail.to === to);

describe("website-assistent/anfrage", () => {
  it("stores the Anfrage like any other, with its own source", async () => {
    expect((await request()).status).toBe(201);
    const [input] = createSubmit.mock.calls[0];
    expect(input).toMatchObject({
      source: "assistant",
      title: "Anfrage über den Assistenten",
      emailAddress: VISITOR,
      person: { firstName: "Eva", lastName: "Muster" },
    });
  });

  it("repeats nothing typed freely in the visitor's mail", async () => {
    await request({ locale: "en" });
    const office = mailTo("office@synergie.cc");
    expect(office.text).toContain(TYPED);
    expect(office.replyTo).toBe(VISITOR);
    expect(mailTo(VISITOR).subject).toBe("Your enquiry to SYNERGIE");
    expect(JSON.stringify(mailTo(VISITOR))).not.toContain(TYPED);
  });

  it("stays stored if a mail does not go out", async () => {
    sendMail.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await request()).status).toBe(201);
    expect(noteFailure).toHaveBeenCalledTimes(2);
  });

  it("is not there while the assistant is switched off", async () => {
    isFeatureOn.mockResolvedValue(false);
    expect((await request()).status).toBe(404);
    expect(isFeatureOn).toHaveBeenCalledWith("websiteAssistant");
    expect(createSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ["no consent", { consent: false }],
    ["no contact", { contact: { ...CONTACT, email: "" } }],
    ["no concern", { contact: { ...CONTACT, message: " " } }],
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
      "assistant-request",
    ]);
    expect(createSubmit).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});
