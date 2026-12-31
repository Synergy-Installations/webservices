import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, checkRateLimit, trigger } = vi.hoisted(() => ({
  sendMail: vi.fn(),
  checkRateLimit: vi.fn(),
  trigger: vi.fn(),
}));
vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("../../dashboard/__tests__/operatorRoutes")).operatorRoutes()
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/closing/noteFailure",
  () => ({ noteFailure: vi.fn() })
);
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: vi.fn(),
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMail };
  },
}));
vi.mock("@com.synergy/frontend-backend-dashboard/rateLimit", () => ({
  checkRateLimit,
}));
vi.mock("@trigger.dev/sdk/v3", () => ({ tasks: { trigger } }));

import { POST as submitForm } from "../../../app/[locale]/api/contact/submitForm/route";
import { POST as submitFunnel } from "../../../app/[locale]/api/contact/submitFunnel/route";
import { POST as extract } from "../../../app/[locale]/api/funnel/extract/route";
import { POST as uploadUrl } from "../../../app/[locale]/api/storage/generate_presigned_upload_url/route";

type Handler = typeof submitForm;
const post = (handler: Handler, body: unknown, locale = "at-AT") =>
  handler(
    new NextRequest("http://localhost/api", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: { locale } }
  );

const OFFICE = "office@synergie.cc";
const VISITOR = "visitor@example.com";
const FOREIGN = "FOREIGN-TEXT";

const contactBody = {
  to: VISITOR,
  message: FOREIGN,
  formData: {
    name: FOREIGN,
    email: "someone-else@example.com",
    phone: FOREIGN,
    servicesSelection: [FOREIGN],
    message: FOREIGN,
    fileUpload: [],
  },
};
const funnelBody = {
  to: VISITOR,
  message: FOREIGN,
  submitId: "0123456789abcdef01234567",
  formData: [
    {
      questionTitle: FOREIGN,
      forms: [{ formTitle: FOREIGN, formType: "text", selected: FOREIGN }],
    },
  ],
};

const SESSION = "project-files-llm-extraction-upload-ab1c2";
const extractBody = (bunnyPath: string) => ({
  funnelSessionId: SESSION,
  documents: [{ bunnyPath, filename: "a.pdf", contentType: "application/pdf" }],
  extractionQuestionUid: "project-files-llm-extraction",
  extractionFormUid: "llm-file-extraction",
});
const ownPath = `funnel-uploads/${SESSION}/2026-a.pdf`;
const uploadBody = {
  filename: "a.pdf",
  contentType: "application/pdf",
  size: 1024,
  funnelSessionId: SESSION,
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sendMail.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  trigger.mockReset().mockResolvedValue({ id: "run_1" });
  checkRateLimit
    .mockReset()
    .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  vi.stubEnv("UPLOAD_TOKEN_SECRET", "test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each([
  ["contact form", submitForm as Handler, contactBody],
  ["questionnaire", submitFunnel as Handler, funnelBody],
])("mails of the %s", (_name, handler, body) => {
  it("sends the details to the office and only fixed text to the visitor", async () => {
    expect((await post(handler, body)).status).toBe(200);
    expect(sendMail.mock.calls.map(([mail]) => mail.to)).toEqual([
      OFFICE,
      VISITOR,
    ]);
    const [[details], [confirmation]] = sendMail.mock.calls;
    expect(details.replyTo).toBe(VISITOR);
    expect(details.html).toContain(FOREIGN);
    expect(JSON.stringify(confirmation)).not.toContain(FOREIGN);
  });

  it("sends the same confirmation whatever was typed", async () => {
    await post(handler, body);
    await post(handler, {
      ...body,
      message: "other",
      formData: Array.isArray(body.formData) ? [] : {},
    });
    expect(sendMail.mock.calls[1][0]).toEqual(sendMail.mock.calls[3][0]);
  });

  it("sends nothing for invalid input", async () => {
    for (const bad of [
      "not json",
      "x".repeat(500_001),
      { ...body, to: "a@example.com,b@example.com" },
      { ...body, to: ["a@example.com", "b@example.com"] },
      { ...body, formData: "text" },
    ]) {
      expect((await post(handler, bad)).status).toBe(400);
    }
    expect(sendMail).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it("answers 429 with a sentence and sends nothing", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    const response = await post(handler, body);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect((await response.json()).message).toMatch(/sehr viele Anfragen/);
    const english = await post(handler, body, "en");
    expect((await english.json()).message).toMatch(/a lot of requests/);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("still tells the office above the limit for confirmations", async () => {
    checkRateLimit.mockImplementation(async (route: string) => ({
      allowed: route.endsWith("-office"),
      retryAfterSeconds: 60,
    }));
    const response = await post(handler, body);
    expect(sendMail.mock.calls.map(([mail]) => mail.to)).toEqual([OFFICE]);
    // The questionnaire promises a confirmation and says that none comes.
    expect(response.status).toBe(body === funnelBody ? 429 : 200);
  });

  it("confirms nothing if the office mail fails", async () => {
    sendMail.mockResolvedValueOnce({ error: { name: "x", message: "y" } });
    expect((await post(handler, body)).status).toBe(500);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("succeeds if only the confirmation fails", async () => {
    sendMail
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ error: { name: "x", message: "y" } });
    expect((await post(handler, body)).status).toBe(200);
  });
});

describe("funnel/extract", () => {
  it("starts a run for a file of the same questionnaire", async () => {
    const response = await post(extract as Handler, extractBody(ownPath));
    expect(response.status).toBe(200);
    expect(trigger).toHaveBeenCalledOnce();
  });

  it("starts nothing for another path or above the limit", async () => {
    for (const path of [
      "funnel-uploads/another-session/2026-a.pdf",
      `funnel-uploads/${SESSION}/../x/a.pdf`,
    ]) {
      expect((await post(extract as Handler, extractBody(path))).status).toBe(
        400
      );
    }
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    expect((await post(extract as Handler, extractBody(ownPath))).status).toBe(
      429
    );
    expect(trigger).not.toHaveBeenCalled();
  });
});

describe("generate_presigned_upload_url", () => {
  it("rejects a session id with a path and respects the limit", async () => {
    const bad = { ...uploadBody, funnelSessionId: "../../user-upload" };
    expect((await post(uploadUrl as Handler, bad)).status).toBe(400);
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    expect((await post(uploadUrl as Handler, uploadBody)).status).toBe(429);
  });

  it("answers with a path that funnel/extract accepts", async () => {
    vi.stubEnv("BUNNY_UPLOAD_ENDPOINT", "https://upload.example.com");
    vi.resetModules();
    const { POST } =
      await import("../../../app/[locale]/api/storage/generate_presigned_upload_url/route");
    const response = await post(POST as Handler, uploadBody);
    expect(response.status).toBe(200);
    const { path } = await response.json();
    expect((await post(extract as Handler, extractBody(path))).status).toBe(
      200
    );
  });
});
