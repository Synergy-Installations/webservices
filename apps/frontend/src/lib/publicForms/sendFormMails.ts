import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import type { Mail } from "./mails";
import { formOffice, sendFormMail, sendToOffice } from "./sendMail";

/**
 * Sends the details to the office and the fixed confirmation to the visitor.
 * Throws if the office does not get its mail: then nothing has arrived and the
 * visitor must not be told otherwise. A failed confirmation is only logged.
 *
 * `confirmation` is null above the limit for mails to visitors: everybody can
 * type a foreign address, but the office must still get its mail.
 */
export async function sendFormMails(
  visitor: string,
  details: Mail,
  confirmation: Mail | null
): Promise<void> {
  try {
    await sendToOffice(details, visitor);
  } catch (error) {
    await noteFailure("formMail", error);
    throw error;
  }
  if (!confirmation) return;
  try {
    await sendFormMail(visitor, confirmation, await formOffice());
  } catch (error) {
    console.error("Form mails, confirmation:", error);
    await noteFailure("formMail", error);
  }
}
