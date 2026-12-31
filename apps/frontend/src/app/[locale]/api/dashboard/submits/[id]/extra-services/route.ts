import { NextRequest } from "next/server";
import ExtraService from "@com.synergy/frontend-backend-dashboard/models/extraService";
import {
  EXTRA_LIMITS,
  parseExtraService,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import { parseOrderPhotos } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { openOrder } from "../../../_order";
import { badRequest, failed, readJsonBody } from "../../../_submitWrite";
import { answerWithWork } from "../work/_work";
import { projectRoute } from "../../../_company";

/** Writes down extra work: Monteure and the office. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openOrder(req, params.id, "extraServices", [
    "office",
    "crew",
  ]);
  if ("error" in gate) return gate.error;
  try {
    const body = await readJsonBody(req);
    const input = parseExtraService(body);
    if ("error" in input) return badRequest(input.error);
    await ExtraService.create({
      ...input.value,
      photos: parseOrderPhotos(
        (body as { photos?: unknown }).photos,
        gate.submitId,
        EXTRA_LIMITS.photos
      ),
      submitId: gate.submitId,
      createdBy: gate.ctx.dbUserId,
    });
    return await answerWithWork(gate, 201);
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost);
