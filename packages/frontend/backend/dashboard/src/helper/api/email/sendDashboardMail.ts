import nodemailer from "nodemailer";
import type { MailContent } from "./invitationMail";

/** Sender of dashboard mails (same mailbox as the chat notifications). */
const MAIL_FROM = '"Synergie" <office@synergie.cc>';

/**
 * Send one mail through the dashboard's SMTP account (the same settings as
 * the chat notifications in sendMessageNotification). Throws if SMTP is not
 * configured or the server refuses the mail.
 */
export async function sendDashboardMail(
  to: string,
  content: MailContent
): Promise<void> {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
    throw new Error("SMTP is not configured");
  }
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.office365.com",
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    requireTLS: process.env.SMTP_REQUIRE_TLS === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
    tls: {
      rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED === "true",
    },
  });
  await transporter.sendMail({
    from: MAIL_FROM,
    to,
    subject: content.subject,
    text: content.text,
    html: content.html,
  });
}

export default sendDashboardMail;
