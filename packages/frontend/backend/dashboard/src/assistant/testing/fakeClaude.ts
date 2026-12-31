/**
 * Claude for tests: the real SDK, only the network is replaced. Every request
 * takes the next answer of the list and is remembered. Costs nothing.
 */
import Anthropic from "@anthropic-ai/sdk";

export interface FakeAnswer {
  text?: string;
  /** Tools Claude wants to use. */
  calls?: { name: string; input?: unknown; id?: string }[];
  /** "tool_use" with calls, else "end_turn". */
  stop?: string;
  /** Raw blocks instead of text and calls. */
  content?: Record<string, unknown>[];
  usage?: Record<string, unknown>;
  /** An HTTP error instead of an answer. */
  error?: { status: number; type?: string; message?: string };
  /** After the text nothing more comes until the request is given up. */
  hangs?: boolean;
  /** Called when the request arrives. */
  before?: () => void | Promise<void>;
}

const blocksOf = ({ text, calls, content }: FakeAnswer, round: number) =>
  content ?? [
    { type: "thinking", thinking: "", signature: `signature-${round}` },
    ...(text ? [{ type: "text", text }] : []),
    ...(calls ?? []).map(({ name, input, id }, index) => ({
      type: "tool_use",
      id: id ?? `call_${round}_${index}`,
      name,
      input: input ?? {},
    })),
  ];

/** Start, deltas and end of a block, the way the API sends them. */
function eventsOf(block: any, index: number): Record<string, unknown>[] {
  const delta = (value: Record<string, unknown>) => ({
    type: "content_block_delta",
    index,
    delta: value,
  });
  const [start, deltas] =
    block.type === "text"
      ? [
          { type: "text", text: "", citations: null },
          (block.text.match(/[\s\S]{1,7}/g) ?? []).map((text: string) =>
            delta({ type: "text_delta", text })
          ),
        ]
      : block.type === "tool_use"
        ? [
            { ...block, input: {} },
            [
              delta({
                type: "input_json_delta",
                partial_json: JSON.stringify(block.input),
              }),
            ],
          ]
        : block.type === "thinking"
          ? [
              { type: "thinking", thinking: "", signature: "" },
              [delta({ type: "signature_delta", signature: block.signature })],
            ]
          : [block, []];
  return [
    { type: "content_block_start", index, content_block: start },
    ...deltas,
    { type: "content_block_stop", index },
  ];
}

export interface FakeClaude {
  client: Anthropic;
  /** Bodies of the requests, as sent. */
  requests: any[];
  headers: Headers[];
}

export function fakeClaude(answers: FakeAnswer[]): FakeClaude {
  const requests: any[] = [];
  const headers: Headers[] = [];
  const queue = [...answers];

  const client = new Anthropic({
    apiKey: "test",
    maxRetries: 0,
    fetch: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      headers.push(new Headers(init?.headers as HeadersInit));
      const round = requests.length;
      const answer = queue.shift();
      if (!answer) throw new Error("fakeClaude: no answer left");
      await answer.before?.();
      if (answer.error) {
        const { status, type = "api_error", message = "Nope" } = answer.error;
        return new Response(
          JSON.stringify({ type: "error", error: { type, message } }),
          {
            status,
            headers: {
              "content-type": "application/json",
              "x-should-retry": "false",
            },
          }
        );
      }

      const usage = {
        input_tokens: 100,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
        output_tokens: 50,
        ...answer.usage,
      };
      const events = [
        {
          type: "message_start",
          message: {
            id: `msg_${round}`,
            type: "message",
            role: "assistant",
            model: "claude-opus-5-6",
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { ...usage, output_tokens: 1 },
          },
        },
        ...blocksOf(answer, round).flatMap(eventsOf),
        ...(answer.hangs
          ? []
          : [
              {
                type: "message_delta",
                delta: {
                  stop_reason:
                    answer.stop ??
                    (answer.calls?.length ? "tool_use" : "end_turn"),
                  stop_sequence: null,
                },
                usage,
              },
              { type: "message_stop" },
            ]),
      ];
      const encoder = new TextEncoder();
      const signal = init?.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          events.forEach((event: Record<string, unknown>) =>
            controller.enqueue(
              encoder.encode(
                `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
              )
            )
          );
          if (!answer.hangs) {
            controller.close();
            return;
          }
          const giveUp = () =>
            controller.error(new DOMException("Aborted", "AbortError"));
          if (signal?.aborted) giveUp();
          else signal?.addEventListener("abort", giveUp);
        },
      });
      return new Response(body, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  });
  return { client, requests, headers };
}
