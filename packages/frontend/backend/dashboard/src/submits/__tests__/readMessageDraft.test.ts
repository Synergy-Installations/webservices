import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MANUAL_SERVICE_OPTIONS } from "../manualSubmit";
import { ClaudeError } from "../../ai/askClaude";
import { readMessageDraft } from "../readMessageDraft";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);

/** Counting is tested with askClaude. */
const meter = { mayCall: async () => true, record: async () => undefined };

const MESSAGE = "Anna Müller, anna@example.com: Bitte um ein Angebot.";

const answer = {
  source: "email",
  firstName: "Anna",
  lastName: "Müller",
  email: "anna@example.com",
  phone: "",
  address: "",
  services: ["Speicher"],
  title: "",
  note: "Bittet um ein Angebot.",
};

const reply = (
  content: unknown[],
  stop_reason = "end_turn"
): Record<string, unknown> => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content,
  stop_reason,
  usage: { input_tokens: 1, output_tokens: 1 },
});
const text = (value: unknown) => ({
  type: "text",
  text: typeof value === "string" ? value : JSON.stringify(value),
});

/** The real SDK; only the network is replaced. */
function clientAnswering(...answers: { status?: number; body: unknown }[]): {
  client: Anthropic;
  requests: { headers: Headers; body: any }[];
} {
  const requests: { headers: Headers; body: any }[] = [];
  const client = new Anthropic({
    apiKey: "test",
    fetch: async (_url, init) => {
      const next = answers[Math.min(requests.length, answers.length - 1)];
      requests.push({
        headers: new Headers(init?.headers as HeadersInit),
        body: JSON.parse(String(init?.body)),
      });
      return new Response(JSON.stringify(next.body), {
        status: next.status ?? 200,
        headers: { "content-type": "application/json", "retry-after": "0" },
      });
    },
  });
  return { client, requests };
}

const apiError = (status: number, type: string) => ({
  status,
  body: { type: "error", error: { type, message: "Nope" } },
});

afterEach(() => vi.unstubAllEnvs());

describe("readMessageDraft", () => {
  it("returns the values for the form", async () => {
    const { client } = clientAnswering({
      body: reply([
        { type: "thinking", thinking: "", signature: "s" },
        text(answer),
      ]),
    });
    expect(await readMessageDraft(MESSAGE, { client, meter })).toEqual(answer);
  });

  it("sends the message and asks for the fields of the form", async () => {
    const { client, requests } = clientAnswering({
      body: reply([text(answer)]),
    });
    await readMessageDraft(MESSAGE, { client, meter });

    expect(requests).toHaveLength(1);
    const { headers, body } = requests[0];
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].content).toContain(MESSAGE);
    expect(body.system).not.toContain(MESSAGE);
    // This model answers these with an error.
    expect(body).not.toHaveProperty("thinking");
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("tool_choice");

    const { schema } = body.output_config.format;
    expect(Object.keys(schema.properties).sort()).toEqual(
      Object.keys(answer).sort()
    );
    expect([...schema.required].sort()).toEqual(Object.keys(answer).sort());
    expect(schema.properties.services.items.enum).toEqual([
      ...MANUAL_SERVICE_OPTIONS,
    ]);
    for (const service of MANUAL_SERVICE_OPTIONS) {
      expect(body.system).toContain(service);
    }

    // The two belong together.
    expect(body.fallbacks).toBe("default");
    expect(headers.get("anthropic-beta")).toBe(
      "server-side-fallback-2026-07-01"
    );
  });

  it("checks the answer against the message", async () => {
    const { client } = clientAnswering({
      body: reply([text({ ...answer, email: "someone@example.com" })]),
    });
    expect((await readMessageDraft(MESSAGE, { client, meter })).email).toBe("");
  });

  it("tries once more if Claude is overloaded", async () => {
    const { client, requests } = clientAnswering(
      apiError(529, "overloaded_error"),
      { body: reply([text(answer)]) }
    );
    expect((await readMessageDraft(MESSAGE, { client, meter })).firstName).toBe(
      "Anna"
    );
    expect(requests).toHaveLength(2);
  });

  it("gives up after the second try", async () => {
    for (const failure of [
      apiError(529, "overloaded_error"),
      apiError(429, "rate_limit_error"),
      apiError(500, "api_error"),
    ]) {
      const { client, requests } = clientAnswering(failure);
      await expect(
        readMessageDraft(MESSAGE, { client, meter })
      ).rejects.toMatchObject({
        reason: "no_answer",
        status: 503,
        message: expect.stringContaining("Claude antwortet gerade nicht."),
      });
      expect(requests).toHaveLength(2);
    }
  });

  it("says so if Claude cannot be reached", async () => {
    const client = new Anthropic({
      apiKey: "test",
      maxRetries: 0,
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    });
    await expect(
      readMessageDraft(MESSAGE, { client, meter })
    ).rejects.toMatchObject({
      reason: "no_answer",
    });
  });

  it("says so if key, credit, model or request are wrong", async () => {
    for (const failure of [
      apiError(400, "invalid_request_error"),
      apiError(401, "authentication_error"),
      apiError(403, "permission_error"),
      apiError(404, "not_found_error"),
    ]) {
      const { client, requests } = clientAnswering(failure);
      await expect(
        readMessageDraft(MESSAGE, { client, meter })
      ).rejects.toMatchObject({
        reason: "not_available",
        status: 503,
        message: expect.stringContaining("nicht eingerichtet"),
        detail: expect.stringContaining("Nope"),
      });
      expect(requests).toHaveLength(1);
    }
  });

  it("says so if there is no key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const failure = await readMessageDraft(MESSAGE, { meter }).catch(
      (error) => error
    );
    expect(failure).toBeInstanceOf(ClaudeError);
    expect(failure).toMatchObject({ reason: "not_available", status: 503 });
  });

  it("uses no answer that is refused, cut off or no JSON", async () => {
    for (const body of [
      reply([], "refusal"),
      reply([text(JSON.stringify(answer).slice(0, 40))], "max_tokens"),
      reply([text("Gerne, hier sind die Angaben:")]),
      reply([]),
    ]) {
      const { client } = clientAnswering({ body });
      const failure = await readMessageDraft(MESSAGE, { client, meter }).catch(
        (error) => error
      );
      expect(failure).toMatchObject({ reason: "unreadable", status: 422 });
      // The detail goes into the log.
      expect(failure.detail).not.toContain("Anna");
    }
  });
});
