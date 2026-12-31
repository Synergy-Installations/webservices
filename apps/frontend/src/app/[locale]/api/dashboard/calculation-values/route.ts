import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  parseValueSection,
  sectionChanges,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  loadCalculationValues,
  saveValueSection,
} from "@com.synergy/frontend-backend-dashboard/offers/calculationValuesStore";
import { json } from "../_auth";
import { failed, readJsonBody } from "../_submitWrite";
import { openPrices, refuse } from "../partners/_prices";
import { recordSettings } from "../settings/_settings";
import { companyRoute } from "../_company";

/** Prices for the work, surcharges, Aufschläge. Office only. */
async function handleGet(req: NextRequest) {
  const gate = await openPrices(req, "read", ["dealers", "offers"]);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await loadCalculationValues() });
  } catch (error) {
    return failed(error);
  }
}

/** Saves one part: { section, value, provenance }. */
async function handlePut(req: NextRequest) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  const parsed = parseValueSection(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const changes = await withHistory(
      "calculation",
      gate.ctx.dbUserId,
      async () => {
        const before = await saveValueSection(parsed.value);
        const after = await loadCalculationValues();
        return sectionChanges(parsed.value.section, before, after);
      }
    );
    await recordSettings(gate.ctx, "calculation", changes);
    return json({ success: true, data: await loadCalculationValues() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
