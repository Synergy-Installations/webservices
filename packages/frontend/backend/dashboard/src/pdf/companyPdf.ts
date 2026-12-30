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
import { loadCompany } from "../platform/companyStore";
import { htmlToPdf, PdfDeps, PdfInput } from "./htmlToPdf";
import { documentFooter, documentPage, DocumentPage } from "./layout";
import { loadLogo } from "./logo";

export type CompanyPdfInput = Omit<DocumentPage, "company" | "logo"> &
  Pick<PdfInput, "landscape" | "timeoutMs"> & {
    /** Where the request came from (`req.nextUrl.origin`), for the logo. */
    origin: string;
  };

export async function companyPdf(
  { origin, landscape, timeoutMs, ...page }: CompanyPdfInput,
  deps: PdfDeps = {}
): Promise<Buffer> {
  const company = await loadCompany();
  const logo = await loadLogo(company.logo, origin, deps.fetch);
  return htmlToPdf(
    {
      html: documentPage({ ...page, company, logo }),
      footer: documentFooter(company),
      landscape,
      timeoutMs,
    },
    deps
  );
}
