/**
 * The two e-mails after an Anfrage from the PV-Konfigurator: a confirmation
 * for the visitor and the details for the office. Pure text building; sending
 * is up to the route.
 */
import { inNameOf, type MailBrand } from "../helper/api/email/mailBrand";
import { OPERATOR_ORIGIN } from "../platform/tenant";
import type { PvContact } from "./contact";
import { customerTypeOf, type PvPlan } from "./plan";
import type { PvExactPrice, PvGuidePrices } from "./prices";
import {
  planRows,
  type PvFormats,
  pvFormats,
  type SummaryRow,
  type Translate,
} from "./summary";

export interface Mail {
  subject: string;
  html: string;
  text: string;
}

export interface PvMailInput {
  plan: PvPlan;
  contact: PvContact;
  /** What the website showed. */
  guide: PvGuidePrices;
  /** The exact prices for the office; null if the list has none. */
  exact: PvExactPrice[] | null;
  submitId: string;
  /** Where the dashboard is; without: the website of SYNERGIE. */
  site?: string;
  /** Another company than the operator. */
  brand?: MailBrand | null;
}

type Row = Pick<SummaryRow, "label" | "value">;

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (sign) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        sign
      ] as string
  );

const htmlLines = (text: string): string =>
  escapeHtml(text).replace(/\r?\n/g, "<br>");

export const submitLink = (submitId: string, site = OPERATOR_ORIGIN): string =>
  `${site}/dashboard/submits/${encodeURIComponent(submitId)}/steps`;

export interface Section {
  title?: string;
  paragraphs?: string[];
  rows?: Row[];
  note?: string;
}

