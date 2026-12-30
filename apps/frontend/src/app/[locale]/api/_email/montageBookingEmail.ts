import { Resend } from "resend";
import { isValidObjectId } from "mongoose";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { extractRequirements } from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";

/**
 * Montagetermin notifications. Sent (via Resend, like the funnel confirmation
 * in api/contact/submitFunnel) whenever a booking is created or moved:
 *  - customer + every member of the Submit  → "Ihr Montagetermin"
 *  - every member / contact of each assigned Montageteam → "Montageauftrag"
 *  - office                                  → overview with all teams
 * Every recipient gets an individual e-mail (no addresses leak between them).
 * Never throws: a failed e-mail must not fail the booking.
 */

const FROM = "office@synergie.cc";
const OFFICE = "office@synergie.cc";
const SITE = "https://synergie.cc";
const LOGO =
  "https://synergy-webservices-assets.b-cdn.net/frontend/landingPage/icons/Flyer%20Synergie%20B2C%20v1.svg";
const BRAND = "#0cc0df";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type BookingEmailKind = "booked" | "rescheduled";

interface TeamInfo {
  id: string;
  name: string;
  color: string;
  labels: string[];
}

export interface BookingView {
  kind: BookingEmailKind;
  submitId: string;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  kWp: number;
  startDate: string;
  endDate: string;
  workingDays: string[];
  teams: TeamInfo[];
  uncovered: string[];
}

export async function sendMontageBookingEmails(
  bookingId: string,
  kind: BookingEmailKind,
  options: { hideAddressFromCustomer?: boolean } = {}
): Promise<void> {
  try {
    if (!(await isFeatureOn("bookingMails"))) return;
    if (!process.env.RESEND_API_KEY) {
      console.warn("Montage e-mails skipped: RESEND_API_KEY missing");
      return;
    }
    const prepared = await prepare(bookingId, kind);
    if (!prepared) return;
    const { view, customerRecipients, teamRecipients } = prepared;

    const emails: {
      from: string;
      to: string[];
      subject: string;
      html: string;
    }[] = [];
    for (const to of Array.from(customerRecipients)) {
      emails.push({
        from: FROM,
        to: [to],
        subject: customerSubject(view),
        html: customerEmail(
          options.hideAddressFromCustomer ? { ...view, address: "" } : view
        ),
      });
    }
    for (const [teamId, addresses] of Array.from(teamRecipients.entries())) {
      for (const to of Array.from(addresses)) {
        emails.push({
          from: FROM,
          to: [to],
          subject: teamSubject(view),
          html: teamEmail(view, teamId),
        });
      }
    }
    emails.push({
      from: FROM,
      to: [OFFICE],
      subject: `[Montagekalender] ${teamSubject(view)}`,
      html: teamEmail(view, null),
    });

    const resend = new Resend(process.env.RESEND_API_KEY);
    // Resend accepts up to 100 e-mails per batch call.
    for (let i = 0; i < emails.length; i += 100) {
      const { error } = await resend.batch.send(emails.slice(i, i + 100));
      if (error) console.error("Montage e-mails failed", error);
    }
  } catch (error) {
    console.error("Montage e-mails failed", error);
  }
}

/* ---------------------------------------------------------------- data -- */

const normalize = (value: unknown): string | null => {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return EMAIL_RE.test(email) ? email : null;
};

