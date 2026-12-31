import nodemailer from "nodemailer";
import { submitIdIn } from "../../../closing/failureKinds";
import { noteFailure } from "../../../closing/noteFailure";
import { companyIdentity } from "../../../platform/companyIdentity";
import { mailLook } from "../../../companies/lookStore";
import { areMailsOff } from "../../../platform/withoutMails";
import type { MailContent } from "./invitationMail";
import { withLook } from "./mailLook";
import { inTheirLanguage } from "./mailLanguage";
import type { Language } from "../../../portal/personal";

/**
 * Sender of every dashboard mail (invitations, step assignments, chat
 * notifications, access requests): the name of the company this is about,
 * and answers go to its office.
 */
async function sender(): Promise<{
  headers: { from: string; replyTo?: string };
  /** The mail with logo and colours of the company. */
  dress: (content: MailContent) => MailContent;
}> {
  const { from, replyTo, name } = await companyIdentity();
  const look = await mailLook();
  return {
    headers: { from, ...(replyTo ? { replyTo } : {}) },
    dress: (content) => withLook(content, look, name),
  };
}

export interface MailAttachment {
  /** „Angebot 2027-004.pdf“ */
  filename: string;
  content: Buffer;
  /** e.g. "application/pdf" */
  contentType: string;
}

/**
 * Send one mail through the dashboard's SMTP account (the same settings as
 * the chat notifications in sendMessageNotification). Throws if SMTP is not
 * configured or the server refuses the mail.
 */
export async function sendDashboardMail(
  to: string,
  content: MailContent,
  attachments: MailAttachment[] = [],
  /** If it cannot be looked up any more: the account is gone. */
  language?: Language
): Promise<void> {
  if (areMailsOff()) return;
  try {
    const mail = await inTheirLanguage(to, content, language);
    const transporter = createTransport();
    const { headers, dress } = await sender();
    await transporter.sendMail({
      ...headers,
      to,
      subject: mail.subject,
      text: mail.text,
      html: dress(mail).html,
      ...(attachments.length ? { attachments } : {}),
    });
  } catch (error) {
    await noteMailFailure(content, error);
    throw error;
  }
}

/** For the Fehlerbericht. */
const noteMailFailure = (content: MailContent, error: unknown): Promise<void> =>
  noteFailure("mail", error, submitIdIn(content.text));

/**
 * The same mail to several people, one mail each, so nobody sees the
 * others' addresses and everybody gets it in their language. One after the
 * other; a refused address does not stop the rest. Throws only if SMTP is not
 * configured.
 */
export async function sendDashboardMailEach(
  addresses: string[],
  content: MailContent
): Promise<{ sent: string[]; failed: string[] }> {
  if (areMailsOff()) return { sent: [], failed: [] };
  const transporter = createTransport();
  const { headers, dress } = await sender();
  const sent: string[] = [];
  const failed: string[] = [];
  for (const to of addresses) {
    try {
      const mail = await inTheirLanguage(to, content);
      await transporter.sendMail({
        ...headers,
        to,
        subject: mail.subject,
        text: mail.text,
        html: dress(mail).html,
      });
      sent.push(to);
    } catch (error) {
      console.error("DASHBOARD_MAIL_FAILED", error);
      await noteMailFailure(content, error);
      failed.push(to);
    }
  }
  return { sent, failed };
}

function createTransport() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
    throw new Error("SMTP is not configured");
  }
  return nodemailer.createTransport({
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
}

export default sendDashboardMail;
