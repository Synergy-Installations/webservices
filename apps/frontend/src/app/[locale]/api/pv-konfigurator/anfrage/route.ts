import { createTranslator } from "next-intl";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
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
import { loadPriceList } from "@com.synergy/frontend-backend-dashboard/pvPriceListStore";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { POST as createSubmit } from "../../dashboard/submits/route";

export const runtime = "nodejs";

const OFFICE = "office@synergie.cc";

const textsIn = (locale: string): Translate =>
  createTranslator({
    locale,
    messages: (locale === "en" ? english : german) as Record<string, any>,
    namespace: "LandingPage.PvConfigurator",
  }) as Translate;

const refuse = (error: string, status = 400) =>
  NextResponse.json({ success: false, error }, { status });

/** One Anfrage like any other: the dashboard's own route stores it. */
async function storeSubmit(
  req: NextRequest,
  content: { title: string; emailAddress: string; data: unknown }
): Promise<string> {
  const headers = new Headers(req.headers);
  headers.delete("content-length");
  const response = await createSubmit(
    new NextRequest(new URL("/api/dashboard/submits", req.url), {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...content,
        status: {
          code: "waiting-for-approval",
          message: "Anfrage eingegangen, warten auf Genehmigung",
          color: "LimeGreen",
        },
      }),
    })
  );
  const id = response.ok ? (await response.json())?.data?._id : null;
  if (!id) throw new Error(`Submit could not be saved (${response.status})`);
  return String(id);
}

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
 * Public: an Anfrage from the PV-Konfigurator. It is stored first; prices and
 * e-mails are extras that never undo it, so nobody has to send it twice.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  // A field people do not see. Programs fill it in and learn nothing here.
  if (body?.website) return NextResponse.json({ success: true });

  const plan = parsePvPlan(body?.plan);
  const contact = parseContact(body?.contact);
  if (!plan || !contact) return refuse("Incomplete");
  if (body.consent !== true) return refuse("Consent missing");
  if (typeof body.data !== "object" || !body.data || Array.isArray(body.data)) {
    return refuse("Incomplete");
  }

  const locale = body.locale === "en" ? "en" : "at-AT";
  const texts = textsIn("at-AT");

  const limited = await limitReached("pv-request", req, locale);
  if (limited) return limited;

  let submitId: string;
  try {
    submitId = await storeSubmit(req, {
      title: submitTitle(plan, texts),
      emailAddress: contact.email,
      data: body.data,
    });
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
  };
  const results = await Promise.allSettled([
    send(OFFICE, officeMail(input, texts), contact.email),
    send(contact.email, visitorMail(input, textsIn(locale), locale)),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("PV request, e-mail:", result.reason);
    }
  }
  return NextResponse.json({ success: true }, { status: 201 });
}
