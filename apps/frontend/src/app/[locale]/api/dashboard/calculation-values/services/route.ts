import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  loadCalculationValues,
  saveServicePrices,
  servicePriceChanges,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValuesStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { isPlant } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { parseServicePrices } from "@com.synergy/frontend-backend-dashboard/services/positions";
import { loadServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";
import { openPrices, refuse } from "../../partners/_prices";
import { recordSettings } from "../../settings/_settings";

/**
 * „Typische Positionen“ of one service with what they cost:
 * { service, positions, provenance }. Photovoltaik is calculated by kWp with
 * the other values. Office only.
 */
async function handlePut(req: NextRequest) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  const body = await readJsonBody(req);
  const key = isObject(body) ? body.service : null;
  const parsed = parseServicePrices(body);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const service = (await loadServices()).find((entry) => entry.key === key);
    if (!service || isPlant(service)) {
      return refuse({ service: "Diese Leistung gibt es nicht." });
    }
    const changes = await withHistory(
      "calculation",
      gate.ctx.dbUserId,
      async () => {
        const { services: before } = await loadCalculationValues();
        await saveServicePrices(service.key, parsed.value);
        const { services: after } = await loadCalculationValues();
        return servicePriceChanges(before, after);
      }
    );
    await recordSettings(gate.ctx, "calculation", changes);
    return json({ success: true, data: await loadCalculationValues() });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut);
