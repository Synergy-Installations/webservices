import { NextRequest } from "next/server";
import type {
  AccessContext,
  OrderRole,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { LoadFile } from "@com.synergy/frontend-backend-dashboard/assistant/files";
import { ToolError } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { stayHere } from "../_company";
import { openProject, type ProjectGate } from "./_open";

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
  /** Asked in one of the apps: nothing about plans and buying. */
  isApp: boolean;
  /** What was read for this answer already, by address. */
  seen: Map<string, Promise<unknown>>;
  /** The content of a file this person may open (`loadFileFor`). */
  loadFile: LoadFile;
}

/** Read once for an answer, however many tools need it. */
export function once<T>(
  { seen }: Pick<ToolContext, "seen">,
  key: string,
  read: () => Promise<T>
): Promise<T> {
  const known = seen.get(key);
  if (known) return known as Promise<T>;
  const reading = read();
  seen.set(key, reading);
  return reading;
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

export const NOT_ALLOWED = "Das darf diese Person hier nicht.";
export const NOT_THERE = "Das gibt es nicht oder nicht mehr.";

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
  const call = new NextRequest(url, {
    headers,
    ...(body === undefined
      ? {}
      : { method: "POST", body: JSON.stringify(body) }),
  });
  return handler(stayHere(call), { params: { ...params, locale } });
}

type ReadCall = Omit<Parameters<typeof callRoute>[2], "body">;

/**
 * The answer of a GET route, with the rights of the person: the route itself
 * checks them, exactly as for the page. A refusal becomes a sentence for
 * Claude. Asked twice for the same answer, it is read once.
 */
export const readAnswer = <T = any>(
  context: ToolContext,
  handler: Handler,
  call: ReadCall
): Promise<T> =>
  once(
    context,
    `${call.path}?${JSON.stringify(call.query ?? {})}`,
    async () => {
      const response = await callRoute(context, handler, call);
      const answer = await response.json().catch(() => null);
      if (response.ok && answer?.success !== false) return answer as T;
      throw (
        refusalOf(response.status, answer?.error) ??
        new Error(`${call.path} answered ${response.status}`)
      );
    }
  );

/** What the route sends as `data`. */
export const readRoute = async <T = any>(
  context: ToolContext,
  handler: Handler,
  call: ReadCall
): Promise<T> => (await readAnswer<{ data: T }>(context, handler, call)).data;

/** Why a route said no, for Claude; null if something went wrong. */
function refusalOf(status: number, error?: unknown): ToolError | null {
  if (isSentence(error)) return new ToolError(error);
  if (status === 401 || status === 403) return new ToolError(NOT_ALLOWED);
  return status === 404 ? new ToolError(NOT_THERE) : null;
}

/** What a shared check of the routes let through, or its refusal as a sentence. */
export async function allowed<Gate extends object>(
  opening: Promise<Gate | { error: Response }>
): Promise<Gate> {
  const gate = await opening;
  if (!("error" in gate)) return gate as Gate;
  const { status } = gate.error as Response;
  const answer = await (gate.error as Response).json().catch(() => null);
  throw refusalOf(status, answer?.error) ?? new ToolError(NOT_ALLOWED);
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

/** The same, opened with the rights of the person. */
export const projectOf = (
  context: ToolContext,
  named?: string
): Promise<ProjectGate> => {
  const submitId = submitOf(context, named);
  return once(context, `gate ${submitId}`, () =>
    allowed(openProject(context.req, submitId))
  );
};

/** Null instead of a refusal, where an answer does without this part. */
export const ifAllowed = <T>(reading: Promise<T>): Promise<T | null> =>
  reading.catch((error) => {
    if (error instanceof ToolError) return null;
    throw error;
  });
