import { createTranslator } from "next-intl";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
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
import { attachAdviserRequest } from "@com.synergy/frontend-backend-dashboard/adviser/submitForm";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/adviser/summary";
import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import { customerFromForm } from "@com.synergy/frontend-backend-dashboard/invitations";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { loadFeatures } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { parseContact } from "@com.synergy/frontend-backend-dashboard/pvContact";
import type { Mail } from "@com.synergy/frontend-backend-dashboard/pvMail";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import {
  limitReached,
  readForm,
} from "../../../../../lib/publicForms/responses";
import { createSubmit } from "../../dashboard/_createSubmit";

export const runtime = "nodejs";

const OFFICE = "office@synergie.cc";

const textsIn = (locale: string): Translate =>
  createTranslator({
    locale,
    messages: (locale === "en" ? english : german) as Record<string, any>,
    namespace: "LandingPage.Adviser",
  }) as Translate;

const refuse = (error: string, status = 400) =>
  NextResponse.json({ success: false, error }, { status });

async function send(to: string, mail: Mail, replyTo?: string): Promise<void> {
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: OFFICE,
    to,
    replyTo,
    ...mail,
  });
  if (error) throw new Error(error.message);
}

/**
 * Public: an Anfrage from the Berater, on the same way as one from the
 * PV-Konfigurator. It is stored first; the e-mails never undo it.
 */
export async function POST(req: NextRequest) {
  const features = await loadFeatures();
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

  // The answers the server checked, with the prices it calculates with.
  const request = { ...parsed, rates: adviserRates(features) };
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

  const results = await Promise.allSettled([
    send(
      OFFICE,
      adviserOfficeMail({ request, contact, submitId }, texts),
      contact.email
    ),
    send(
      contact.email,
      adviserVisitorMail({ request, submitId }, textsIn(locale), locale)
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
