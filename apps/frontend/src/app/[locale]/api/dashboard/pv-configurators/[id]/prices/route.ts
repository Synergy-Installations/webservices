import { NextRequest } from "next/server";
import {
  saveConfiguratorPrices,
  toConfiguratorView,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import {
  checkPriceList,
  type PvPriceList,
} from "@com.synergy/frontend-backend-dashboard/pvPrices";
import { hasPrices } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/samplePriceList";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import {
  configuratorAnswer,
  openConfigurator,
  type OpenedConfigurator,
  recordConfigurator,
} from "../../../_pvConfigurators";
import {
  badRequest,
  failed,
  notFound,
  readJsonBody,
} from "../../../_submitWrite";

type Params = { params: { id: string } };

/** The price list as a file, like on „PV-Preise“. */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openConfigurator(req, params.id);
  if ("error" in gate) return gate.error;
  const result = checkPriceList(await readJsonBody(req));
  if ("error" in result) {
    return json({ success: false, error: result.error }, 400);
  }
  return hasPrices(result.list)
    ? store(gate, result.list)
    : badRequest("In dieser Datei stehen noch keine Preise.");
}

/** Without one, visitors see no prices. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await openConfigurator(req, params.id);
  return "error" in gate ? gate.error : store(gate, null);
}

/** The protocol names the date of the list, never a price. */
async function store(
  { ctx, configurator }: OpenedConfigurator,
  list: PvPriceList | null
): Promise<Response> {
  try {
    const saved = await saveConfiguratorPrices(String(configurator._id), list);
    if (!saved) return notFound();
    await recordConfigurator(ctx, saved, "update", [
      {
        key: "Preisliste",
        before: toConfiguratorView(configurator).prices?.stand ?? null,
        after: list?.stand ?? null,
      },
    ]);
    return json({ success: true, data: await configuratorAnswer(saved) });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut, { costs: "import" });
export const DELETE = companyRoute(handleDelete);
