import { NextRequest } from "next/server";
import WorkTime from "@com.synergy/frontend-backend-dashboard/models/workTime";
import {
  mayEditWorkTime,
  parseWorkTime,
} from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { openOrder } from "../../../../_order";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../../../_submitWrite";
import { actorOf, answerWithWork } from "../../work/_work";
import { projectRoute } from "../../../../_company";

type Params = { params: { id: string; timeId: string } };

async function open(req: NextRequest, { params }: Params) {
  const gate = await openOrder(
    req,
    params.id,
    "extraServices",
    ["office", "crew"],
    [params.timeId]
  );
  if ("error" in gate) return gate;
  const filter = { _id: params.timeId, submitId: gate.submitId };
  const time = await WorkTime.findOne(filter, "createdBy").lean<{
    createdBy: string;
  }>();
  if (!time) return { error: notFound() };
  if (!mayEditWorkTime(actorOf(gate), time)) {
    return {
      error: forbidden(
        "Ändern kann das nur das Büro oder wer es eingetragen hat."
      ),
    };
  }
  return { gate, filter };
}

async function handlePatch(req: NextRequest, context: Params) {
  const opened = await open(req, context);
  if ("error" in opened) return opened.error;
  try {
    const input = parseWorkTime(await readJsonBody(req));
    if ("error" in input) return badRequest(input.error);
    await WorkTime.updateOne(
      opened.filter,
      { $set: input.value },
      { runValidators: true }
    );
    return await answerWithWork(opened.gate);
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, context: Params) {
  const opened = await open(req, context);
  if ("error" in opened) return opened.error;
  try {
    await WorkTime.deleteOne(opened.filter);
    return await answerWithWork(opened.gate);
  } catch (error) {
    return failed(error);
  }
}

export const PATCH = projectRoute(handlePatch);
export const DELETE = projectRoute(handleDelete);
