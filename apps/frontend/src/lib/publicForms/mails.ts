import {
  answerFilePath,
  isContactFormPath,
  uploadedFileName,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import {
  inNameOf,
  type MailBrand,
} from "@com.synergy/frontend-backend-dashboard/mail/mailBrand";
import type {
  ContactForm,
  ContactFunnel,
  FunnelForm,
  UploadedFile,
} from "./schemas";

export interface Mail {
  subject: string;
  html: string;
}

const DASHBOARD = "https://synergiemontagen.eco/dashboard";

/** Every value from a request goes through here before it gets into HTML. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const withLineBreaks = (value: string) =>
  escapeHtml(value).replace(/\r?\n/g, "<br>");

const LOGO =
  '<img src="https://synergy-webservices-assets.b-cdn.net/frontend/landingPage/icons/Flyer%20Synergie%20B2C%20v1.svg" alt="Synergiemontagen Logo" style="max-width: 200px;" />';

const logoOf = ({ name, logoUrl }: MailBrand): string =>
  logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(name)}" height="48" style="height: 48px; width: auto; max-width: 240px;" />`
    : `<strong style="font-size: 1.2em;">${escapeHtml(name)}</strong>`;

/**
 * `title` and `content` are HTML: escape values before passing them in.
 * `brand`: another company than the operator.
 */
function layout(
  title: string,
  content: string,
  brand: MailBrand | null
): string {
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto;">
      <div style="text-align: center; margin-bottom: 20px;">
        ${brand ? logoOf(brand) : LOGO}
      </div>
      <h2 style="color: #0CC0DF;">${title}</h2>
      ${content}
      <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;" />
      <p style="font-size: 0.8em; color: #888; text-align: center;">${brand ? escapeHtml(brand.name) : `© ${new Date().getFullYear()} Synergie.cc - Alle Rechte vorbehalten.`}</p>
    </div>`;
  return brand?.color
    ? html.replace(/style="[^"]*"/g, (style) =>
        style.replace(/#0cc0df/gi, brand.color)
      )
    : html;
}

const button = (href: string, text: string) => `
      <p style="margin: 20px 0; text-align: center;">
        <a href="${href}" style="display: inline-block; padding: 10px 20px; color: #ffffff; background-color: #0cc0df; text-decoration: none; border-radius: 5px;">${text}</a>
      </p>`;

/**
 * The only mail that goes to the typed address. It takes no values from the
 * request on purpose, so nobody can send own texts to others with our forms.
 */
export function confirmationMail(
  form: "contact" | "funnel",
  brand: MailBrand | null = null
): Mail {
  return {
    subject: brand
      ? `Ihre Anfrage bei ${brand.name}`
      : "Ihre Anfrage von Synergiemontagen",
    html: layout(
      escapeHtml(
        inNameOf(brand, "Vielen Dank für Ihre Anfrage mit Synergiemontagen")
      ),
      `
      <p>Wir haben Ihre Anfrage bekommen und melden uns bei Ihnen.</p>
      ${
        form === "funnel"
          ? `<p>In Ihrem Dashboard sehen Sie den Status Ihrer Anfrage und können unserem Team schreiben.</p>${button(brand?.dashboard ?? DASHBOARD, "Zum Dashboard")}`
          : ""
      }
      <p>Wenn Sie weitere Informationen oder Dokumente haben, antworten Sie einfach auf diese E-Mail.</p>
      <p style="font-size: 0.9em; color: #555;">Sie haben keine Anfrage geschickt? Dann hat jemand Ihre Adresse irrtümlich eingetragen und Sie können diese E-Mail löschen.</p>`,
      brand
    ),
  };
}

/**
 * A file in a mail leads to the dashboard, never to the file itself: a mail
 * is passed on easily, and opening the file needs a login.
 */
const link = (href: string, text: string) =>
  `<a href="${escapeHtml(href)}" style="color: #0CC0DF;">${escapeHtml(text)}</a>`;

function fileList(files: UploadedFile[], dashboard: string): string {
  return files
    .filter((file) => file.status === "uploaded")
    .map((file) => {
      const path = answerFilePath(file);
      const name =
        path && isContactFormPath(path)
          ? link(
              `${dashboard}/kontaktdateien?${new URLSearchParams({ file: path })}`,
              file.name
            )
          : escapeHtml(file.name);
      return `<div style="margin: 5px 0; padding: 8px; background-color: #f8f9fa; border-radius: 4px;">📎 ${name} (${(file.size / 1024).toFixed(1)} KB)</div>`;
    })
    .join("");
}

/** The details of the contact form; goes to the office only. */
export function contactOfficeMail(
  { to, message, formData }: ContactForm,
  brand: MailBrand | null = null
): Mail {
  const rows: [string, string][] = [
    ["Name", escapeHtml(formData.name)],
    ["E-Mail", escapeHtml(to)],
    ["Telefon", escapeHtml(formData.phone)],
    [
      "Ausgewählte Services",
      escapeHtml(formData.servicesSelection?.join(", ")),
    ],
    [
      "Unterlagen",
      fileList(formData.fileUpload ?? [], brand?.dashboard ?? DASHBOARD),
    ],
    ["Projektdetails", withLineBreaks(message ?? "")],
  ];
  return {
    subject: "Neue Anfrage über das Kontaktformular",
    html: layout(
      "Neue Anfrage über das Kontaktformular",
      rows
        .filter(([, value]) => value.trim())
        .map(
          ([label, value]) =>
            `<div style="margin-bottom: 15px;"><strong style="color: #0CC0DF;">${label}:</strong><div style="margin-top: 4px;">${value}</div></div>`
        )
        .join(""),
      brand
    ),
  };
}

const FILE_FORM_TYPES = ["file-upload", "llm-file-extraction"];

function funnelAnswer(
  { formType, selected }: FunnelForm,
  answersUrl: string
): string {
  const values = (Array.isArray(selected) ? selected : [selected ?? ""]).map(
    String
  );
  if (!FILE_FORM_TYPES.includes(formType ?? "")) {
    return withLineBreaks(values.join(", "));
  }
  return values
    .filter(Boolean)
    .map((value) => {
      const path = answerFilePath({ downloadUrl: value });
      return path
        ? link(answersUrl, uploadedFileName(path))
        : escapeHtml(uploadedFileName(value));
    })
    .join("<br>");
}

/** The answers of the questionnaire; goes to the office only. */
export function funnelOfficeMail(
  { submitId, formData }: ContactFunnel,
  brand: MailBrand | null = null
): Mail {
  const dashboard = brand?.dashboard ?? DASHBOARD;
  const cell =
    'style="border: 1px solid #ddd; padding: 8px; text-align: left;"';
  const project = submitId
    ? `${dashboard}/submits/${encodeURIComponent(submitId)}`
    : null;
  const rows = formData
    .flatMap((question) => question.forms)
    .map(
      (form) =>
        `<tr><td ${cell}>${escapeHtml(form.formTitle)}</td><td ${cell}>${funnelAnswer(form, project ? `${project}/angaben` : dashboard)}</td></tr>`
    )
    .join("");
  return {
    subject: "Neue Anfrage über den Fragebogen",
    html: layout(
      "Neue Anfrage über den Fragebogen",
      `${button(project ? `${project}/steps` : dashboard, "Zum Projekt")}
      <table style="width: 100%; border-collapse: collapse;">
        <thead><tr><th ${cell}>Frage</th><th ${cell}>Ausgewählt</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`,
      brand
    ),
  };
}
