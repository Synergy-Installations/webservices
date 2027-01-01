/**
 * Texts of the mails about a Montagetermin — pure, no sending (see
 * sendBookingMails.ts). One for the customer, one for each Montageteam and
 * one for the office. Every value is escaped in the HTML part.
 */
import { fillLine, formatText } from "../builder/textFormat";
import { COLOR_FIELDS } from "../companies/look";
import { escapeHtml, MailContent } from "../helper/api/email/invitationMail";
import {
  GERMAN,
  inTheirWords,
  type MailWords,
  type OwnText,
} from "../helper/api/email/mailLayout";
import type { MailLook } from "../helper/api/email/mailLook";
import { asWritten, type Translate } from "../language/translate";

export type BookingMailKind =
  | "booked"
  | "rescheduled"
  | "cancelled"
  /** Only held for the customer until a day. */
  | "reserved"
  | "reminder"
  | "expired"
  /** A Montageteam cannot come: for the office. */
  | "declined";

export interface MailTeam {
  id: string;
  name: string;
  color: string;
  labels: string[];
}

export interface BookingView {
  kind: BookingMailKind;
  submitId: string;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  /** 0: nobody has entered it yet. */
  kWp: number;
  /** Instead of kWp, if it is not about Photovoltaik: „Wallbox, 2 Stück“. */
  size?: string | null;
  startDate: string;
  endDate: string;
  workingDays: string[];
  teams: MailTeam[];
  uncovered: string[];
  /** The days it was planned for before. */
  previous?: { startDate: string; endDate: string } | null;
  /** The appointment was only reserved. */
  isReservation?: boolean;
  /** Last day of the reservation. */
  reservedUntil?: string;
  equipment?: string[];
  /** The teams still have to confirm. */
  asksTeams?: boolean;
  /** For the office: something to look after. */
  notes?: string[];
  declined?: { team: string; reason: string } | null;
  /** Whom to ask, and where the dashboard is (platform/companyIdentity.ts). */
  company: string;
  /** „Montage durch …“ */
  shortName: string;
  isOperator: boolean;
  office: string;
  site: string;
  /** Logo and colours, if the company has any. */
  look?: MailLook;
}

/** What is shown, and in which language. */
type Shown = BookingView & { words: MailWords };

const LOGO =
  "https://synergy-webservices-assets.b-cdn.net/frontend/landingPage/icons/Flyer%20Synergie%20B2C%20v1.svg";
const BRAND = "#0cc0df";
const BRAND_END = "#0891b2";
const e = (value: unknown) => escapeHtml(String(value ?? ""));

/** "2026-12-07" → "Mo., 07.12.2026" */
export function formatMailDay(key: string, t: Translate = asWritten): string {
  const date = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return key;
  return t(
    date.toLocaleDateString("de-AT", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    })
  );
}

const daysFrom = (
  { startDate, endDate }: { startDate: string; endDate: string },
  t: Translate
) =>
  startDate === endDate
    ? formatMailDay(startDate, t)
    : `${formatMailDay(startDate, t)} – ${formatMailDay(endDate, t)}`;
const range = (view: Shown) => daysFrom(view, view.words.t);

const dayCount = ({ workingDays: { length }, words: { t } }: Shown) =>
  t(length === 1 ? "1 Arbeitstag" : `${length} Arbeitstage`);
const until = ({ reservedUntil, words: { t } }: Shown) =>
  formatMailDay(reservedUntil ?? "", t);
const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/* ------------------------------------------------------------- customer -- */

