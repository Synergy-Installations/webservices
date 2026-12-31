import { mailLook } from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import type { MailContent } from "@com.synergy/frontend-backend-dashboard/mail/invitationMail";
import { withLook } from "@com.synergy/frontend-backend-dashboard/mail/mailLook";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { sendFormMail } from "./sendMail";

/** A mail of an own questionnaire, in the name and the look of the company. */
export async function sendOwnFormMail(
  to: string,
  mail: MailContent,
  replyTo?: string
): Promise<void> {
  const [{ name }, look] = await Promise.all([companyIdentity(), mailLook()]);
  const { subject, text, html } = withLook(mail, look, name);
  await sendFormMail(to, { subject, text, html }, replyTo);
}