/** Tables and inline styles, because mail programs know little else. */
export function layout(
  lang: string,
  heading: string,
  sections: Section[],
  button: { label: string; href: string },
  closing: string[],
  brand?: MailBrand | null
): string {
  const color = brand?.color || "#23b9d6";
  const logo = !brand
    ? `<img src="${OPERATOR_ORIGIN}/brand/synergie-logo-farbe.png" width="200" height="30" alt="SYNERGIE" style="display:block;border:0">`
    : brand.logoUrl
      ? `<img src="${escapeHtml(brand.logoUrl)}" height="48" alt="${escapeHtml(brand.name)}" style="display:block;border:0;height:48px;width:auto">`
      : `<strong style="font-size:20px">${escapeHtml(brand.name)}</strong>`;
  const imprint = brand
    ? escapeHtml(brand.name)
    : "Synergie Montagen Riegler GmbH, Anton Krenn Straße 23/2, 2540 Großau<br>+43 664 244 87 42, office@synergie.cc";
  const font =
    "font-family:'Avenir Next',Avenir,Arial,sans-serif;color:#3c3c3b";
  const paragraph = (text: string, style = "") =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:24px;${style}">${htmlLines(text)}</p>`;
  const section = ({ title, paragraphs, rows, note }: Section) =>
    [
      title
        ? `<h2 style="margin:24px 0 8px;font-size:18px;line-height:24px">${escapeHtml(title)}</h2>`
        : "",
      ...(paragraphs ?? []).map((text) => paragraph(text)),
      rows?.length
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse">${rows
            .map(
              ({ label, value }) =>
                `<tr><td valign="top" style="width:38%;padding:8px 12px 8px 0;border-bottom:1px solid #e3e3e3;font-size:14px;line-height:20px;color:#626261">${escapeHtml(label)}</td><td valign="top" style="padding:8px 0;border-bottom:1px solid #e3e3e3;font-size:14px;line-height:20px;font-weight:bold">${htmlLines(value)}</td></tr>`
            )
            .join("")}</table>`
        : "",
      note
        ? paragraph(note, "font-size:13px;line-height:18px;color:#626261")
        : "",
    ].join("");

  return `<!doctype html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#f8f9fb;${font}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fb"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;${font}">
<tr><td style="padding:28px 28px 20px;border-bottom:4px solid ${color}">${logo}</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:32px">${escapeHtml(heading)}</h1>
${sections.map(section).join("\n")}
<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:${color};color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></p>
${closing.length ? paragraph(closing.join("\n"), "margin:0") : ""}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#626261">${imprint}</p>
</td></tr></table>
</body>
</html>`;
}

export function plainText(
  sections: Section[],
  button: { label: string; href: string },
  closing: string[]
): string {
  return [
    ...sections.map(({ title, paragraphs, rows, note }) =>
      [
        title,
        ...(paragraphs ?? []),
        rows?.map(({ label, value }) => `${label}: ${value}`).join("\n"),
        note,
      ]
        .filter(Boolean)
        .join("\n\n")
    ),
    `${button.label}: ${button.href}`,
    closing.join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const range = (
  price: { from: number; to: number },
  t: Translate,
  f: PvFormats
): string =>
  t("price.range", { from: f.euro(price.from), to: f.euro(price.to) });

/**
 * Confirmation for the visitor. Anybody can type any address into the form,
 * so nothing typed freely is repeated here: no message, no address, no name.
 */
export function visitorMail(
  { plan, guide, submitId, site, brand }: PvMailInput,
  t: Translate,
  locale: string
): Mail {
  const f = pvFormats(locale);
  const rows: Row[] = planRows(plan, t, f);
  let note: string | undefined;
  if (guide.status === "ok") {
    const chosen =
      guide.prices.find(({ system }) => system === plan.system) ??
      guide.prices[0];
    const vat = t(
      guide.customerType === "private" ? "price.withVat" : "price.withoutVat"
    );
    rows.push({
      label: t("mail.price"),
      value: `${range(chosen, t, f)} (${chosen.system}, ${vat})`,
    });
    note = t("price.note");
  }
  const sections: Section[] = [
    { paragraphs: [t("mail.greetingPlain"), t("mail.thanks")] },
    { title: t("summary.title"), rows, note },
    { paragraphs: [t("mail.photos"), t("mail.account")] },
  ];
  const button = {
    label: t("mail.accountLink"),
    href: submitLink(submitId, site),
  };
  const closing = [t("mail.regards"), brand?.name ?? t("mail.team")];
  const subject = inNameOf(brand, t("mail.subject"));
  return {
    subject,
    html: layout(
      locale.startsWith("en") ? "en" : "de",
      subject,
      sections,
      button,
      closing,
      brand
    ),
    text: plainText(sections, button, closing),
  };
}

/** The title of the Anfrage in the dashboard: "PV-Anlage 9,3 kWp …". */
export function submitTitle(plan: PvPlan, t: Translate): string {
  const system = planRows(plan, t, pvFormats("at-AT")).find(
    ({ key }) => key === "system"
  );
  return system ? `PV-Anlage ${system.value}` : "PV-Anlage";
}

/** Everything for the office, always in German: pass the German texts. */
export function officeMail(
  { plan, contact, guide, exact, submitId, site, brand }: PvMailInput,
  t: Translate
): Mail {
  const f = pvFormats("at-AT");
  const company = customerTypeOf(plan) === "company";
  const heading = submitTitle(plan, t);
  const prices: Section[] =
    guide.status === "ok"
      ? [
          {
            title: "Preise",
            rows: guide.prices.map((price) => {
              const list = exact?.find(({ system }) => system === price.system);
              return {
                label:
                  price.system === plan.system
                    ? `${price.system} (gewählt)`
                    : price.system,
                value: [
                  `Website: ${range(price, t, f)} ${company ? "netto" : "inkl. USt"}`,
                  list &&
                    `Preisliste: ${f.euro(list.net)} netto${company ? "" : `, ${f.euro(list.total)} inkl. USt`}`,
                ]
                  .filter(Boolean)
                  .join("\n"),
              };
            }),
            note: `Preisstand ${guide.stand.split("-").reverse().join(".")}. Auf der Website steht nur der gerundete Richtwert.`,
          },
        ]
      : [
          {
            title: "Preise",
            paragraphs: [
              "Auf der Website wurde kein Richtwert angezeigt, sondern ein persönliches Angebot versprochen.",
            ],
          },
        ];
  const sections: Section[] = [
    {
      rows: [
        { label: "Name", value: contact.name },
        { label: "E-Mail", value: contact.email },
        { label: "Telefon", value: contact.phone },
        { label: "Adresse", value: contact.address },
        { label: "Anfrage als", value: company ? "Firma" : "Privatperson" },
        { label: "Nachricht", value: contact.message },
        {
          label: "Erwartete Förderung",
          value: plan.subsidyEur > 0 ? f.euro(plan.subsidyEur) : "",
        },
      ].filter(({ value }) => value),
    },
    { title: "Planung", rows: planRows(plan, t, f) },
    ...prices,
  ];
  const button = {
    label: "Anfrage im Dashboard öffnen",
    href: submitLink(submitId, site),
  };
  return {
    subject: `Neue PV-Anfrage: ${contact.name}`,
    html: layout("de", heading, sections, button, [], brand),
    text: plainText(sections, button, []),
  };
}