function customerWords(view: Shown): {
  subject: string;
  eyebrow: string;
  intro: string;
} {
  const { t } = view.words;
  const days = range(view);
  switch (view.kind) {
    case "rescheduled":
      return {
        subject: t(`Ihr Montagetermin wurde geändert – ${days}`),
        eyebrow: t("Montagetermin geändert"),
        intro: t(
          "Ihr Montagetermin wurde verschoben. Hier sind der neue Termin und alle Details."
        ),
      };
    case "cancelled":
      return {
        subject: t(`Ihr Montagetermin wurde abgesagt – ${days}`),
        eyebrow: t("Montagetermin abgesagt"),
        intro: t(
          view.isReservation
            ? "Der reservierte Montagetermin an diesen Tagen findet nicht statt. Haben Sie Fragen dazu oder möchten Sie einen neuen Termin, antworten Sie einfach auf diese E-Mail."
            : "Der Montagetermin an diesen Tagen findet nicht statt. Haben Sie Fragen dazu oder möchten Sie einen neuen Termin, antworten Sie einfach auf diese E-Mail."
        ),
      };
    case "reserved":
      return {
        subject: t(`Ihr Montagetermin ist reserviert bis ${until(view)}`),
        eyebrow: t(`Reserviert bis ${until(view)}`),
        intro: t(
          `Wir halten diese Tage bis einschließlich ${until(view)} für Sie frei. Fix wird der Termin mit Ihrem Auftrag. Danach können die Tage wieder vergeben werden.`
        ),
      };
    case "reminder":
      return {
        subject: t(`Ihr reservierter Montagetermin: noch bis ${until(view)}`),
        eyebrow: t(`Reserviert bis ${until(view)}`),
        intro: t(
          `Ihr Montagetermin ist noch bis einschließlich ${until(view)} für Sie reserviert. Möchten Sie ihn behalten, geben Sie uns bitte bis dahin den Auftrag.`
        ),
      };
    case "expired":
      return {
        subject: t(`Ihr reservierter Montagetermin ist abgelaufen – ${days}`),
        eyebrow: t("Reservierung abgelaufen"),
        intro: t(
          "Die Reservierung für diese Tage ist abgelaufen, sie können wieder vergeben werden. Möchten Sie weiterhin eine Montage, finden wir gern einen neuen Termin für Sie."
        ),
      };
    default:
      return {
        subject: t(`Ihr Montagetermin ist bestätigt – ${days}`),
        eyebrow: t("Montagetermin bestätigt"),
        intro: t(
          "Vielen Dank! Ihr Montagetermin ist fix eingeplant. Hier finden Sie alle Details auf einen Blick."
        ),
      };
  }
}

/** Intro of the program, or the paragraphs the company wrote. */
interface Words {
  subject: string;
  text: string;
  /** Rows of the mail. */
  html: string;
}

function ownWords(
  own: OwnText,
  view: Shown,
  more: Record<string, string>
): Words {
  const values = {
    ...own.common,
    "kunde.name": view.customerName,
    "termin.tage": range(view),
    "termin.dauer": dayCount(view),
    "termin.bis": view.reservedUntil ? until(view) : "",
    "termin.adresse": view.address,
    ...more,
  };
  const paragraphs = formatText(own.body, values);
  return {
    subject: fillLine(own.subject, values),
    text: paragraphs.map(({ text }) => text).join("\n\n"),
    html: paragraphs.map(({ html }) => richParagraph(html)).join(""),
  };
}

const isOver = (view: Shown) =>
  view.kind === "cancelled" || view.kind === "expired";

export const customerMail = (
  view: BookingView,
  own?: OwnText | null
): MailContent =>
  own
    ? forCustomer({ ...view, words: GERMAN }, own)
    : inTheirWords((words) => forCustomer({ ...view, words }, null));

