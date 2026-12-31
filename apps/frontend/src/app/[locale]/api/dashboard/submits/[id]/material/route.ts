import { NextRequest } from "next/server";
import { MATERIAL_LIMITS } from "@com.synergy/frontend-backend-dashboard/material/billOfMaterials";
import {
  addMaterialLines,
  readMaterialList,
} from "@com.synergy/frontend-backend-dashboard/material/materialListStore";
import {
  newOfferLines,
  parseListedMaterial,
} from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import { offerLines } from "@com.synergy/frontend-backend-dashboard/material/offerLines";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { NO_ORDER_RIGHT, openOrder } from "../../../_order";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../_submitWrite";
import { answerWithMaterial } from "./_material";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

/** The material of an Anfrage, for the office and the Monteure. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openOrder(req, params.id, "materialList", [
    "office",
    "crew",
  ]);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithMaterial(gate);
  } catch (error) {
    return failed(error);
  }
}

/**
 * New lines: { lines: [...] } by hand or pasted (`origin: "pasted"`), or
 * { fromOffer: true } for what the accepted offer has and the list has not.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openOrder(req, params.id, "materialList", ["office"]);
  if ("error" in gate) return gate.error;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();

    if (body.fromOffer === true) {
      const [existing, offered] = await Promise.all([
        readMaterialList(gate.submitId),
        offerLines(gate.submitId),
      ]);
      const added = await addMaterialLines(
        gate.submitId,
        newOfferLines(existing, offered)
      );
      return added ? await answerWithMaterial(gate, 201) : tooMany();
    }

    if (!Array.isArray(body.lines) || !body.lines.length) return badRequest();
    if (body.lines.length > MATERIAL_LIMITS.lines) return tooMany();
    const origin = {
      source: body.origin === "pasted" ? "eingefügte Liste" : "von Hand",
      assumed: false,
      asOf: todayInVienna(),
    };
    const lines = [];
    for (let index = 0; index < body.lines.length; index++) {
      const sent: unknown = body.lines[index];
      const line = parseListedMaterial({
        ...(isObject(sent) ? sent : {}),
        ...origin,
      });
      if ("error" in line) {
        return badRequest(
          body.lines.length === 1
            ? line.error
            : `Zeile ${index + 1}: ${line.error}`
        );
      }
      lines.push(line.value);
    }
    const added = await addMaterialLines(gate.submitId, lines);
    return added ? await answerWithMaterial(gate, 201) : tooMany();
  } catch (error) {
    return failed(error);
  }
}

const tooMany = () =>
  badRequest(`Es sind höchstens ${MATERIAL_LIMITS.lines} Zeilen möglich.`);

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
