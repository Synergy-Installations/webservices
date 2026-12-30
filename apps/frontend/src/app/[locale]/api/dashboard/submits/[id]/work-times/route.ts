import { NextRequest } from "next/server";
import WorkTime from "@com.synergy/frontend-backend-dashboard/models/workTime";
import { parseWorkTime } from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { openOrder } from "../../../_order";
import { badRequest, failed, readJsonBody } from "../../../_submitWrite";
import { answerWithWork } from "../work/_work";

/** Writes down the hours of a day: Monteure and the office. */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openOrder(req, params.id, "extraServices", [
    "office",
    "crew",
  ]);
  if ("error" in gate) return gate.error;
  try {
    const input = parseWorkTime(await readJsonBody(req));
    if ("error" in input) return badRequest(input.error);
    await WorkTime.create({
      ...input.value,
      submitId: gate.submitId,
      createdBy: gate.ctx.dbUserId,
    });
    return await answerWithWork(gate, 201);
  } catch (error) {
    return failed(error);
  }
}
