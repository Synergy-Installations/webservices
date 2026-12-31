/**
 * „Zahlen mit Code“: what the app of a bank reads from the QR code of an
 * invoice (EPC069-12, version 002). Pure.
 */
import type { Company } from "../platform/company";
import { type Invoice, invoiceTotals } from "./invoice";

const MAX_AMOUNT = 999_999_999_99;

/** Null: no account, nothing to pay, or it has no number yet. */
export function transferText(
  invoice: Pick<Invoice, "number" | "content">,
  { name, iban, bic }: Pick<Company, "name" | "iban" | "bic">
): string | null {
  const { grossCents } = invoiceTotals(invoice.content).due;
  if (
    !iban ||
    !name ||
    !invoice.number ||
    invoice.content.kind === "cancellation" ||
    grossCents <= 0 ||
    grossCents > MAX_AMOUNT
  ) {
    return null;
  }
  const line = (text: string, max: number) =>
    text.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return [
    "BCD",
    "002",
    // UTF-8
    "1",
    "SCT",
    bic.replace(/\s/g, ""),
    line(name, 70),
    iban.replace(/\s/g, ""),
    `EUR${Math.floor(grossCents / 100)}.${String(grossCents % 100).padStart(2, "0")}`,
    // Purpose code and structured reference: not used here.
    "",
    "",
    line(invoice.number, 140),
  ].join("\n");
}
