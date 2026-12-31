import { NextRequest } from "next/server";
import {
  coversAll,
  textsToAccept,
  toLinks,
} from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import {
  isConfined,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { loadPricing } from "@com.synergy/frontend-backend-dashboard/billing/pricingStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  signUpCompany,
  whyNoSignUp,
} from "@com.synergy/frontend-backend-dashboard/portal/signUp";
import {
  parseSignUp,
  SIGN_UP_REFUSALS,
  type SignUpRefusal,
} from "@com.synergy/frontend-backend-dashboard/portal/signUpRules";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { companyRoute } from "../_company";
import { requireFeature } from "../_features";
import { failed, readJsonBody } from "../_submitWrite";
import { refuse } from "../settings/_settings";

const refused = (code: SignUpRefusal) =>
  json({ success: false, error: SIGN_UP_REFUSALS[code], code }, 403);

/** Every signed-in person may ask, whatever company they are in. */
async function open(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("companySignUp");
  if (off) return { error: off };
  // Under the own domain of a company there is nothing but that company.
  if (isConfined()) {
    return { error: json({ success: false, error: "Not found" }, 404) };
  }
  const emailAddresses = await getClerkEmailAddresses(gate.ctx.userId);
  return { ctx: gate.ctx, emailAddresses };
}

/** May this person set up a company, and if not, why? */
async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    const code = await whyNoSignUp(gate.ctx.dbUserId, gate.emailAddresses);
    return json({
      success: true,
      data: {
        problem: code && SIGN_UP_REFUSALS[code],
        terms: toLinks(await textsToAccept(), req.nextUrl.origin),
        // Is there a page with prices? The switch alone does not say so.
        hasPrices: !!(await runAsCompany(OPERATOR_ID, loadPricing)),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/**
 * `{ name, kind, street, postalCode, city, uid, textIds }`; they are its
 * admin. `textIds` are the terms they said yes to.
 */
async function handlePost(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const parsed = parseSignUp(body);
  if ("errors" in parsed) return refuse(parsed.errors);
  const textIds =
    isObject(body) && Array.isArray(body.textIds)
      ? body.textIds.map(String)
      : [];
  if (!(await coversAll(textIds))) {
    return refuse({
      terms: "Bitte die Bedingungen lesen und zustimmen.",
    });
  }
  const { allowed } = await checkRateLimit("company-sign-up", req.headers);
  if (!allowed) {
    return refuse({
      name: "Das waren gerade viele Versuche. Bitte in einer Stunde weitermachen.",
    });
  }
  try {
    const made = await signUpCompany(
      gate.ctx,
      gate.emailAddresses,
      parsed.value,
      req.nextUrl.origin,
      textIds
    );
    if ("refused" in made) return refused(made.refused);
    if ("error" in made) {
      return refuse({
        name: "Für diesen Namen ist keine Adresse mehr frei. Bitte etwas ergänzen, zum Beispiel den Ort.",
      });
    }
    const { id, name, awaitsRelease } = made.company;
    return json(
      { success: true, data: { id, name, awaitsRelease: !!awaitsRelease } },
      201
    );
  } catch (error) {
    return failed(error);
  }
}

// The state of the company they are in just now does not matter.
export const GET = companyRoute(handleGet, { always: true });
export const POST = companyRoute(handlePost, { always: true });