async function prepare(bookingId: string, kind: BookingEmailKind) {
  if (!isValidObjectId(bookingId)) return null;
  const booking = await Booking.findById(bookingId).lean<any>();
  if (!booking) return null;

  const teamIds: string[] = (booking.teamIds ?? []).map(String);
  const [submit, teams, teamUsers, applications] = await Promise.all([
    Submit.findById(booking.inquiryId)
      .select({ emailAddress: 1, members: 1, data: 1 })
      .lean<any>(),
    Team.find({ _id: { $in: teamIds } })
      .select({ name: 1, color: 1 })
      .lean<any[]>(),
    User.find({ montageTeamId: { $in: teamIds } })
      .select({ emailAddress: 1, montageTeamId: 1 })
      .lean<any[]>(),
    MontageTeamApplication.find({
      teamId: { $in: teamIds },
      status: "approved",
    })
      .select({ email: 1, teamId: 1 })
      .lean<any[]>(),
  ]);

  // Customer + Submit members.
  const memberIds = (submit?.members ?? [])
    .map((m: any) => m?.userUid)
    .filter((id: unknown) => id && isValidObjectId(String(id)));
  const members = memberIds.length
    ? await User.find({ _id: { $in: memberIds } })
        .select({ emailAddress: 1 })
        .lean<any[]>()
    : [];
  const customerRecipients = new Set<string>();
  for (const value of [
    booking.email,
    submit?.emailAddress,
    ...members.map((u) => u.emailAddress),
  ]) {
    const email = normalize(value);
    if (email && email !== OFFICE) customerRecipients.add(email);
  }

  // Team members + the contact address of the team's application.
  const teamRecipients = new Map<string, Set<string>>(
    teamIds.map((id) => [id, new Set<string>()])
  );
  for (const u of teamUsers) {
    const email = normalize(u.emailAddress);
    if (email && email !== OFFICE) {
      teamRecipients.get(String(u.montageTeamId))?.add(email);
    }
  }
  for (const a of applications) {
    const email = normalize(a.email);
    if (email && email !== OFFICE) {
      teamRecipients.get(String(a.teamId))?.add(email);
    }
  }

  const teamById = new Map(teams.map((t) => [String(t._id), t]));
  const assignmentByTeam = new Map<string, string[]>(
    (booking.assignments ?? []).map((a: any) => [
      String(a.teamId),
      (a.labels?.length ? a.labels : a.capabilities) ?? [],
    ])
  );
  // The booking keeps keys ("komponenten:paneele"); people read the names.
  const { labels } = extractRequirements(submit?.data);
  const view: BookingView = {
    kind,
    submitId: String(booking.inquiryId),
    customerName: booking.customerName ?? "",
    phone: booking.phone ?? "",
    email: booking.email ?? "",
    address: booking.address ?? "",
    kWp: Number(booking.kWp) || 0,
    startDate: booking.startDate,
    endDate: booking.endDate,
    workingDays: booking.workingDays ?? [],
    teams: teamIds.map((id) => ({
      id,
      name: teamById.get(id)?.name ?? "Montageteam",
      color: /^#[0-9a-fA-F]{6}$/.test(teamById.get(id)?.color ?? "")
        ? teamById.get(id).color
        : BRAND,
      labels: assignmentByTeam.get(id) ?? [],
    })),
    uncovered: (booking.uncovered ?? []).map(
      (key: string) => labels[key] ?? key
    ),
  };

  return { view, customerRecipients, teamRecipients };
}

/* ----------------------------------------------------------- templates -- */

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "2026-12-07" → "Mo., 07.12.2026" */
function formatDay(key: string): string {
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

const range = (v: BookingView) =>
  v.startDate === v.endDate
    ? formatDay(v.startDate)
    : `${formatDay(v.startDate)} – ${formatDay(v.endDate)}`;

const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

function customerSubject(v: BookingView): string {
  return v.kind === "rescheduled"
    ? `Ihr Montagetermin wurde geändert – ${range(v)}`
    : `Ihr Montagetermin ist bestätigt – ${range(v)}`;
}

function teamSubject(v: BookingView): string {
  const who = v.customerName ? `${v.customerName}, ` : "";
  return v.kind === "rescheduled"
    ? `Montageauftrag verschoben: ${who}${range(v)}`
    : `Neuer Montageauftrag: ${who}${range(v)}`;
}

function chips(labels: string[], highlight = false): string {
  if (labels.length === 0) {
    return `<span style="color:#64748b;font-size:13px;">Unterstützung vor Ort</span>`;
  }
  return labels
    .map(
      (l) =>
        `<span style="display:inline-block;margin:2px 4px 2px 0;padding:4px 10px;border-radius:999px;font-size:13px;line-height:18px;${
          highlight
            ? `background:${BRAND};color:#ffffff;`
            : "background:#e0f7fb;color:#0e7490;"
        }">${escapeHtml(l)}</span>`
    )
    .join("");
}

