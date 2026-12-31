import { NextRequest } from "next/server";
import {
  applyPackage,
  makePackage,
} from "@com.synergy/frontend-backend-dashboard/builder/packages";
import {
  PACKAGE_LIMITS,
  readPackage,
} from "@com.synergy/frontend-backend-dashboard/builder/setupPackage";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { actorOf, recordArea, recordPeople } from "../../_setup";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";

async function open(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("settingsHistory");
  return off ? { error: off } : gate;
}

/**
 * How the dashboard is set up here, as a file for another company: without
 * people, keys, customers, Firmendaten and prices.
 */
async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    const { name } = await loadCompany();
    return json({ success: true, data: await makePackage(name) });
  } catch (error) {
    return failed(error);
  }
}

/**
 * Takes over such a file: { package, areas, isTry }. With `isTry` it only
 * says what would change. Nothing that is there already is taken away.
 */
async function handlePost(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = await readJsonBody(req);
  const sent = isObject(body) ? body : {};
  const setup =
    JSON.stringify(sent.package ?? null).length <= PACKAGE_LIMITS.size
      ? readPackage(sent.package)
      : null;
  if (!setup) {
    return badRequest("Das ist keine Datei mit Einstellungen.");
  }
  const isTry = sent.isTry === true;
  try {
    const parts = await applyPackage(setup, actorOf(ctx), {
      isTry,
      areas: Array.isArray(sent.areas) ? sent.areas.map(String) : undefined,
    });
    if (!isTry) {
      for (const { area, changes, people } of parts) {
        if (!changes.length) continue;
        await recordArea(ctx, area, changes, "aus einer Datei übernommen");
        await recordPeople(ctx, people);
      }
    }
    return json({
      success: true,
      data: {
        name: setup.name,
        madeAt: setup.madeAt,
        parts: parts.map(({ area, name, changes, problem }) => ({
          area,
          name,
          changes,
          problem,
        })),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
