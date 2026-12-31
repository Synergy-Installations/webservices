/**
 * Texts of the mails about a Montagetermin — pure, no sending (see
 * sendBookingMails.ts). One for the customer, one for each Montageteam and
 * one for the office. Every value is escaped in the HTML part.
 */
import { fillLine, formatText } from "../builder/textFormat";
import { COLOR_FIELDS } from "../companies/look";
import { escapeHtml, MailContent } from "../helper/api/email/invitationMail";
import type { OwnText } from "../helper/api/email/mailLayout";
import type { MailLook } from "../helper/api/email/mailLook";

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

const LOGO =
  "https://synergy-webservices-assets.b-cdn.net/frontend/landingPage/icons/Flyer%20Synergie%20B2C%20v1.svg";
const BRAND = "#0cc0df";
const BRAND_END = "#0891b2";
const e = (value: unknown) => escapeHtml(String(value ?? ""));

/** "2026-12-07" → "Mo., 07.12.2026" */
export function formatMailDay(key: string): string {
  const date = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return key;
  return date.toLocaleDateString("de-AT", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

const range = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) =>
  startDate === endDate
    ? formatMailDay(startDate)
    : `${formatMailDay(startDate)} – ${formatMailDay(endDate)}`;

const dayCount = (view: BookingView) =>
  `${view.workingDays.length} Arbeitstag${view.workingDays.length === 1 ? "" : "e"}`;
const until = (view: BookingView) => formatMailDay(view.reservedUntil ?? "");
const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/* ------------------------------------------------------------- customer -- */

function customerWords(view: BookingView): {
  subject: string;
  eyebrow: string;
  intro: string;
} {
  const days = range(view);
  switch (view.kind) {
    case "rescheduled":
      return {
        subject: `Ihr Montagetermin wurde geändert – ${days}`,
        eyebrow: "Montagetermin geändert",
        intro:
          "Ihr Montagetermin wurde verschoben. Hier sind der neue Termin und alle Details.",
      };
    case "cancelled":
      return {
        subject: `Ihr Montagetermin wurde abgesagt – ${days}`,
        eyebrow: "Montagetermin abgesagt",
        intro: `${view.isReservation ? "Der reservierte Montagetermin" : "Der Montagetermin"} an diesen Tagen findet nicht statt. Haben Sie Fragen dazu oder möchten Sie einen neuen Termin, antworten Sie einfach auf diese E-Mail.`,
      };
    case "reserved":
      return {
        subject: `Ihr Montagetermin ist reserviert bis ${until(view)}`,
        eyebrow: `Reserviert bis ${until(view)}`,
        intro: `Wir halten diese Tage bis einschließlich ${until(view)} für Sie frei. Fix wird der Termin mit Ihrem Auftrag. Danach können die Tage wieder vergeben werden.`,
      };
    case "reminder":
      return {
        subject: `Ihr reservierter Montagetermin: noch bis ${until(view)}`,
        eyebrow: `Reserviert bis ${until(view)}`,
        intro: `Ihr Montagetermin ist noch bis einschließlich ${until(view)} für Sie reserviert. Möchten Sie ihn behalten, geben Sie uns bitte bis dahin den Auftrag.`,
      };
    case "expired":
      return {
        subject: `Ihr reservierter Montagetermin ist abgelaufen – ${days}`,
        eyebrow: "Reservierung abgelaufen",
        intro:
          "Die Reservierung für diese Tage ist abgelaufen, sie können wieder vergeben werden. Möchten Sie weiterhin eine Montage, finden wir gern einen neuen Termin für Sie.",
      };
    default:
      return {
        subject: `Ihr Montagetermin ist bestätigt – ${days}`,
        eyebrow: "Montagetermin bestätigt",
        intro:
          "Vielen Dank! Ihr Montagetermin ist fix eingeplant. Hier finden Sie alle Details auf einen Blick.",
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
  view: BookingView,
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

const isOver = (view: BookingView) =>
  view.kind === "cancelled" || view.kind === "expired";

export function customerMail(
  view: BookingView,
  own?: OwnText | null
): MailContent {
  const { eyebrow, ...standard } = customerWords(view);
  const { subject, text, html }: Words = own
    ? ownWords(own, view, {})
    : {
        subject: standard.subject,
        text: `Guten Tag,\n\n${standard.intro}`,
        html: paragraph(standard.intro),
      };
  const open = view.uncovered.length
    ? `Für ${view.uncovered.join(", ")} planen wir das passende Team noch ein, wir melden uns bei Ihnen.`
    : "";
  const url = `${view.site}/dashboard/submits/${view.submitId}/montagekalender`;
  const hint =
    "Der Termin ist ein Richtwert. Abweichungen, z. B. durch das Wetter, sind möglich, wir informieren Sie rechtzeitig.";
  const subtitle = [
    dayCount(view),
    view.kWp ? `${view.kWp.toLocaleString("de-AT")} kWp` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const body = [
    html,
    view.previous ? section("Bisher", oldDays(view.previous)) : "",
    !isOver(view) && view.address
      ? section("Montageort", addressBlock(view.address))
      : "",
    section("Arbeitstage", daysList(view.workingDays)),
    isOver(view)
      ? ""
      : section(
          "Wer macht was",
          `${teamTable(view.teams, null)}${open ? notice(open) : ""}`
        ),
    isOver(view) ? "" : button(view, url, "Zum Montagetermin"),
    isOver(view) ? "" : small(hint),
  ].join("");
  return {
    subject,
    text: textOf([
      text,
      facts([
        ["Termin", `${range(view)} (${dayCount(view)})`],
        ["Bisher", view.previous ? range(view.previous) : ""],
        ["Montageort", isOver(view) ? "" : view.address],
        [
          "Team",
          isOver(view) ? "" : view.teams.map((team) => team.name).join(", "),
        ],
      ]),
      isOver(view) ? "" : open,
      isOver(view) ? "" : `Zum Montagetermin: ${url}`,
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

function teamWords(view: BookingView): { subject: string; eyebrow: string } {
  const rest = `${view.customerName ? `${view.customerName}, ` : ""}${range(view)}`;
  const eyebrow = {
    booked: "Neuer Montageauftrag",
    rescheduled: "Montageauftrag verschoben",
    cancelled: view.isReservation
      ? "Reservierung aufgehoben"
      : "Montageauftrag abgesagt",
    reserved: `Reserviert bis ${until(view)}`,
    reminder: `Reservierung endet am ${until(view)}`,
    expired: "Reservierung abgelaufen",
    declined: `${view.declined?.team ?? "Montageteam"} hat abgelehnt`,
  }[view.kind];
  return { eyebrow, subject: `${eyebrow}: ${rest}` };
}

function teamIntro(view: BookingView, isOffice: boolean): string {
  switch (view.kind) {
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
export function teamMail(
  view: BookingView,
  ownTeamId: string | null,
  ownText?: OwnText | null
): MailContent {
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
    .join(" ");
  const { subject, text, html }: Words = ownText
    ? ownWords(ownText, view, { "termin.art": eyebrow, "termin.satz": intro })
    : { subject: standard, text: intro, html: intro ? paragraph(intro) : "" };
  const url = `${view.site}/dashboard/montagekalender`;
  const urlLabel = asks ? "Termin bestätigen" : "Zum Montagekalender";
  const equipment = (view.equipment ?? []).join(", ");
  const power = view.kWp
    ? `${view.kWp.toLocaleString("de-AT")} kWp`
    : "fehlt noch";
  const notes = isOffice ? (view.notes ?? []) : [];
  const open = view.uncovered.length
    ? `Kein Team für: ${view.uncovered.join(", ")}`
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
      ${row("Kunde", e(view.customerName || "–"))}
      ${view.phone ? row("Telefon", link(`tel:${view.phone.replace(/\s/g, "")}`, view.phone)) : ""}
      ${view.email ? row("E-Mail", link(`mailto:${view.email}`, view.email)) : ""}
      ${row("Adresse", view.address ? link(mapsUrl(view.address), view.address) : "–")}
      ${row("Leistung", e(power))}
      ${equipment ? row("Geräte", e(equipment)) : ""}
    </table>`;

  const body = [
    html,
    view.declined?.reason
      ? section("Grund", `<p style="${TEXT}">${e(view.declined.reason)}</p>`)
      : "",
    ...notes.map((note) => section("Bitte ansehen", notice(note))),
    view.previous ? section("Bisher", oldDays(view.previous)) : "",
    own && !isOver(view)
      ? section(
          "Ihre Aufgaben",
          `<div style="padding:14px 16px;border-radius:12px;background:#ecfeff;border:1px solid #a5f3fc;">${chips(own.labels, true)}</div>`
        )
      : "",
    section("Arbeitstage", daysList(view.workingDays)),
    section("Auftrag", details),
    others.length && !isOver(view)
      ? section(
          own ? "Weitere Teams vor Ort" : "Teams & Aufgaben",
          teamTable(others, ownTeamId)
        )
      : "",
    open && !isOver(view) ? section("Noch offen", notice(open)) : "",
    button(view, url, urlLabel),
  ].join("");

  return {
    subject: isOffice ? `[Montagekalender] ${subject}` : subject,
    text: textOf([
      `${eyebrow}: ${range(view)} (${dayCount(view)})`,
      text,
      ...notes,
      facts([
        ["Grund", view.declined?.reason ?? ""],
        ["Bisher", view.previous ? range(view.previous) : ""],
        ["Arbeitstage", view.workingDays.map(formatMailDay).join(", ")],
        ["Kunde", view.customerName],
        ["Telefon", view.phone],
        ["E-Mail", view.email],
        ["Adresse", view.address],
        ["Leistung", power],
        ["Geräte", equipment],
        ["Ihre Aufgaben", own?.labels.join(", ") ?? ""],
        [
          own ? "Weitere Teams" : "Teams",
          others
            .map(({ name, labels }) =>
              labels.length ? `${name} (${labels.join(", ")})` : name
            )
            .join("; "),
        ],
        ["Noch offen", isOver(view) ? "" : open],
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
          : `${view.teams.length} Team${view.teams.length === 1 ? "" : "s"}`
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

const oldDays = (previous: { startDate: string; endDate: string }) =>
  `<p style="${TEXT}text-decoration:line-through;">${e(range(previous))}</p>`;

const daysList = (days: string[]) =>
  `<p style="margin:0;font-size:14px;line-height:22px;color:#334155;">${days
    .map((day) => e(formatMailDay(day)))
    .join(" · ")}</p>`;

const addressBlock = (address: string) =>
  `<p style="margin:0;font-size:15px;line-height:22px;"><a href="${e(mapsUrl(address))}" style="color:#0e7490;text-decoration:underline;">${e(address)}</a></p>`;

function chips(labels: string[], highlight = false): string {
  if (!labels.length) {
    return `<span style="color:#64748b;font-size:13px;">Unterstützung vor Ort</span>`;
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

const teamTable = (teams: MailTeam[], ownTeamId: string | null) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${teams
    .map(
      (team) => `
      <tr>
        <td style="padding:12px 0;border-top:1px solid #eef2f6;vertical-align:top;width:40%;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:${/^#[0-9a-f]{6}$/i.test(team.color) ? team.color : BRAND};margin-right:8px;"></span>
          <strong style="font-size:15px;color:#0f172a;">${e(team.name)}</strong>
        </td>
        <td style="padding:12px 0;border-top:1px solid #eef2f6;vertical-align:top;">${chips(team.labels, team.id === ownTeamId)}</td>
      </tr>`
    )
    .join("")}</table>`;

/** Colour of the head and the button. White text stands on it. */
const brandOf = ({ look, isOperator }: BookingView): string =>
  look?.color || (isOperator ? BRAND : COLOR_FIELDS.color.standard);

const button = (view: BookingView, href: string, label: string) => `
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
const logoOf = ({ look, isOperator, company }: BookingView): string =>
  look?.logoUrl
    ? `<img src="${e(look.logoUrl)}" alt="${e(company)}" height="56" style="display:block;height:56px;width:auto;max-width:260px;border:0;" />`
    : isOperator
      ? `<img src="${LOGO}" alt="Synergiemontagen" width="140" style="display:block;max-width:140px;height:auto;border:0;" />`
      : `<p style="margin:0;font-size:20px;line-height:28px;font-weight:bold;color:#0f172a;">${e(company)}</p>`;

function layout(
  view: BookingView,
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
  return `<!doctype html>
<html lang="de">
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
              © ${new Date().getFullYear()} ${view.isOperator ? "Synergie.cc" : e(view.company)} – Alle Rechte vorbehalten.<br />
              Fragen? Antworten Sie einfach auf diese E-Mail${
                view.office
                  ? ` oder schreiben Sie an
              <a href="mailto:${e(view.office)}" style="color:#0e7490;">${e(view.office)}</a>`
                  : ""
              }.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
