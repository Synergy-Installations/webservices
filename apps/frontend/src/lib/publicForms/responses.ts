import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import type { RateLimitedRoute } from "@com.synergy/frontend-backend-dashboard/rateLimits";

/** Far above a fully answered questionnaire; files never pass through here. */
const MAX_BODY_CHARS = 500_000;

/** The checked body of a form, or null if it is not what the form sends. */
export async function readForm<T extends z.ZodType>(
  req: NextRequest,
  schema: T
): Promise<z.infer<T> | null> {
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return null;
    return schema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

type Texts = { de: string; en: string };

const inLocale = (texts: Texts, locale: string) =>
  locale === "en" ? texts.en : texts.de;

const NOT_NOW: Texts = {
  de: "Gerade kommen sehr viele Anfragen. Bitte versuchen Sie es später noch einmal oder schreiben Sie uns direkt an {office}.",
  en: "We are receiving a lot of requests right now. Please try again later or write to us directly at {office}.",
};
// The questionnaire is already stored when its mails are sent.
const SAVED_WITHOUT_MAIL: Texts = {
  de: "Ihre Anfrage ist gespeichert, Sie müssen nichts noch einmal senden. Nur die Bestätigung per E-Mail können wir gerade nicht schicken, weil sehr viele Anfragen kommen.",
  en: "Your request is saved, there is no need to send it again. We just cannot send the confirmation email right now because we are receiving a lot of requests.",
};
const TOO_MANY_FILES: Texts = {
  de: "Gerade werden sehr viele Dateien hochgeladen. Bitte versuchen Sie es später noch einmal.",
  en: "A lot of files are being uploaded right now. Please try again later.",
};

/**
 * Without the limits of the dashboard, of own questionnaires and of other
 * programs, which have their own sentences.
 */
type FormRoute = Exclude<
  RateLimitedRoute,
  | "company-invitation"
  | "company-domain"
  | "company-sign-up"
  | "content-policy"
  | "help-request"
  | "process-hook"
  | `own-form-${string}`
>;

/** The forms show these sentences to the visitor. */
const TOO_MANY: Record<FormRoute, Texts> = {
  "contact-form": NOT_NOW,
  "contact-form-office": NOT_NOW,
  "contact-funnel": SAVED_WITHOUT_MAIL,
  "contact-funnel-office": SAVED_WITHOUT_MAIL,
  "funnel-submit": NOT_NOW,
  "funnel-user": NOT_NOW,
  "pv-request": NOT_NOW,
  "adviser-request": NOT_NOW,
  "assistant-request": NOT_NOW,
  // The questionnaire is already stored when its appointment is booked.
  "montage-booking": {
    de: "Ihre Anfrage ist gespeichert. Den Termin konnten wir gerade nicht buchen, wir melden uns bei Ihnen.",
    en: "Your request is saved. We could not book the appointment right now and will get in touch with you.",
  },
  "upload-url": TOO_MANY_FILES,
  "form-upload": TOO_MANY_FILES,
  "app-login": {
    de: "Das waren gerade zu viele Versuche. Bitte versuchen Sie es in einer Stunde noch einmal.",
    en: "Too many attempts. Please try again in an hour.",
  },
  "app-device": NOT_NOW,
  "funnel-extract": {
    de: "Die KI-Auswertung ist gerade ausgelastet. Bitte versuchen Sie es später noch einmal oder füllen Sie die Felder selbst aus.",
    en: "The AI analysis is busy right now. Please try again later or fill in the fields yourself.",
  },
};

const CHECK_INPUT: Texts = {
  de: "Bitte prüfen Sie Ihre E-Mail-Adresse und kürzen Sie sehr lange Texte.",
  en: "Please check your email address and shorten very long texts.",
};

export function invalidForm(locale: string): NextResponse {
  return NextResponse.json(
    { error: "invalid_body", message: inLocale(CHECK_INPUT, locale) },
    { status: 400 }
  );
}

/** The 429 answer if the limit of a route is reached, otherwise null. */
export async function limitReached(
  route: FormRoute,
  req: NextRequest,
  locale: string
): Promise<NextResponse | null> {
  const { allowed, retryAfterSeconds } = await checkRateLimit(
    route,
    req.headers
  );
  if (allowed) return null;
  const { office } = await companyIdentity();
  const message = inLocale(TOO_MANY[route], locale)
    .replace("{office}", office ?? "")
    // Nobody to write to yet: only „später noch einmal“ is left.
    .replace(
      / (oder schreiben Sie uns direkt an|or write to us directly at) \./,
      "."
    );
  return NextResponse.json(
    { error: "too_many_requests", message },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}
