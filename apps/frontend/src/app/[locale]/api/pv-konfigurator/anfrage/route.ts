import { createTranslator } from "next-intl";
import { NextRequest, NextResponse } from "next/server";
import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { parseContact } from "@com.synergy/frontend-backend-dashboard/pvContact";
import {
  type Mail,
  officeMail,
  submitTitle,
  visitorMail,
} from "@com.synergy/frontend-backend-dashboard/pvMail";
import { parsePvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  exactPrices,
  guidePrices,
} from "@com.synergy/frontend-backend-dashboard/pvPrices";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { loadPriceList } from "@com.synergy/frontend-backend-dashboard/pvPriceListStore";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { customerFromForm } from "@com.synergy/frontend-backend-dashboard/invitations";
import { storeConfiguratorPayload } from "@com.synergy/frontend-backend-dashboard/submitSources";
import { mailBrand } from "../../../../../lib/publicForms/brand";
import { limitReached } from "../../../../../lib/publicForms/responses";
import {
  sendFormMail,
  sendToOffice,
} from "../../../../../lib/publicForms/sendMail";
import { createSubmit } from "../../dashboard/_createSubmit";
import { siteOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";

const textsIn = (locale: string): Translate =>
  createTranslator({
    locale,
    messages: (locale === "en" ? english : german) as Record<string, any>,
    namespace: "LandingPage.PvConfigurator",
  }) as Translate;

const refuse = (error: string, status = 400) =>
  NextResponse.json({ success: false, error }, { status });

/**
 * Public: an Anfrage from the PV-Konfigurator. It is stored first; prices and
 * e-mails are extras that never undo it, so nobody has to send it twice.
 */
async function handlePost(req: NextRequest) {
  if (!(await isFeatureOn("pvConfigurator")))
    return refuse("Not available", 404);
  const body = await req.json().catch(() => null);
  // A field people do not see. Programs fill it in and learn nothing here.
  // Its name must mean nothing to a browser that fills in addresses.
  if (body?.extraNote) return NextResponse.json({ success: true });

  const plan = parsePvPlan(body?.plan);
  const contact = parseContact(body?.contact);
  if (!plan || !contact) return refuse("Incomplete");
  if (body.consent !== true) return refuse("Consent missing");
  if (typeof body.data !== "object" || !body.data || Array.isArray(body.data)) {
    return refuse("Incomplete");
  }
  // The questionnaire keeps the plan the server checked, not the one sent.
  if (!storeConfiguratorPayload(body.data, "pv", plan)) {
    return refuse("Incomplete");
  }

  const locale = body.locale === "en" ? "en" : "at-AT";
  const texts = textsIn("at-AT");

  const limited = await limitReached("pv-request", req, locale);
  if (limited) return limited;

  let submitId: string;
  try {
    // Members, steps and `source` like every new Anfrage (_createSubmit).
    await dbConnect();
    ({ _id: submitId } = await createSubmit({
      source: "pv-configurator",
      title: submitTitle(plan, texts),
      emailAddress: contact.email,
      data: body.data,
      person: customerFromForm(body.data),
    }));
  } catch (error) {
    console.error("PV request:", error);
    return refuse("Not saved", 500);
  }

  const list = await dbConnect()
    .then(loadPriceList)
    .catch((error) => {
      console.error("PV request, prices:", error);
      return null;
    });
  const input = {
    plan,
    contact,
    guide: guidePrices(list, plan),
    exact: list && exactPrices(list, plan),
    submitId,
    site: await siteOrigin(),
    brand: await mailBrand(),
  };
  const results = await Promise.allSettled([
    sendToOffice(officeMail(input, texts), contact.email),
    sendFormMail(contact.email, visitorMail(input, textsIn(locale), locale)),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("PV request, e-mail:", result.reason);
      await noteFailure("formMail", result.reason, submitId);
    }
  }
  return NextResponse.json({ success: true }, { status: 201 });
}

export const POST = publicRoute(handlePost);
