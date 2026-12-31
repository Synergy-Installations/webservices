import { NextRequest } from "next/server";
import { companyValues } from "@com.synergy/frontend-backend-dashboard/builder/ownText";
import {
  isTextKey,
  textErrors,
} from "@com.synergy/frontend-backend-dashboard/builder/texts";
import { previewMail } from "@com.synergy/frontend-backend-dashboard/builder/textSamples";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { json, requireAdmin } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { badRequest, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../_settings";

/**
 * „Testmail an mich“: { key, subject, body } with invented data. Goes to the
 * address of the person who asks and nowhere else; nothing is saved.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("mailTexts");
  if (off) return off;
  const body = await readJsonBody(req);
  const input = isObject(body) ? body : {};
  if (!isTextKey(input.key)) return badRequest();
  const words = {
    subject: readText(input.subject),
    body: readText(input.body),
  };
  const errors = textErrors(input.key, words);
  if (Object.keys(errors).length) {
    return refuse(
      Object.fromEntries(
        Object.entries(errors).map(([field, message]) => [
          `${input.key}.${field}`,
          message,
        ])
      )
    );
  }
  const mail = previewMail(input.key, words, await companyValues());
  if (!mail) return badRequest("Dieser Text ist keine E-Mail.");
  const person = await User.findById(gate.ctx.dbUserId, "emailAddress").lean<{
    emailAddress?: string;
  }>();
  if (!person?.emailAddress) {
    return badRequest("Zu Ihrem Konto gibt es keine E-Mail-Adresse.");
  }
  try {
    await sendDashboardMail(person.emailAddress, {
      // Without `inWords`: a test shows the text as the customer gets it.
      text: mail.text,
      html: mail.html,
      subject: `Test: ${mail.subject}`,
    });
  } catch (error) {
    console.error("TEST_MAIL_FAILED", error);
    return json(
      {
        success: false,
        error: "Die E-Mail ließ sich nicht senden. Bitte später noch einmal.",
      },
      503
    );
  }
  return json({ success: true, data: { to: person.emailAddress } });
}

export const POST = companyRoute(handlePost, { costs: "mail" });