function teamRows(teams: TeamInfo[], ownTeamId: string | null): string {
  return teams
    .map((t) => {
      const own = t.id === ownTeamId;
      return `
      <tr>
        <td style="padding:12px 0;border-top:1px solid #eef2f6;vertical-align:top;width:40%;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:${t.color};margin-right:8px;"></span>
          <strong style="font-size:15px;color:#0f172a;">${escapeHtml(t.name)}</strong>${
            own
              ? `<br /><span style="font-size:12px;color:${BRAND};font-weight:bold;">Ihr Team</span>`
              : ""
          }
        </td>
        <td style="padding:12px 0;border-top:1px solid #eef2f6;vertical-align:top;">${chips(t.labels, own)}</td>
      </tr>`;
    })
    .join("");
}

function button(href: string, label: string): string {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:28px auto 8px;">
    <tr>
      <td style="border-radius:10px;background:${BRAND};">
        <a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>`;
}

function section(title: string, body: string): string {
  return `
  <tr>
    <td style="padding:0 32px 24px;">
      <p style="margin:0 0 8px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#64748b;font-weight:bold;">${escapeHtml(title)}</p>
      ${body}
    </td>
  </tr>`;
}

function layout({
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
}): string {
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.08);">
          <tr>
            <td align="center" style="padding:24px 32px;background:#ffffff;border-bottom:1px solid #eef2f6;">
              <img src="${LOGO}" alt="Synergiemontagen" width="140" style="display:block;max-width:140px;height:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:32px;background:${BRAND};background-image:linear-gradient(135deg,${BRAND} 0%,#0891b2 100%);color:#ffffff;">
              <p style="margin:0 0 8px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;font-weight:bold;opacity:0.9;">${escapeHtml(eyebrow)}</p>
              <h1 style="margin:0;font-size:26px;line-height:32px;font-weight:bold;color:#ffffff;">${escapeHtml(title)}</h1>
              <p style="margin:10px 0 0;font-size:15px;line-height:22px;color:#ecfeff;">${escapeHtml(subtitle)}</p>
            </td>
          </tr>
          <tr><td style="height:24px;line-height:24px;">&nbsp;</td></tr>
          ${body}
          <tr>
            <td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #eef2f6;text-align:center;font-size:12px;line-height:18px;color:#64748b;">
              © ${new Date().getFullYear()} Synergie.cc – Alle Rechte vorbehalten.<br />
              Fragen? Antworten Sie einfach auf diese E-Mail oder schreiben Sie an
              <a href="mailto:${OFFICE}" style="color:#0e7490;">${OFFICE}</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function addressBlock(address: string): string {
  if (!address)
    return `<p style="margin:0;font-size:15px;color:#64748b;">–</p>`;
  return `<p style="margin:0;font-size:15px;line-height:22px;">
    <a href="${escapeHtml(mapsUrl(address))}" style="color:#0e7490;text-decoration:underline;">${escapeHtml(address)}</a>
  </p>`;
}

function daysList(days: string[]): string {
  return `<p style="margin:0;font-size:14px;line-height:22px;color:#334155;">${days
    .map((d) => escapeHtml(formatDay(d)))
    .join(" · ")}</p>`;
}

export function customerEmail(v: BookingView): string {
  const days = v.workingDays.length;
  const intro =
    v.kind === "rescheduled"
      ? "Ihr Montagetermin wurde auf einen neuen Zeitraum verschoben. Hier sind die aktualisierten Details."
      : "Vielen Dank! Ihr Montagetermin ist fix eingeplant. Hier finden Sie alle Details auf einen Blick.";
  const uncovered = v.uncovered.length
    ? `<p style="margin:12px 0 0;padding:12px 14px;border-radius:10px;background:#fff7ed;color:#9a3412;font-size:14px;line-height:20px;">
         Für <strong>${escapeHtml(v.uncovered.join(", "))}</strong> planen wir das passende Team noch ein – wir melden uns bei Ihnen.
       </p>`
    : "";
  const body = `
    <tr><td style="padding:0 32px 24px;font-size:15px;line-height:23px;color:#334155;">${escapeHtml(intro)}</td></tr>
    ${v.address ? section("Montageort", addressBlock(v.address)) : ""}
    ${section("Arbeitstage", daysList(v.workingDays))}
    ${section(
      "Wer macht was",
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${teamRows(
        v.teams,
        null
      )}</table>${uncovered}`
    )}
    <tr>
      <td style="padding:0 32px;">
        ${button(`${SITE}/dashboard/submits/${v.submitId}/montagekalender`, "Zum Montagetermin")}
        <p style="margin:16px 0 28px;font-size:12px;line-height:18px;color:#64748b;text-align:center;">
          Der Termin ist ein Richtwert und richtet sich nach den verfügbaren Montageteams und dem
          Regelwerk (Dauer nach Anlagengröße, Vorlaufzeit nach Materialumfang). Abweichungen,
          z.&nbsp;B. durch das Wetter, sind möglich – wir informieren Sie rechtzeitig.
        </p>
      </td>
    </tr>`;
  return layout({
    preheader: `${range(v)} · ${days} Arbeitstag${days === 1 ? "" : "e"}`,
    eyebrow:
      v.kind === "rescheduled"
        ? "Montagetermin geändert"
        : "Montagetermin bestätigt",
    title: range(v),
    subtitle: `${days} Arbeitstag${days === 1 ? "" : "e"}${
      v.kWp ? ` · ${v.kWp.toLocaleString("de-AT")} kWp` : ""
    }`,
    body,
  });
}

/** Team version; `ownTeamId = null` renders the office overview. */
export function teamEmail(v: BookingView, ownTeamId: string | null): string {
  const own = v.teams.find((t) => t.id === ownTeamId);
  const others = v.teams.filter((t) => t.id !== ownTeamId);
  const days = v.workingDays.length;
  const detailRow = (label: string, value: string) => `
    <tr>
      <td style="padding:8px 0;border-top:1px solid #eef2f6;font-size:14px;color:#64748b;width:35%;vertical-align:top;">${escapeHtml(label)}</td>
      <td style="padding:8px 0;border-top:1px solid #eef2f6;font-size:14px;color:#0f172a;vertical-align:top;">${value}</td>
    </tr>`;
  const details = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      ${detailRow("Kunde", escapeHtml(v.customerName || "–"))}
      ${v.phone ? detailRow("Telefon", `<a href="tel:${escapeHtml(v.phone.replace(/\s/g, ""))}" style="color:#0e7490;">${escapeHtml(v.phone)}</a>`) : ""}
      ${v.email ? detailRow("E-Mail", `<a href="mailto:${escapeHtml(v.email)}" style="color:#0e7490;">${escapeHtml(v.email)}</a>`) : ""}
      ${detailRow("Adresse", v.address ? `<a href="${escapeHtml(mapsUrl(v.address))}" style="color:#0e7490;">${escapeHtml(v.address)}</a>` : "–")}
      ${v.kWp ? detailRow("Leistung", `${escapeHtml(v.kWp.toLocaleString("de-AT"))} kWp`) : ""}
    </table>`;

  const body = `
    ${
      own
        ? section(
            "Ihre Aufgaben",
            `<div style="padding:14px 16px;border-radius:12px;background:#ecfeff;border:1px solid #a5f3fc;">${chips(
              own.labels,
              true
            )}</div>`
          )
        : ""
    }
    ${section("Arbeitstage", daysList(v.workingDays))}
    ${section("Auftrag", details)}
    ${
      (own ? others : v.teams).length > 0
        ? section(
            own ? "Weitere Teams vor Ort" : "Teams & Aufgaben",
            `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${teamRows(
              own ? others : v.teams,
              ownTeamId
            )}</table>`
          )
        : ""
    }
    ${
      v.uncovered.length
        ? section(
            "Noch offen",
            `<p style="margin:0;padding:12px 14px;border-radius:10px;background:#fff7ed;color:#9a3412;font-size:14px;">Kein Team für: <strong>${escapeHtml(
              v.uncovered.join(", ")
            )}</strong></p>`
          )
        : ""
    }
    <tr>
      <td style="padding:0 32px 28px;">
        ${button(`${SITE}/dashboard/montagekalender`, "Zum Montagekalender")}
      </td>
    </tr>`;

  return layout({
    preheader: `${v.customerName ? `${v.customerName} · ` : ""}${range(v)}`,
    eyebrow:
      v.kind === "rescheduled"
        ? "Montageauftrag verschoben"
        : "Neuer Montageauftrag",
    title: range(v),
    subtitle: `${days} Arbeitstag${days === 1 ? "" : "e"}${
      own
        ? ` · ${own.name}`
        : ` · ${v.teams.length} Team${v.teams.length === 1 ? "" : "s"}`
    }`,
    body,
  });
}
