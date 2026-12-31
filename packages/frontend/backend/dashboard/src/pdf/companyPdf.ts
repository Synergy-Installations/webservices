/**
 * A paper of the company as a PDF: letterhead and footer from „Firmendaten“
 * on the settings page, the rest from the caller. Server only.
 *
 *   const pdf = await companyPdf({
 *     origin: req.nextUrl.origin,
 *     title: "Angebot 2027-004",
 *     recipient: ["Maria Muster", "Musterstraße 1", "1000 Musterstadt"],
 *     body: markup`<p>${text}</p>${table({ … })}`,
 *   });
 *
 * Throws a PdfError with a German text and an HTTP status.
 */
import { logoData, lookOrStandard } from "../companies/lookStore";
import { currentCompanyId } from "../platform/companyContext";
import { loadCompany } from "../platform/companyStore";
import { isOperatorId } from "../platform/tenant";
import { htmlToPdf, PdfDeps, PdfInput } from "./htmlToPdf";
import { documentFooter, documentPage, DocumentPage } from "./layout";
import { loadLogo } from "./logo";

export type CompanyPdfInput = Omit<
  DocumentPage,
  "company" | "logo" | "accentColor"
> &
  Pick<PdfInput, "landscape" | "timeoutMs"> & {
    /** Where the request came from (`req.nextUrl.origin`), for the logo. */
    origin: string;
  };

export async function companyPdf(
  { origin, landscape, timeoutMs, ...page }: CompanyPdfInput,
  deps: PdfDeps = {}
): Promise<Buffer> {
  const [company, look] = await Promise.all([loadCompany(), lookOrStandard()]);
  const logo =
    (look.logo && (await uploadedLogo())) ||
    // The logos that are part of the website are those of the operator.
    (isOperatorId(currentCompanyId())
      ? await loadLogo(company.logo, origin, deps.fetch)
      : null);
  return htmlToPdf(
    {
      html: documentPage({
        ...page,
        company,
        logo,
        accentColor: look.accentColor,
      }),
      footer: documentFooter(company),
      landscape,
      timeoutMs,
    },
    deps
  );
}

/** A paper without the logo is better than none. */
async function uploadedLogo(): Promise<string | null> {
  try {
    return await logoData();
  } catch (error) {
    console.error("COMPANY_LOGO_NOT_LOADED", error);
    return null;
  }
}
