import { NextRequest, NextResponse } from "next/server";
import { mailBrand } from "../../../../../lib/publicForms/brand";
import {
  confirmationMail,
  contactOfficeMail,
} from "../../../../../lib/publicForms/mails";
import {
  invalidForm,
  limitReached,
  readForm,
} from "../../../../../lib/publicForms/responses";
import { contactFormSchema } from "../../../../../lib/publicForms/schemas";
import { sendFormMails } from "../../../../../lib/publicForms/sendFormMails";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";

/** Public: the contact form. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const form = await readForm(req, contactFormSchema);
  if (!form) return invalidForm(params.locale);

  const limited = await limitReached("contact-form-office", req, params.locale);
  if (limited) return limited;
  const noConfirmation = await limitReached("contact-form", req, params.locale);

  try {
    const brand = await mailBrand();
    await sendFormMails(
      form.to,
      contactOfficeMail(form, brand),
      noConfirmation ? null : confirmationMail("contact", brand)
    );
  } catch (error) {
    console.error("Contact form:", error);
    return NextResponse.json({ error: "not_sent" }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}

export const POST = publicRoute(handlePost);
