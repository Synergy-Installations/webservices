import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { Resend } from "resend";

export interface FormMail {
  subject: string;
  html: string;
  text?: string;
}

/** Where the details of a form go: the office of the company it was sent to. */
export async function formOffice(): Promise<string> {
  const { office } = await companyIdentity();
  if (!office) throw new Error("NO_OFFICE_ADDRESS");
  return office;
}

/** Sends one mail of a public form, in the name of the company of the page. */
export async function sendFormMail(
  to: string,
  mail: FormMail,
  replyTo?: string
): Promise<void> {
  const company = await companyIdentity();
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    // The operator writes as always: only the address.
    from: company.isOperator && company.office ? company.office : company.from,
    to,
    replyTo: replyTo ?? company.replyTo ?? undefined,
    ...mail,
  });
  if (error) throw new Error(`${error.name}: ${error.message}`);
}

/** The details for the office; answers go to who filled in the form. */
export const sendToOffice = async (
  mail: FormMail,
  visitor: string
): Promise<void> => sendFormMail(await formOffice(), mail, visitor);
