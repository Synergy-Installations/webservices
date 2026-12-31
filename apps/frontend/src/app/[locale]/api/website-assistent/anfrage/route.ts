import { createTranslator } from "next-intl";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { z } from "zod";
import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import { customerFromForm } from "@com.synergy/frontend-backend-dashboard/invitations";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { isWebsiteAssistantHere } from "@com.synergy/frontend-backend-dashboard/assistant/limits";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { parseContact } from "@com.synergy/frontend-backend-dashboard/pvContact";
import type { Mail } from "@com.synergy/frontend-backend-dashboard/pvMail";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import {
  ASSISTANT_SUBMIT_TITLE,
  assistantOfficeMail,
  assistantVisitorMail,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/mail";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import {
  limitReached,
  readForm,
} from "../../../../../lib/publicForms/responses";
import { createSubmit } from "../../dashboard/_createSubmit";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";

const OFFICE = "office@synergie.cc";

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
 * Public: an Anfrage from the form in the chat, on the same way as one from
 * the PV-Konfigurator. The visitor has filled it in and sent it; the chat
 * cannot. It is stored first; the e-mails never undo it.
 *
 * The limits of the chat do not count here: whoever has the form in front of
 * them can still send it.
 */
async function handlePost(req: NextRequest) {
  if (!(await isWebsiteAssistantHere())) {
    return refuse("Not available", 404);
  }
  const body = await readForm(req, z.record(z.string(), z.unknown()));
  // A field people do not see. Programs fill it in and learn nothing here.
  if (body?.extraNote) return NextResponse.json({ success: true });

  const contact = parseContact(body?.contact);
  if (!body || !contact?.message) return refuse("Incomplete");
  if (body.consent !== true) return refuse("Consent missing");
  const { data } = body;
  if (!isObject(data)) return refuse("Incomplete");

  const locale = body.locale === "en" ? "en" : "at-AT";
  const limited = await limitReached("assistant-request", req, locale);
  if (limited) return limited;

  let submitId: string;
  try {
    // Members, steps and `source` like every new Anfrage (_createSubmit).
    await dbConnect();
    ({ _id: submitId } = await createSubmit({
      source: "assistant",
      title: ASSISTANT_SUBMIT_TITLE,
      emailAddress: contact.email,
      data,
      person: customerFromForm(data),
    }));
  } catch (error) {
    console.error("Assistant request:", error);
    return refuse("Not saved", 500);
  }

  const texts = createTranslator({
    locale,
    messages: (locale === "en" ? english : german) as Record<string, any>,
    namespace: "LandingPage.Assistant",
  }) as Translate;
  const results = await Promise.allSettled([
    send(OFFICE, assistantOfficeMail(contact, submitId), contact.email),
    send(contact.email, assistantVisitorMail(submitId, texts, locale)),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Assistant request, e-mail:", result.reason);
      await noteFailure("formMail", result.reason, submitId);
    }
  }
  return NextResponse.json({ success: true }, { status: 201 });
}

export const POST = publicRoute(handlePost);
