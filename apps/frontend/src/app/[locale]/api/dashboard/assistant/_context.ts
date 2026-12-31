import { NextRequest } from "next/server";
import type {
  AccessContext,
  OrderRole,
} from "@com.synergy/frontend-backend-dashboard/access";
import { ToolError } from "@com.synergy/frontend-backend-dashboard/assistant/tool";

/** What the tools of the assistant know about who is asking. */
export interface ToolContext {
  /** The request of the person: every tool reads with this login. */
  req: NextRequest;
  locale: string;
  ctx: AccessContext;
  role: OrderRole;
  /** The open Anfrage; tools take it if Claude names none. */
  submitId: string | null;
  /** The question as typed, with phone numbers and e-mail addresses. */
  question: string;
  /** What was read for this answer already, by address. */
  seen: Map<string, Promise<unknown>>;
}

type Handler = (
  req: NextRequest,
  // Each route names its own parameters.
  context: { params: any }
) => Promise<Response>;

/** Belong to the call of the assistant, not to the one made for a tool. */
const OWN_HEADERS = [
  "content-length",
  "content-type",
  "transfer-encoding",
  "range",
  "if-none-match",
  "if-modified-since",
];

const NOT_ALLOWED = "Das darf diese Person nicht sehen.";
const NOT_THERE = "Das gibt es nicht oder nicht mehr.";

const isSentence = (value: unknown): value is string =>
  typeof value === "string" && /^[A-ZÄÖÜ„].* .*[.!?]$/.test(value);

/** Calls a route of the dashboard as this person, without the network. */
export async function callRoute(
  { req, locale }: Pick<ToolContext, "req" | "locale">,
  handler: Handler,
  {
    path,
    params = {},
    query = {},
    body,
  }: {
    /** Below /api/dashboard/. */
    path: string;
    params?: Record<string, string>;
    query?: Record<string, string | undefined>;
    /** With a body it is a POST. */
    body?: unknown;
  }
): Promise<Response> {
  const url = new URL(`/api/dashboard/${path}`, req.nextUrl.origin);
  Object.entries(query).forEach(([name, value]) => {
    if (value !== undefined) url.searchParams.set(name, value);
  });
  const headers = new Headers(req.headers);
  OWN_HEADERS.forEach((name) => headers.delete(name));
  if (body !== undefined) headers.set("content-type", "application/json");
  return handler(
    new NextRequest(url, {
      headers,
      ...(body === undefined
        ? {}
        : { method: "POST", body: JSON.stringify(body) }),
    }),
    { params: { ...params, locale } }
  );
}

/**
 * The data of a GET route, with the rights of the person: the route itself
 * checks them, exactly as for the page. A refusal becomes a sentence for
 * Claude. Asked twice for the same answer, it is read once.
 */
export function readRoute<T = any>(
  context: ToolContext,
  handler: Handler,
  call: Omit<Parameters<typeof callRoute>[2], "body">
): Promise<T> {
  const key = `${call.path}?${JSON.stringify(call.query ?? {})}`;
  const known = context.seen.get(key);
  if (known) return known as Promise<T>;
  const reading = read<T>(context, handler, call);
  context.seen.set(key, reading);
  return reading;
}

async function read<T>(
  context: ToolContext,
  handler: Handler,
  call: Omit<Parameters<typeof callRoute>[2], "body">
): Promise<T> {
  const response = await callRoute(context, handler, call);
  const answer = await response.json().catch(() => null);
  if (response.ok && answer?.success !== false) return answer?.data as T;
  if (isSentence(answer?.error)) throw new ToolError(answer.error);
  if (response.status === 401 || response.status === 403) {
    throw new ToolError(NOT_ALLOWED);
  }
  if (response.status === 404) throw new ToolError(NOT_THERE);
  throw new Error(`${call.path} answered ${response.status}`);
}

/** The Anfrage a tool is about: the named one, else the open one. */
export function submitOf(
  { submitId }: Pick<ToolContext, "submitId">,
  named: string | undefined
): string {
  const id = named ?? submitId;
  if (!id) {
    throw new ToolError(
      "Es ist keine Anfrage offen. Such sie zuerst mit anfragen_suchen."
    );
  }
  return id;
}