function forCustomer(view: Shown, own: OwnText | null): MailContent {
  const { t, link } = view.words;
  const { eyebrow, ...standard } = customerWords(view);
  const { subject, text, html }: Words = own
    ? ownWords(own, view, {})
    : {
        subject: standard.subject,
        text: `${t("Guten Tag,")}\n\n${standard.intro}`,
        html: paragraph(standard.intro),
      };
  const open = view.uncovered.length
    ? t(
        `Für ${view.uncovered.join(", ")} planen wir das passende Team noch ein, wir melden uns bei Ihnen.`
      )
    : "";
  const url = link(
    `${view.site}/dashboard/submits/${view.submitId}/montagekalender`
  );
  const hint = t(
    "Der Termin ist ein Richtwert. Abweichungen, z. B. durch das Wetter, sind möglich, wir informieren Sie rechtzeitig."
  );
  const toAppointment = t("Zum Montagetermin");
  const subtitle = [
    dayCount(view),
    view.size || (view.kWp ? `${view.kWp.toLocaleString("de-AT")} kWp` : ""),
  ]
    .filter(Boolean)
    .join(" · ");

  const body = [
    html,
    view.previous ? section(t("Bisher"), oldDays(view.previous, t)) : "",
    !isOver(view) && view.address
      ? section(t("Montageort"), addressBlock(view.address))
      : "",
    section(t("Arbeitstage"), daysList(view.workingDays, t)),
    isOver(view)
      ? ""
      : section(
          t("Wer macht was"),
          `${teamTable(view.teams, null, t)}${open ? notice(open) : ""}`
        ),
    isOver(view) ? "" : button(view, url, toAppointment),
    isOver(view) ? "" : small(hint),
  ].join("");
  return {
    subject,
    text: textOf([
      text,
      facts([
        [t("Termin"), `${range(view)} (${dayCount(view)})`],
        [t("Bisher"), view.previous ? daysFrom(view.previous, t) : ""],
        [t("Montageort"), isOver(view) ? "" : view.address],
        [
          t("Team"),
          isOver(view) ? "" : view.teams.map((team) => team.name).join(", "),
        ],
      ]),
      isOver(view) ? "" : open,
      isOver(view) ? "" : `${toAppointment}: ${url}`,
      isOver(view) ? "" : hint,
    ]),
    html: layout(view, {
      preheader: `${range(view)} · ${dayCount(view)}`,
      eyebrow,
      title: range(view),
      subtitle,
      body,
    }),
  };
}

/* ------------------------------------------------------- team and office -- */

function teamWords(view: Shown): { subject: string; eyebrow: string } {
  const { t } = view.words;
  const rest = `${view.customerName ? `${view.customerName}, ` : ""}${range(view)}`;
  const eyebrow = t(
    {
      booked: "Neuer Montageauftrag",
      rescheduled: "Montageauftrag verschoben",
      cancelled: view.isReservation
        ? "Reservierung aufgehoben"
        : "Montageauftrag abgesagt",
      reserved: `Reserviert bis ${until(view)}`,
      reminder: `Reservierung endet am ${until(view)}`,
      expired: "Reservierung abgelaufen",
      declined: `${view.declined?.team ?? t("Montageteam")} hat abgelehnt`,
    }[view.kind]
  );
  return { eyebrow, subject: `${eyebrow}: ${rest}` };
}

function teamIntro({ kind }: Shown, isOffice: boolean): string {
  switch (kind) {
    case "cancelled":
      return isOffice
        ? "Die Tage sind wieder frei."
        : "Dieser Termin findet nicht statt, die Tage sind wieder frei.";
    case "expired":
      return "Der Auftrag ist nicht rechtzeitig gekommen. Die Tage sind wieder frei.";
    case "reserved":
      return "Die Tage sind reserviert. Fix wird der Termin mit dem Auftrag des Kunden.";
    case "reminder":
      return isOffice
        ? "Kommt bis dahin kein Auftrag, werden die Tage wieder frei. Im Montagekalender können Sie den Termin fix machen."
        : "Kommt bis dahin kein Auftrag, werden die Tage wieder frei.";
    case "declined":
      return "Am Termin hat sich nichts geändert. Bitte im Montagekalender ein anderes Team oder andere Tage wählen.";
    default:
      return "";
  }
}

/** For a team; without `ownTeamId` the overview for the office. */
export const teamMail = (
  view: BookingView,
  ownTeamId: string | null,
  ownText?: OwnText | null
): MailContent =>
  ownText
    ? forTeam({ ...view, words: GERMAN }, ownTeamId, ownText)
    : inTheirWords((words) => forTeam({ ...view, words }, ownTeamId, null));

