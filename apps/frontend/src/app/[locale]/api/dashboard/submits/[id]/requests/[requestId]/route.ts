import { NextRequest } from "next/server";
import {
  isDayKey,
  isObject,
  readText,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { requestWithdrawn } from "@com.synergy/frontend-backend-dashboard/processes/receive";
import {
  isOpen,
  type StoredRequest,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import { tellAsked } from "@com.synergy/frontend-backend-dashboard/requests/requestNotices";
import {
  accept,
  askAgain,
  noteReminder,
  RequestProblem,
  setDeadline,
  withdraw,
} from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import { projectRoute } from "../../../../_company";
import { NO_ORDER_RIGHT, type OrderGate } from "../../../../_order";
import {
  answerWithRequests,
  customersIn,
  openRequest,
  requestFailed,
} from "../../../../_requests";
import { badRequest, forbidden, readJsonBody } from "../../../../_submitWrite";

/** A deadline somebody chose; undefined: it makes no sense. */
function readDeadline(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  return isDayKey(value) && value >= todayInVienna() ? value : undefined;
}

const DEADLINE_OVER = "Die Frist ist schon vorbei.";

const ACTIONS: Record<
  string,
  (
    gate: OrderGate,
    request: StoredRequest,
    body: Record<string, unknown>
  ) => Promise<unknown>
> = {
  accept: async (gate, request) =>
    accept(request, gate.ctx.dbUserId, await customersIn(gate)),
  again: async (gate, request, body) => {
    const dueDate = readDeadline(body.dueDate);
    if (dueDate === undefined) throw new RequestProblem(DEADLINE_OVER, 400);
    const next = await askAgain(
      request,
      { reason: readText(body.reason), dueDate },
      gate.ctx.dbUserId
    );
    await tellAsked([next], "again");
  },
  withdraw: async (gate, request) => {
    await withdraw(request, gate.ctx.dbUserId);
    await requestWithdrawn(request.submitId);
  },
  deadline: (_gate, request, body) => {
    const dueDate = readDeadline(body.dueDate);
    if (dueDate === undefined) throw new RequestProblem(DEADLINE_OVER, 400);
    return setDeadline(request, dueDate);
  },
  remind: async (gate, request) => {
    if (!isOpen(request.state)) {
      throw new RequestProblem("Es ist schon da.");
    }
    const isFirst = await noteReminder(request, todayInVienna(), {
      counts: false,
      byUserId: gate.ctx.dbUserId,
    });
    if (!isFirst) throw new RequestProblem("Heute wurde schon erinnert.");
    const told = await tellAsked([request], "late");
    if (!told.people) {
      throw new RequestProblem(
        "Es gibt niemanden, der erinnert werden kann.",
        400
      );
    }
  },
};

/** { action, reason?, dueDate?, revision? } from the office. */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { id: string; requestId: string } }
) {
  const opened = await openRequest(req, params);
  if ("error" in opened) return opened.error;
  const { gate, request } = opened;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  const body = await readJsonBody(req);
  const action =
    isObject(body) && typeof body.action === "string"
      ? Object.entries(ACTIONS).find(([name]) => name === body.action)?.[1]
      : null;
  if (!action || !isObject(body)) return badRequest();
  try {
    if (
      typeof body.revision === "number" &&
      body.revision !== request.revision
    ) {
      throw new RequestProblem(
        "Das hat sich gerade geändert. Bitte noch einmal ansehen."
      );
    }
    await action(gate, request, body);
    return await answerWithRequests(gate);
  } catch (error) {
    return requestFailed(error);
  }
}

export const PATCH = projectRoute(handlePatch);
