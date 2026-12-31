/**
 * Every mail with invented data, made by the same code as the real one: for
 * the preview, the test mail and the comparison test. Pure, also for the
 * browser.
 */
import {
  type BookingMailKind,
  type BookingView,
  customerMail,
  teamMail,
} from "../calendar/bookingMail";
import { buildAccessRequestMail } from "../helper/api/email/accessRequestMail";
import {
  buildInvitationMail,
  type MailContent,
} from "../helper/api/email/invitationMail";
import type { OwnText } from "../helper/api/email/mailLayout";
import { buildMessageMail } from "../helper/api/email/messageMail";
import {
  failureReportMail,
  weeklyCheckMail,
} from "../helper/api/email/officeMails";
import { buildStepAssignmentMail } from "../helper/api/email/stepAssignmentMail";
import { stepChangeMail } from "../helper/api/email/stepChangeMail";
import { stepReminderMail } from "../helper/api/email/stepReminderMail";
import {
  buildRequestMail,
  ownRequestText,
  type RequestLine,
  standardText,
} from "../material/materialRequest";
import { buildOfferAnswerMail, buildOfferMail } from "../offers/offerMail";
import { LETTER_TEXTS, letterMail } from "../closing/letterMail";
import type { LetterKind } from "../closing/payments";
import { signedMail } from "../documents/signedMail";
import {
  sampleValues,
  standardWords,
  type TextKey,
  type TextWords,
} from "./texts";

const SITE = "https://example.com";
const DASHBOARD = `${SITE}/dashboard`;
const PROJECT = "Dach Muster";

/** Whose mail it is; without own words the one of the program. */
const companyOf = (own: OwnText | null): string =>
  own?.common?.["firma.name"] || "Synergie Montagen";

const booking = (kind: BookingMailKind, own: OwnText | null): BookingView => ({
  kind,
  submitId: "muster",
  customerName: "Eva Muster",
  phone: "+43 1 000 00 00",
  email: "eva@example.com",
  address: "Musterweg 1, 1010 Wien",
  kWp: 10,
  startDate: "2027-03-01",
  endDate: "2027-03-02",
  workingDays: ["2027-03-01", "2027-03-02"],
  teams: [{ id: "a", name: "Team Muster", color: "#0891b2", labels: ["Dach"] }],
  uncovered: [],
  previous:
    kind === "rescheduled"
      ? { startDate: "2027-02-22", endDate: "2027-02-23" }
      : null,
  reservedUntil:
    kind === "reserved" || kind === "reminder" ? "2027-02-25" : undefined,
  company: companyOf(own),
  shortName: companyOf(own),
  isOperator: false,
  office: "buero@example.com",
  site: SITE,
});

const invitation = (kind: "invite" | "added") => (own: OwnText | null) =>
  buildInvitationMail(
    {
      kind,
      projectName: PROJECT,
      inviterName: "Max Muster",
      inviteeName: "Anna Berger",
      rights: ["read", "write"],
      actionUrl: DASHBOARD,
      projectUrl: DASHBOARD,
      companyName: companyOf(own),
    },
    own
  );
const appointment = (kind: BookingMailKind) => (own: OwnText | null) =>
  customerMail(booking(kind, own), own);

/** For mails that have no other wording than the one on the page. */
const asStandard = (key: TextKey): OwnText => ({
  ...standardWords(key),
  common: { "firma.name": companyOf(null) },
});

/** An invoice of 1.200 €, 200 € of it paid. */
const letter = (kind: LetterKind) => (own: OwnText | null) =>
  letterMail(
    {
      kind,
      invoice: {
        number: "2027-0012",
        issuedOn: "2027-03-01",
        content: {
          title: "Photovoltaik-Anlage mit 10 kWp",
          recipient: "Eva Muster",
        },
      },
      balance: {
        owedCents: 1_200_00,
        paidCents: kind === "invoice" ? 0 : 200_00,
        openCents: kind === "invoice" ? 1_200_00 : 1_000_00,
        chargeCents: 0,
        dueDay: "2027-03-15",
      },
      chargeCents: 0,
      termDay: kind === "invoice" ? null : "2027-04-01",
      account: { iban: "AT611904300234573201", bic: "" },
    },
    own ?? asStandard(LETTER_TEXTS[kind])
  );

const LINES: RequestLine[] = [
  {
    id: "1",
    articleId: null,
    name: "Modul Muster",
    quantity: 20,
    unit: "piece",
    group: "material",
  },
  {
    id: "2",
    articleId: null,
    name: "Kabel Muster",
    quantity: 50,
    unit: "metre",
    group: "material",
  },
];

