import { noteFailure } from "@com.synergy/frontend-backend-dashboard/closing/noteFailure";
import { Resend } from "resend";
import type { Mail } from "./mails";

const OFFICE = "office@synergie.cc";

async function send(to: string, mail: Mail, replyTo: string): Promise<void> {
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: OFFICE,
    to,
    replyTo,
    ...mail,
  });
  if (error) throw new Error(`${error.name}: ${error.message}`);
}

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
    await send(OFFICE, details, visitor);
  } catch (error) {
    await noteFailure("formMail", error);
    throw error;
  }
  if (!confirmation) return;
  try {
    await send(visitor, confirmation, OFFICE);
  } catch (error) {
    console.error("Form mails, confirmation:", error);
    await noteFailure("formMail", error);
  }
}
