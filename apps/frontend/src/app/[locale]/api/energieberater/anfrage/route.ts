import { createTranslator } from "next-intl";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  adviserRates,
  openGoals,
} from "@com.synergy/frontend-backend-dashboard/adviser/adviserStore";
import {
  adviserOfficeMail,
  adviserSubmitTitle,
  adviserVisitorMail,
} from "@com.synergy/frontend-backend-dashboard/adviser/mail";
import { parseAdviserCase } from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import { requestOf } from "@com.synergy/frontend-backend-dashboard/adviser/result";
import { attachAdviserRequest } from "@com.synergy/frontend-backend-dashboard/adviser/submitForm";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/adviser/summary";
import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import { customerFromForm } from "@com.synergy/frontend-backend-dashboard/invitations";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { loadVisitorFeatures } from "@com.synergy/frontend-backend-dashboard/adviser/offeredStore";
import { parseContact } from "@com.synergy/frontend-backend-dashboard/pvContact";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { mailBrand } from "../../../../../lib/publicForms/brand";
import {
  limitReached,
  readForm,
} from "../../../../../lib/publicForms/responses";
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
    namespace: "LandingPage.Adviser",
  }) as Translate;

const refuse = (error: string, status = 400) =>
  NextResponse.json({ success: false, error }, { status });

/**
 * Public: an Anfrage from the Berater, on the same way as one from the
 * PV-Konfigurator. It is stored first; the e-mails never undo it.
 */
async function handlePost(req: NextRequest) {
  const features = await loadVisitorFeatures();
  const open = openGoals(features);
  if (!open.length) return refuse("Not available", 404);
  const body = await readForm(req, z.record(z.string(), z.unknown()));
  // A field people do not see. Programs fill it in and learn nothing here.
  if (body?.extraNote) return NextResponse.json({ success: true });

  const parsed = parseAdviserCase(body?.case);
  const contact = parseContact(body?.contact);
  if (!body || !parsed || !contact) return refuse("Incomplete");
  if (!open.includes(parsed.product)) return refuse("Not available", 404);
  if (body.consent !== true) return refuse("Consent missing");
  if (!isObject(body.data)) return refuse("Incomplete");

  const locale = body.locale === "en" ? "en" : "at-AT";
  const texts = textsIn("at-AT");
  const limited = await limitReached("adviser-request", req, locale);
  if (limited) return limited;

  // The answers the server checked, with the estimate it makes of them.
  const request = requestOf(parsed, adviserRates(features));
  const { data } = body;
  attachAdviserRequest(data, request);

  let submitId: string;
  try {
    // Members, steps and `source` like every new Anfrage (_createSubmit).
    await dbConnect();
    ({ _id: submitId } = await createSubmit({
      source: `adviser-${request.product}`,
      title: adviserSubmitTitle(request, texts),
      emailAddress: contact.email,
      data,
      person: customerFromForm(data),
    }));
  } catch (error) {
    console.error("Adviser request:", error);
    return refuse("Not saved", 500);
  }

  const [site, brand] = await Promise.all([siteOrigin(), mailBrand()]);
  const results = await Promise.allSettled([
    sendToOffice(
      adviserOfficeMail({ request, contact, submitId, site, brand }, texts),
      contact.email
    ),
    sendFormMail(
      contact.email,
      adviserVisitorMail(
        { request, submitId, site, brand },
        textsIn(locale),
        locale
      )
    ),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Adviser request, e-mail:", result.reason);
      await noteFailure("formMail", result.reason, submitId);
    }
  }
  return NextResponse.json({ success: true }, { status: 201 });
}

export const POST = publicRoute(handlePost);
