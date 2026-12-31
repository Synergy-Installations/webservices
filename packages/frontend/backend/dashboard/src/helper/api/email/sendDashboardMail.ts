import nodemailer from "nodemailer";
import { submitIdIn } from "../../../closing/failureKinds";
import { noteFailure } from "../../../closing/noteFailure";
import { companyIdentity } from "../../../platform/companyIdentity";
import type { MailContent } from "./invitationMail";

/**
 * Sender of every dashboard mail (invitations, step assignments, chat
 * notifications, access requests): the name of the company this is about,
 * and answers go to its office.
 */
async function sender(): Promise<{ from: string; replyTo?: string }> {
  const { from, replyTo } = await companyIdentity();
  return { from, ...(replyTo ? { replyTo } : {}) };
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
  attachments: MailAttachment[] = []
): Promise<void> {
  try {
    const transporter = createTransport();
    await transporter.sendMail({
      ...(await sender()),
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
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
 * others' addresses. One after the other; a refused address does not stop
 * the rest. Throws only if SMTP is not configured.
 */
export async function sendDashboardMailEach(
  addresses: string[],
  content: MailContent
): Promise<{ sent: string[]; failed: string[] }> {
  const transporter = createTransport();
  const from = await sender();
  const sent: string[] = [];
  const failed: string[] = [];
  for (const to of addresses) {
    try {
      await transporter.sendMail({
        ...from,
        to,
        subject: content.subject,
        text: content.text,
        html: content.html,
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