function forTeam(
  view: Shown,
  ownTeamId: string | null,
  ownText: OwnText | null
): MailContent {
  const { t, link: inLanguage } = view.words;
  const { subject: standard, eyebrow } = teamWords(view);
  const isOffice = !ownTeamId;
  const own = view.teams.find((team) => team.id === ownTeamId);
  const others = own
    ? view.teams.filter((team) => team.id !== ownTeamId)
    : view.teams;
  const asks = !!own && !!view.asksTeams && !isOver(view);
  const intro = [
    teamIntro(view, isOffice),
    asks ? "Bitte sagen Sie im Montagekalender zu oder ab." : "",
  ]
    .filter(Boolean)
    .map((sentence) => t(sentence))
    .join(" ");
  const { subject, text, html }: Words = ownText
    ? ownWords(ownText, view, { "termin.art": eyebrow, "termin.satz": intro })
    : { subject: standard, text: intro, html: intro ? paragraph(intro) : "" };
  const url = inLanguage(`${view.site}/dashboard/montagekalender`);
  const urlLabel = t(asks ? "Termin bestätigen" : "Zum Montagekalender");
  const equipment = (view.equipment ?? []).join(", ");
  const power =
    view.size ||
    (view.kWp ? `${view.kWp.toLocaleString("de-AT")} kWp` : t("fehlt noch"));
  const powerName = t(view.size ? "Umfang" : "Leistung");
  const notes = isOffice ? (view.notes ?? []).map((note) => t(note)) : [];
  const open = view.uncovered.length
    ? t(`Kein Team für: ${view.uncovered.join(", ")}`)
    : "";

  const link = (href: string, text: string) =>
    `<a href="${e(href)}" style="color:#0e7490;">${e(text)}</a>`;
  const row = (label: string, value: string) => `
    <tr>
      <td style="padding:8px 0;border-top:1px solid #eef2f6;font-size:14px;color:#64748b;width:35%;vertical-align:top;">${e(label)}</td>
      <td style="padding:8px 0;border-top:1px solid #eef2f6;font-size:14px;color:#0f172a;vertical-align:top;">${value}</td>
    </tr>`;
  const details = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      ${row(t("Kunde"), e(view.customerName || "–"))}
      ${view.phone ? row(t("Telefon"), link(`tel:${view.phone.replace(/\s/g, "")}`, view.phone)) : ""}
      ${view.email ? row(t("E-Mail"), link(`mailto:${view.email}`, view.email)) : ""}
      ${row(t("Adresse"), view.address ? link(mapsUrl(view.address), view.address) : "–")}
      ${row(powerName, e(power))}
      ${equipment ? row(t("Geräte"), e(equipment)) : ""}
    </table>`;

  const body = [
    html,
    view.declined?.reason
      ? section(t("Grund"), `<p style="${TEXT}">${e(view.declined.reason)}</p>`)
      : "",
    ...notes.map((note) => section(t("Bitte ansehen"), notice(note))),
    view.previous ? section(t("Bisher"), oldDays(view.previous, t)) : "",
    own && !isOver(view)
      ? section(
          t("Ihre Aufgaben"),
          `<div style="padding:14px 16px;border-radius:12px;background:#ecfeff;border:1px solid #a5f3fc;">${chips(own.labels, t, true)}</div>`
        )
      : "",
    section(t("Arbeitstage"), daysList(view.workingDays, t)),
    section(t("Auftrag"), details),
    others.length && !isOver(view)
      ? section(
          t(own ? "Weitere Teams vor Ort" : "Teams & Aufgaben"),
          teamTable(others, ownTeamId, t)
        )
      : "",
    open && !isOver(view) ? section(t("Noch offen"), notice(open)) : "",
    button(view, url, urlLabel),
  ].join("");

  return {
    subject: isOffice ? `[${t("Montagekalender")}] ${subject}` : subject,
    text: textOf([
      `${eyebrow}: ${range(view)} (${dayCount(view)})`,
      text,
      ...notes,
      facts([
        [t("Grund"), view.declined?.reason ?? ""],
        [t("Bisher"), view.previous ? daysFrom(view.previous, t) : ""],
        [
          t("Arbeitstage"),
          view.workingDays.map((day) => formatMailDay(day, t)).join(", "),
        ],
        [t("Kunde"), view.customerName],
        [t("Telefon"), view.phone],
        [t("E-Mail"), view.email],
        [t("Adresse"), view.address],
        [powerName, power],
        [t("Geräte"), equipment],
        [t("Ihre Aufgaben"), own?.labels.join(", ") ?? ""],
        [
          t(own ? "Weitere Teams" : "Teams"),
          others
            .map(({ name, labels }) =>
              labels.length ? `${name} (${labels.join(", ")})` : name
            )
            .join("; "),
        ],
        [t("Noch offen"), isOver(view) ? "" : open],
      ]),
      `${urlLabel}: ${url}`,
    ]),
    html: layout(view, {
      preheader: `${view.customerName ? `${view.customerName} · ` : ""}${range(view)}`,
      eyebrow,
      title: range(view),
      subtitle: `${dayCount(view)} · ${
        own
          ? own.name
          : t(view.teams.length === 1 ? "1 Team" : `${view.teams.length} Teams`)
      }`,
      body,
    }),
  };
}

/* ---------------------------------------------------------------- parts -- */

const textOf = (paragraphs: string[]) =>
  paragraphs.filter(Boolean).join("\n\n");
const facts = (rows: [string, string][]) =>
  rows
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");

const TEXT = "margin:0;font-size:15px;line-height:23px;color:#334155;";

const paragraph = (text: string) =>
  `<tr><td style="padding:0 32px 24px;font-size:15px;line-height:23px;color:#334155;">${e(text)}</td></tr>`;

/** Already escaped (`formatText`). */
const richParagraph = (html: string) =>
  `<tr><td style="padding:0 32px 24px;font-size:15px;line-height:23px;color:#334155;">${html}</td></tr>`;

const small = (text: string) =>
  `<tr><td style="padding:0 32px 28px;font-size:12px;line-height:18px;color:#64748b;text-align:center;">${e(text)}</td></tr>`;

const notice = (text: string) =>
  `<p style="margin:12px 0 0;padding:12px 14px;border-radius:10px;background:#fff7ed;color:#9a3412;font-size:14px;line-height:20px;">${e(text)}</p>`;

const oldDays = (
  previous: { startDate: string; endDate: string },
  t: Translate
) =>
  `<p style="${TEXT}text-decoration:line-through;">${e(daysFrom(previous, t))}</p>`;

const daysList = (days: string[], t: Translate) =>
  `<p style="margin:0;font-size:14px;line-height:22px;color:#334155;">${days
    .map((day) => e(formatMailDay(day, t)))
    .join(" · ")}</p>`;

const addressBlock = (address: string) =>
  `<p style="margin:0;font-size:15px;line-height:22px;"><a href="${e(mapsUrl(address))}" style="color:#0e7490;text-decoration:underline;">${e(address)}</a></p>`;

function chips(labels: string[], t: Translate, highlight = false): string {
  if (!labels.length) {
    return `<span style="color:#64748b;font-size:13px;">${e(t("Unterstützung vor Ort"))}</span>`;
  }
  return labels
    .map(
      (label) =>
        `<span style="display:inline-block;margin:2px 4px 2px 0;padding:4px 10px;border-radius:999px;font-size:13px;line-height:18px;${
          highlight
            ? `background:${BRAND};color:#ffffff;`
            : "background:#e0f7fb;color:#0e7490;"
        }">${e(label)}</span>`
    )
    .join("");
}

