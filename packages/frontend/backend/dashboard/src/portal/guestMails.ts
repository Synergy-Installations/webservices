/** One company tells the other what happened to a job. Server only. */
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { runAsCompany } from "../platform/companyContext";
import { companyIdentity, linkOrigin } from "../platform/companyIdentity";
import type { StoredAssignment } from "./assignmentStore";
import { periodText } from "./guestRules";

export type GuestNews =
  | "offered"
  | "asked"
  | "answered"
  | "accepted"
  | "declined"
  | "endedByOwner"
  | "endedByGuest";

const TEXTS: Record<
  GuestNews,
  { subject: (from: string) => string; text: (from: string) => string }
> = {
  offered: {
    subject: (from) => `Auftrag von ${from}`,
    text: (from) => `${from} bietet Ihrer Firma einen Auftrag an.`,
  },
  asked: {
    subject: (from) => `Rückfrage von ${from}`,
    text: (from) => `${from} hat eine Frage zu Ihrem Auftrag.`,
  },
  answered: {
    subject: (from) => `Antwort von ${from}`,
    text: (from) => `${from} hat auf Ihre Frage geantwortet.`,
  },
  accepted: {
    subject: (from) => `${from} nimmt den Auftrag an`,
    text: (from) =>
      `${from} nimmt Ihren Auftrag an und teilt jetzt die eigenen Leute ein.`,
  },
  declined: {
    subject: (from) => `${from} nimmt den Auftrag nicht an`,
    text: (from) => `${from} kann Ihren Auftrag nicht annehmen.`,
  },
  endedByOwner: {
    subject: (from) => `Auftrag von ${from} beendet`,
    text: (from) =>
      `${from} hat den Auftrag beendet. Ihre Leute sehen das Projekt nicht mehr.`,
  },
  endedByGuest: {
    subject: (from) => `${from} hat den Auftrag beendet`,
    text: (from) =>
      `${from} hat den Auftrag beendet. Die Leute dieser Firma sehen das Projekt nicht mehr.`,
  },
};

const TO_GUEST: readonly GuestNews[] = ["offered", "answered", "endedByOwner"];

/**
 * Never fails what was already saved. False if no mail went out, so that the
 * page can say so.
 */
export async function tellOtherSide(
  job: StoredAssignment,
  news: GuestNews,
  requestOrigin: string,
  /** The question or answer itself. */
  note?: string
): Promise<boolean> {
  const toGuest = TO_GUEST.includes(news);
  const inOwner = <T>(work: () => Promise<T>) =>
    runAsCompany(job.tenantId, work);
  const inGuest = <T>(work: () => Promise<T>): Promise<T | null> =>
    job.guestCompanyId
      ? runAsCompany(job.guestCompanyId, work)
      : Promise.resolve(null);
  try {
    const [owner, guest] = await Promise.all([
      inOwner(companyIdentity),
      inGuest(companyIdentity),
    ]);
    const to = toGuest
      ? (guest?.office ?? job.emailAddress)
      : (owner.office ?? null);
    if (!to) return false;
    const from = toGuest ? owner.name : (guest?.name ?? job.emailAddress);
    const { subject, text } = TEXTS[news];
    const origin = toGuest
      ? ((await inGuest(() => linkOrigin(requestOrigin))) ?? requestOrigin)
      : await inOwner(() => linkOrigin(requestOrigin));
    const mail = buildDashboardMail({
      subject: subject(from),
      paragraphs: [text(from), ...(note ? [note] : [])],
      facts: [
        ["Umfang", job.scope],
        ["Zeitraum", periodText(job)],
      ],
      button: {
        label: toGuest ? "Auftrag ansehen" : "Projekt öffnen",
        url: `${origin}/at-AT/dashboard/${
          toGuest ? "auftraege" : `submits/${job.submitId}/members`
        }`,
      },
      footer: job.guestCompanyId
        ? undefined
        : "Noch kein Konto? Melden Sie sich mit genau dieser E-Mail-Adresse an und legen Sie Ihre Firma an. Für Aufträge von anderen kostet das nichts.",
    });
    // The mail comes from the company that did something.
    const send = () => sendDashboardMail(to, mail);
    if (toGuest || !job.guestCompanyId) await inOwner(send);
    else await inGuest(send);
    return true;
  } catch (error) {
    console.error("GUEST_MAIL_FAILED", news, error);
    return false;
  }
}
