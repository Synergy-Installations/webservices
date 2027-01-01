/** How the two assistants reach their routes. */
import type { StoredConversation } from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { companyFetch } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import type { AssistantMessage, AssistantTransport } from "./session";

const JSON_HEADERS = { "Content-Type": "application/json" };

/**
 * For the dashboard, where the server stores the conversation. The routes
 * below `url` ("/api/dashboard/assistant"), all with `?submitId=` for the
 * conversation of an Anfrage:
 *
 * - GET    url           → { success, data: StoredConversation }
 * - POST   url           { question: { text, …data } | null, …always } → events (runChat)
 * - DELETE url           (putAside)
 * - POST   url/stop      (stopChat)
 * - POST   url/decision  ProposalDecision → { success, data }  (decideProposal)
 */
export function storedTransport({
  url,
  submitId = null,
  always = {},
  send = companyFetch,
}: {
  url: string;
  submitId?: string | null;
  /** Goes with every call that asks Claude, also with the next round. */
  always?: Record<string, unknown>;
  send?: typeof fetch;
}): AssistantTransport {
  const at = (path = "") =>
    `${url}${path}${submitId ? `?submitId=${encodeURIComponent(submitId)}` : ""}`;
  const call = async (path: string, init?: RequestInit) => {
    const response = await send(at(path), {
      credentials: "same-origin",
      ...init,
    });
    const answer = await response.json().catch(() => null);
    if (!response.ok || !answer?.success) {
      throw new Error(`${response.status}`);
    }
    return answer.data;
  };
  const post = (body: unknown): RequestInit => ({
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return {
    send: ({ question }, signal) =>
      send(at(), {
        ...post({
          ...always,
          question: question && { ...question.data, text: question.text },
        }),
        credentials: "same-origin",
        signal,
      }),
    load: () => call("") as Promise<StoredConversation>,
    stop: async () => {
      await call("/stop", post({}));
    },
    reset: async () => {
      await call("", { method: "DELETE" });
    },
    decide: (decision) => call("/decision", post(decision)),
  };
}

/** The limits the server checks (VISITOR_LIMITS); older messages are left out. */
const MAX_MESSAGES = 20;
const MAX_CHARS = 1_000;

/** The conversation as plain text, short enough for the server. */
export function visitorMessages(
  messages: readonly AssistantMessage[]
): { role: "user" | "assistant"; text: string }[] {
  const sent = messages
    .map(({ role, parts }) => ({
      role,
      text: parts
        .map((part) => (part.type === "text" ? part.text : ""))
        .filter(Boolean)
        .join("\n\n")
        .slice(0, MAX_CHARS)
        .trim(),
    }))
    .filter(({ text }) => !!text)
    .slice(-MAX_MESSAGES);
  const first = sent.findIndex(({ role }) => role === "user");
  return first < 0 ? [] : sent.slice(first);
}

/** For the website: nothing is stored, the browser sends all of it along. */
export const visitorTransport = ({
  url,
  data = {},
  send = (input, init) => fetch(input, init),
}: {
  url: string;
  /** Sent along each time, e.g. the address of the open page. */
  data?: Record<string, unknown> | (() => Record<string, unknown>);
  send?: typeof fetch;
}): AssistantTransport => ({
  send: ({ messages }, signal) =>
    send(url, {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ...(typeof data === "function" ? data() : data),
        messages: visitorMessages(messages),
      }),
      signal,
    }),
});
