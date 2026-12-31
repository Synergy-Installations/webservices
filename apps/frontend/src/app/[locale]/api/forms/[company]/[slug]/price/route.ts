import { NextRequest } from "next/server";
import { parsePvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import {
  pvPrices,
  usesConfigurator,
} from "../../../../../../../lib/publicForms/ownFormPv";
import { json } from "../../../../dashboard/_auth";
import { formRoute } from "../../../../dashboard/_company";
import { openVisit, refuseForm } from "../../../_ownForm";

type Params = { params: { slug: string } };

/**
 * What the planned system costs, as far as the company shows it:
 * { visit, configurator, plan }. The price list itself never leaves here.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openVisit(req, params.slug);
  if ("error" in opened) return opened.error;
  const { form, body, words } = opened;
  if (!usesConfigurator(form.definition, body.configurator)) {
    return refuseForm("Not available", 404);
  }
  const plan = parsePvPlan(body.plan);
  if (!plan) return refuseForm("Not valid");
  const { allowed } = await checkRateLimit("own-form-price", req.headers);
  if (!allowed) return refuseForm(words("tooMany"), 429);
  try {
    return json({
      success: true,
      data: await pvPrices(body.configurator, plan),
    });
  } catch (error) {
    console.error("OWN_FORM_PRICE_FAILED", error);
    return refuseForm(words("failed"), 500);
  }
}

export const POST = formRoute(handlePost);
