/** The mail with the signed PDF, to the customer and to the office. Pure. */
import type { MailContent } from "../helper/api/email/invitationMail";
import { buildOwnMail, type OwnText } from "../helper/api/email/mailLayout";
import { SIGNATURE_HINT } from "./signatures";

export const signedMail = (
  input: {
    title: string;
    project: string;
    signedAt: string;
    names: readonly string[];
    url: string;
  },
  words: OwnText
): MailContent =>
  buildOwnMail(
    words,
    {
      "unterlage.name": input.title,
      "projekt.name": input.project,
      "unterschrift.zeit": input.signedAt,
      "unterschrift.namen": input.names.join(", "),
    },
    {
      button: { label: "Zur Anfrage", url: input.url },
      footer: SIGNATURE_HINT,
    }
  );
