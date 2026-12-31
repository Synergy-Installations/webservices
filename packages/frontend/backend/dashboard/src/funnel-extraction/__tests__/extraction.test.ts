import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ExtractionConfig, extractFromPdf } from "../extraction";

const CONFIG: ExtractionConfig = {
  fields: {
    modules: {
      label: "Module",
      type: "number",
      description: "Anzahl der Module",
      target: { questionUid: "q1", formUid: "f1" },
    },
  },
};
const ANSWER = {
  modules: {
    value: 40,
    source_quote: "40 Stück",
    source_page: 1,
    source_document: "plan.pdf",
    reasoning: null,
  },
};

const message = (content: unknown[]) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-4-6",
  content,
  stop_reason: "tool_use",
  stop_sequence: null,
  usage: { input_tokens: 100, output_tokens: 30 },
});

const events = [
  { type: "message_start", message: { ...message([]), stop_reason: null } },
  {
    type: "content_block_start",
    index: 0,
    content_block: {
      type: "tool_use",
      id: "t1",
      name: "submit_extraction",
      input: {},
    },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "input_json_delta", partial_json: JSON.stringify(ANSWER) },
  },
  { type: "content_block_stop", index: 0 },
  {
    type: "message_delta",
    delta: { stop_reason: "tool_use", stop_sequence: null },
    usage: { output_tokens: 30 },
  },
  { type: "message_stop" },
];

let sent: { body: any; headers: Headers }[];

beforeEach(() => {
  sent = [];
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.stubEnv("ANTHROPIC_EXTRACTION_MODEL", undefined);
  vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sent.push({ body, headers: new Headers(init.headers) });
    return body.stream
      ? new Response(
          events
            .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
            .join(""),
          { headers: { "content-type": "text/event-stream" } }
        )
      : new Response(
          JSON.stringify(
            message([
              {
                type: "tool_use",
                id: "t1",
                name: "submit_extraction",
                input: ANSWER,
              },
            ])
          ),
          { headers: { "content-type": "application/json" } }
        );
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("extractFromPdf", () => {
  it.each([
    ["at once", undefined],
    ["while it streams", () => undefined],
  ])("reads the same way as ever (%s)", async (_name, onPartialExtraction) => {
    const { extraction, usage } = await extractFromPdf({
      pdfBytes: Buffer.from("%PDF"),
      filename: "plan.pdf",
      config: CONFIG,
      onPartialExtraction,
    });
    expect(extraction.modules.value).toBe(40);
    expect(usage).toEqual({ input_tokens: 100, output_tokens: 30 });

    expect(sent).toHaveLength(1);
    expect(sent[0].headers.get("anthropic-version")).toBe("2023-06-01");
    expect(sent[0].body).toMatchObject({
      model: "claude-sonnet-4-6",
      temperature: 0,
      output_config: { effort: "low" },
      tool_choice: { type: "tool", name: "submit_extraction" },
    });
  });
});
