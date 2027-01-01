import {
  knownDealers,
  readMaterialList,
} from "@com.synergy/frontend-backend-dashboard/material/materialListStore";
import { newOfferLines } from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import { servicesOfMaterial } from "@com.synergy/frontend-backend-dashboard/material/serviceMaterialStore";
import { offerLines } from "@com.synergy/frontend-backend-dashboard/material/offerLines";
import { omitFields } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import type { OrderGate } from "../../../_order";

/**
 * The list as this user may see it. Where a line comes from, dealers to
 * choose from and what the offer would bring are for who writes the list.
 */
export async function answerWithMaterial(
  { submitId, mayManage }: OrderGate,
  status = 200
): Promise<Response> {
  const [lines, services] = await Promise.all([
    readMaterialList(submitId),
    servicesOfMaterial(submitId),
  ]);
  if (!mayManage) {
    return json(
      {
        success: true,
        data: {
          mayManage,
          lines: lines.map((line) =>
            omitFields(line, ["articleId", "source", "assumed", "asOf"])
          ),
          dealers: [],
          fromOffer: 0,
          // What is usual is for who writes the list.
          ...(services.length
            ? { services: services.map(({ key, name }) => ({ key, name })) }
            : {}),
        },
      },
      status
    );
  }
  const [dealers, offered] = await Promise.all([
    knownDealers(),
    offerLines(submitId),
  ]);
  return json(
    {
      success: true,
      data: {
        mayManage,
        lines,
        dealers,
        fromOffer: newOfferLines(lines, offered).length,
        ...(services.length ? { services } : {}),
      },
    },
    status
  );
}