const SAMPLES: Partial<Record<TextKey, (own: OwnText | null) => MailContent>> =
  {
    invitation: invitation("invite"),
    added: invitation("added"),
    stepChange: (own) =>
      stepChangeMail(
        {
          stepTitle: "Montage",
          text: {
            meaning: "Wir bauen Ihre Anlage auf.",
            customer: "Nein, wir melden uns.",
          },
          customerName: "Eva Muster",
          projectUrl: DASHBOARD,
        },
        own
      ),
    offer: (own) =>
      buildOfferMail(
        {
          offer: {
            _id: "muster",
            kind: "detail",
            status: "sent",
            tolerancePercent: null,
            number: "2027-004",
            version: 1,
            date: "2027-03-01",
            answer: null,
            canAnswer: false,
            title: "Photovoltaik-Anlage mit 10 kWp",
            recipient: "Eva Muster",
            validUntil: "2027-03-31",
            tax: { rate: 20 },
            lines: [],
            groups: [],
            totals: { netCents: 0, taxCents: 0, grossCents: 0 },
            texts: {
              intro: "",
              service: "",
              excluded: "",
              assumptions: "",
              payment: "",
            },
          },
          url: DASHBOARD,
          hasAccount: true,
          companyName: companyOf(own),
        },
        own
      ),
    appointmentBooked: appointment("booked"),
    appointmentRescheduled: appointment("rescheduled"),
    appointmentCancelled: appointment("cancelled"),
    appointmentReserved: appointment("reserved"),
    appointmentReminder: appointment("reminder"),
    appointmentExpired: appointment("expired"),
    appointmentTeam: (own) =>
      teamMail({ ...booking("booked", own), asksTeams: true }, "a", own),
    signedPaper: (own) =>
      signedMail(
        {
          title: "Abnahmeprotokoll vom 01.03.2027",
          project: PROJECT,
          signedAt: "01.03.2027, 14:05 Uhr",
          names: ["Eva Muster", "Max Muster"],
          url: DASHBOARD,
        },
        own ?? asStandard("signedPaper")
      ),
    invoiceMail: letter("invoice"),
    paymentReminder: letter("reminder"),
    firstDunning: letter("first"),
    secondDunning: letter("second"),
    stepAssignment: (own) =>
      buildStepAssignmentMail(
        {
          stepTitle: "Montage",
          projectName: PROJECT,
          assignerName: "Max Muster",
          assigneeName: "Anna Berger",
          rights: ["read", "write"],
          actionUrl: DASHBOARD,
          hasAccount: true,
          companyName: companyOf(own),
        },
        own
      ),
    stepReminder: (own) =>
      stepReminderMail(
        {
          name: "Anna Berger",
          items: [
            {
              projectName: PROJECT,
              stepTitle: "Montage",
              dueDate: "2027-03-01",
              isOverdue: false,
              url: `${SITE}/schritt`,
            },
          ],
          dashboardUrl: DASHBOARD,
        },
        own
      ),
    message: (own) =>
      buildMessageMail(
        {
          place: "step",
          placeTitle: "Montage",
          projectName: PROJECT,
          senderName: "Max Muster",
          message: "Das Material ist da.\nWir fangen morgen an.",
          earlier: [],
          replyUrl: DASHBOARD,
        },
        own
      ),
    accessRequest: (own) =>
      buildAccessRequestMail(
        {
          projectName: PROJECT,
          requesterName: "Anna Berger",
          requesterEmail: "anna@example.com",
          message: "Ich mache die Elektrik.",
          reviewUrl: DASHBOARD,
        },
        own
      ),
    offerAnswer: (own) =>
      buildOfferAnswerMail(
        {
          number: "2027-004",
          answer: {
            accepted: true,
            version: 1,
            name: "Eva Muster",
            reason: "",
            at: "2027-03-02T08:00:00Z",
            online: true,
            byUserId: "",
          },
          project: PROJECT,
          url: DASHBOARD,
        },
        own
      ),
    weeklyCheck: (own) =>
      weeklyCheckMail(
        ["1", "2"].map((id) => ({
          key: id,
          rule: "unchanged" as const,
          submitId: null,
          title: PROJECT,
          text: "",
          path: "",
          fingerprint: "",
        })),
        SITE,
        own
      ),
    failureReport: (own) =>
      failureReportMail(
        [
          {
            kind: "mail",
            submitId: null,
            code: "EAUTH",
            at: new Date("2027-03-01T08:00:00Z"),
          },
        ],
        SITE,
        own
      ),
    materialRequest: (own) =>
      buildRequestMail(
        {
          lines: LINES,
          text: own
            ? ownRequestText(own, LINES.length)
            : standardText(LINES.length),
        },
        companyOf(own)
      ),
  };

/** Null for the parts of papers: they are no mail. */
export const sampleMail = (
  key: TextKey,
  own: OwnText | null
): MailContent | null => SAMPLES[key]?.(own) ?? null;

/** With what is being typed. `common`: name and contact of the company. */
export function previewMail(
  key: TextKey,
  words: TextWords,
  common?: Record<string, string>
): MailContent | null {
  const {
    "firma.name": name,
    "firma.telefon": phone,
    "firma.mail": mail,
  } = sampleValues(key);
  return sampleMail(key, {
    ...words,
    common: common ?? {
      "firma.name": name,
      "firma.telefon": phone,
      "firma.mail": mail,
    },
  });
}
