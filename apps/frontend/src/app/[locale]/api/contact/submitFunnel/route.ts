import { NextRequest, NextResponse } from "next/server";
import { mailBrand } from "../../../../../lib/publicForms/brand";
import {
  confirmationMail,
  funnelOfficeMail,
} from "../../../../../lib/publicForms/mails";
import {
  limitReached,
  readForm,
} from "../../../../../lib/publicForms/responses";
import { contactFunnelSchema } from "../../../../../lib/publicForms/schemas";
import { sendFormMails } from "../../../../../lib/publicForms/sendFormMails";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";

/** Public: the mails of the questionnaire, after it has been stored. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const form = await readForm(req, contactFunnelSchema);
  if (!form) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const limited = await limitReached(
    "contact-funnel-office",
    req,
    params.locale
  );
  if (limited) return limited;
  const noConfirmation = await limitReached(
    "contact-funnel",
    req,
    params.locale
  );

  try {
    const brand = await mailBrand();
    await sendFormMails(
      form.to,
      funnelOfficeMail(form, brand),
      noConfirmation ? null : confirmationMail("funnel", brand)
    );
  } catch (error) {
    console.error("Questionnaire mails:", error);
    return NextResponse.json({ error: "not_sent" }, { status: 500 });
  }
  // The office knows; the visitor reads that no confirmation will come.
  return noConfirmation ?? NextResponse.json({ success: true });
}

export const POST = publicRoute(handlePost);