const teamTable = (teams: MailTeam[], ownTeamId: string | null, t: Translate) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${teams
    .map(
      (team) => `
      <tr>
        <td style="padding:12px 0;border-top:1px solid #eef2f6;vertical-align:top;width:40%;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:${/^#[0-9a-f]{6}$/i.test(team.color) ? team.color : BRAND};margin-right:8px;"></span>
          <strong style="font-size:15px;color:#0f172a;">${e(team.name)}</strong>
        </td>
        <td style="padding:12px 0;border-top:1px solid #eef2f6;vertical-align:top;">${chips(team.labels, t, team.id === ownTeamId)}</td>
      </tr>`
    )
    .join("")}</table>`;

/** Colour of the head and the button. White text stands on it. */
const brandOf = ({ look, isOperator }: Shown): string =>
  look?.color || (isOperator ? BRAND : COLOR_FIELDS.color.standard);

const button = (view: Shown, href: string, label: string) => `
  <tr><td style="padding:0 32px 28px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:4px auto 0;">
      <tr><td style="border-radius:10px;background:${brandOf(view)};">
        <a href="${e(href)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">${e(label)}</a>
      </td></tr>
    </table>
  </td></tr>`;

const section = (title: string, body: string) => `
  <tr>
    <td style="padding:0 32px 24px;">
      <p style="margin:0 0 8px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#64748b;font-weight:bold;">${e(title)}</p>
      ${body}
    </td>
  </tr>`;

/** Logo of the company, else its name. */
const logoOf = ({ look, isOperator, company }: Shown): string =>
  look?.logoUrl
    ? `<img src="${e(look.logoUrl)}" alt="${e(company)}" height="56" style="display:block;height:56px;width:auto;max-width:260px;border:0;" />`
    : isOperator
      ? `<img src="${LOGO}" alt="Synergiemontagen" width="140" style="display:block;max-width:140px;height:auto;border:0;" />`
      : `<p style="margin:0;font-size:20px;line-height:28px;font-weight:bold;color:#0f172a;">${e(company)}</p>`;

function layout(
  view: Shown,
  {
    preheader,
    eyebrow,
    title,
    subtitle,
    body,
  }: {
    preheader: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    body: string;
  }
): string {
  const brand = brandOf(view);
  // Without colours of its own SYNERGIE keeps its two blues.
  const brandEnd = brand === BRAND ? BRAND_END : brand;
  const { t } = view.words;
  return `<!doctype html>
