import { NextRequest } from "next/server";
import { parsePvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { pvPrices } from "../../../../../../lib/publicForms/ownFormPv";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { openConfigurators } from "../../_pvConfigurators";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";

/** For trying one out: what a visitor would see. { configurator, plan } */
async function handlePost(req: NextRequest) {
  const gate = await openConfigurators(req);
  if ("error" in gate) return gate.error;
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    const plan = parsePvPlan(body?.plan);
    if (!plan || typeof body?.configurator !== "string") return badRequest();
    return json({
      success: true,
      data: await pvPrices(body.configurator, plan),
    });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost);
