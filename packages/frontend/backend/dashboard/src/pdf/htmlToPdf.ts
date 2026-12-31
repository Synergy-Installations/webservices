/**
 * Turns a page into a PDF, with the Gotenberg server that already converts
 * the files of the questionnaire (shared/converter). Server only.
 *
 * Needs GOTENBERG_URL and, for the gate in front of it, GOTENBERG_API_KEY.
 */

/** A4 and its margins in inches, the only unit every Gotenberg knows. */
const A4 = { paperWidth: "8.27", paperHeight: "11.7" } as const;
const MARGINS = {
  marginTop: "0.6",
  // Room for the footer.
  marginBottom: "0.8",
  marginLeft: "0.71",
  marginRight: "0.71",
} as const;

const TIMEOUT_MS = 30_000;

const FAILURES = {
  not_available: "Das Erstellen von PDFs ist gerade nicht eingerichtet.",
  no_answer:
    "Das PDF konnte gerade nicht erstellt werden. Bitte gleich noch einmal versuchen.",
  unsafe: "Das PDF konnte nicht erstellt werden.",
} as const;

export class PdfError extends Error {
  /** HTTP status for the route. */
  readonly status = 503;
  constructor(
    readonly reason: keyof typeof FAILURES,
    /** For the log; never shown. */
    readonly detail: string
  ) {
    super(FAILURES[reason]);
    this.name = "PdfError";
  }
}

/**
 * Anything that runs or loads something from outside. Pages are built with
 * `markup`, which escapes every value, and forbid it themselves
 * (Content-Security-Policy); this is the second lock.
 */
const FORBIDDEN = [
  /<\s*(script|iframe|object|embed|link|base|form)\b/i,
  /<[^>]*\son[a-z]+\s*=/i,
  /<[^>]*\s(src|srcset|poster|background)\s*=\s*["']?(?!data:image\/)[^"'\s>]/i,
  /<style[^>]*>[^<]*(@import|url\()/i,
  /<[^>]*\sstyle\s*=\s*("[^"]*url\(|'[^']*url\()/i,
];

export const loadsFromOutside = (page: string): boolean =>
  FORBIDDEN.some((pattern) => pattern.test(page));

export interface PdfInput {
  /** The whole page, see documentPage. */
  html: string;
  /** Bottom of every page, see documentFooter. */
  footer?: string;
  landscape?: boolean;
  timeoutMs?: number;
}

/** Replaced in tests. */
export interface PdfDeps {
  fetch?: typeof fetch;
}

export async function htmlToPdf(
  { html, footer, landscape = false, timeoutMs = TIMEOUT_MS }: PdfInput,
  deps: PdfDeps = {}
): Promise<Buffer> {
  const url = process.env.GOTENBERG_URL;
  if (!url) throw new PdfError("not_available", "GOTENBERG_URL is not set");
  if (loadsFromOutside(html) || loadsFromOutside(footer ?? "")) {
    throw new PdfError("unsafe", "the page loads or runs something");
  }

  const form = new FormData();
  const page = (markup: string) => new Blob([markup], { type: "text/html" });
  form.append("files", page(html), "index.html");
  if (footer) form.append("files", page(footer), "footer.html");
  for (const [name, value] of Object.entries({ ...A4, ...MARGINS })) {
    form.append(name, value);
  }
  form.append("landscape", String(landscape));
  form.append("printBackground", "true");

  const key = process.env.GOTENBERG_API_KEY;
  let pdf: Buffer;
  try {
    const response = await (deps.fetch ?? fetch)(
      `${url.replace(/\/$/, "")}/forms/chromium/convert/html`,
      {
        method: "POST",
        headers: key ? { Authorization: `Bearer ${key}` } : {},
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    if (!response.ok) {
      throw new PdfError(
        // Wrong key or an address without Gotenberg behind it.
        [401, 403, 404].includes(response.status)
          ? "not_available"
          : "no_answer",
        `Gotenberg answered ${response.status}`
      );
    }
    pdf = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof PdfError) throw error;
    throw new PdfError(
      "no_answer",
      error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    );
  }
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new PdfError("no_answer", "the answer is no PDF");
  }
  return pdf;
}