<html lang="${view.words.language}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${e(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.08);">
          <tr>
            <td align="center" style="padding:24px 32px;background:#ffffff;border-bottom:1px solid #eef2f6;">
              ${logoOf(view)}
            </td>
          </tr>
          <tr>
            <td style="padding:32px;background:${brand};background-image:linear-gradient(135deg,${brand} 0%,${brandEnd} 100%);color:#ffffff;">
              <p style="margin:0 0 8px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;font-weight:bold;opacity:0.9;">${e(eyebrow)}</p>
              <h1 style="margin:0;font-size:26px;line-height:32px;font-weight:bold;color:#ffffff;">${e(title)}</h1>
              <p style="margin:10px 0 0;font-size:15px;line-height:22px;color:#ecfeff;">${e(subtitle)}</p>
            </td>
          </tr>
          <tr><td style="height:24px;line-height:24px;">&nbsp;</td></tr>
          ${body}
          <tr>
            <td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #eef2f6;text-align:center;font-size:12px;line-height:18px;color:#64748b;">
              © ${new Date().getFullYear()} ${view.isOperator ? "Synergie.cc" : e(view.company)} – ${e(t("Alle Rechte vorbehalten."))}<br />
              ${
                view.office
                  ? e(
                      t(
                        `Fragen? Antworten Sie einfach auf diese E-Mail oder schreiben Sie an ${view.office}.`
                      )
                    ).replace(
                      ` ${e(view.office)}`,
                      () => `
              <a href="mailto:${e(view.office!)}" style="color:#0e7490;">${e(view.office!)}</a>`
                    )
                  : e(t("Fragen? Antworten Sie einfach auf diese E-Mail."))
              }
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
