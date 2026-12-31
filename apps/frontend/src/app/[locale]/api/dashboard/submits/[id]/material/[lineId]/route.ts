import { NextRequest } from "next/server";
import {
  changeMaterialLine,
  readMaterialList,
  removeMaterialLine,
} from "@com.synergy/frontend-backend-dashboard/material/materialListStore";
import {
  parseListedMaterial,
  parseMaterialStatus,
} from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import { readAmount } from "@com.synergy/frontend-backend-dashboard/material/pasteMaterial";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { NO_ORDER_RIGHT, openOrder } from "../../../../_order";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../../../_submitWrite";
import { answerWithMaterial } from "../_material";
import { projectRoute } from "../../../../_company";

type Params = { params: { id: string; lineId: string } };

/**
 * Changes one line. Everybody who sees the list may say where it stands and
 * how much was used ({ state, installed }); what it is and how much is
 * needed ({ name, quantity, unit, dealer, note }) only who writes the list.
 */
async function handlePatch(req: NextRequest, { params }: Params) {
  const gate = await openOrder(
    req,
    params.id,
    "materialList",
    ["office", "crew"],
    [params.lineId]
  );
  if ("error" in gate) return gate.error;
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();
    const { state, installed, ...rest } = body;
    const status = parseMaterialStatus({
      ...(state !== undefined ? { state } : {}),
      ...(installed !== undefined ? { installed } : {}),
    });
    if ("error" in status) return badRequest(status.error);

    let change: Record<string, unknown> = status.value;
    if (Object.keys(rest).length) {
      if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
      const line = (await readMaterialList(gate.submitId)).find(
        (entry) => entry._id === params.lineId
      );
      if (!line) return notFound();
      const isOtherQuantity =
        "quantity" in rest && readAmount(rest.quantity) !== line.quantity;
      const parsed = parseListedMaterial({
        ...line,
        ...rest,
        articleId: line.articleId,
        // A changed quantity no longer comes from the offer.
        source: isOtherQuantity ? "von Hand" : line.source,
        assumed: isOtherQuantity ? false : line.assumed,
        asOf: isOtherQuantity ? todayInVienna() : line.asOf,
      });
      if ("error" in parsed) return badRequest(parsed.error);
      const { state: _state, installed: _installed, ...fields } = parsed.value;
      change = { ...fields, ...change };
    }
    if (!Object.keys(change).length) return badRequest();
    if (!(await changeMaterialLine(gate.submitId, params.lineId, change))) {
      return notFound();
    }
    return await answerWithMaterial(gate);
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await openOrder(
    req,
    params.id,
    "materialList",
    ["office"],
    [params.lineId]
  );
  if ("error" in gate) return gate.error;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  try {
    await removeMaterialLine(gate.submitId, params.lineId);
    return await answerWithMaterial(gate);
  } catch (error) {
    return failed(error);
  }
}

export const PATCH = projectRoute(handlePatch);
export const DELETE = projectRoute(handleDelete);
