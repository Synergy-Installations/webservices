/** The PDF of an invoice. Server only. */
import { ownBlocks } from "../builder/ownText";
import { htmlToPdf } from "../pdf/htmlToPdf";
import { documentFooter, documentPage } from "../pdf/layout";
import { loadLogo } from "../pdf/logo";
import { loadCompany } from "../platform/companyStore";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { timeLimit } from "../platform/timeLimit";
import { readStoredFile, storeSubmitFile } from "../storage/storedFiles";
import { ClosingError } from "./closingStore";
import { Invoice, invoiceFilename, isIssued, ONLY_AN_ENTRY } from "./invoice";
import { INVOICE_BLOCKS, invoiceDocument } from "./invoicePdf";
import { noteInvoicePdf } from "./invoiceStore";

/** The PDF anew, stored nowhere. */
export async function renderInvoice(
  invoice: Invoice,
  origin: string
): Promise<Buffer> {
  // An issued invoice keeps the data of the company from its release.
  const company = invoice.issuer ?? (await loadCompany());
  const [logo, blocks, hasCode] = await Promise.all([
    loadLogo(company.logo, origin),
    ownBlocks(INVOICE_BLOCKS),
    isFeatureOn("paymentTracking").then(
      async (isOn) =>
        isOn && (await featureConfig("paymentTracking")).transferCode
    ),
  ]);
  return htmlToPdf({
    html: documentPage({
      ...invoiceDocument(invoice, company, blocks, hasCode),
      company,
      logo,
    }),
    footer: documentFooter(company),
  });
}

/**
 * The PDF. That of an issued invoice is stored the first time, so that
 * everybody gets the same file for years; if storing fails, it still opens.
 * It is no file of a folder: only the office gets it, by its own route.
 */
export async function openInvoicePdf(
  invoice: Invoice,
  origin: string
): Promise<{ filePath: string; name: string } | { bytes: Buffer }> {
  if (invoice.pdf) return invoice.pdf;
  if (invoice.isImported) throw new ClosingError(ONLY_AN_ENTRY);
  const bytes = await renderInvoice(invoice, origin);
  if (!isIssued(invoice)) return { bytes };
  try {
    const name = invoiceFilename(invoice);
    const { filePath } = await timeLimit(20_000)(() =>
      storeSubmitFile({
        submitId: invoice.submitId,
        filename: name,
        contentType: "application/pdf",
        bytes,
      })
    );
    await noteInvoicePdf(
      { submitId: invoice.submitId, invoiceId: invoice._id },
      { filePath, name }
    );
  } catch (error) {
    console.error("INVOICE_PDF_NOT_STORED", error);
  }
  return { bytes };
}

/** The same PDF as bytes, to put it into a mail. */
export async function invoicePdfBytes(
  invoice: Invoice,
  origin: string
): Promise<Buffer> {
  const file = await openInvoicePdf(invoice, origin);
  return "bytes" in file
    ? file.bytes
    : (await readStoredFile(file.filePath)).bytes;
}
