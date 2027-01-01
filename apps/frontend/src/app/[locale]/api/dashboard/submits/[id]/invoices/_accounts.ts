import { NextRequest } from "next/server";
import {
  type AccessContext,
  canManageOffers,
  canRelease,
} from "@com.synergy/frontend-backend-dashboard/access";
import { companyWords } from "@com.synergy/frontend-backend-dashboard/builder/ownText";
import { ClosingError } from "@com.synergy/frontend-backend-dashboard/closing/closingStore";
import {
  type Invoice,
  invoiceFilename,
  invoiceName,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { invoicePdfBytes } from "@com.synergy/frontend-backend-dashboard/closing/invoiceFiles";
import {
  findInvoice,
  invoicesOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import {
  LETTER_TEXTS,
  letterMail,
} from "@com.synergy/frontend-backend-dashboard/closing/letterMail";
import {
  accountsOf,
  sendLetter,
} from "@com.synergy/frontend-backend-dashboard/closing/paymentStore";
import {
  countOf,
  hasPayments,
  type InvoiceAccount,
  type LetterKind,
  LETTERS,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  formatDay,
  isEmail,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { requireFeature } from "../../../_features";
import type { OrderGate } from "../../../_order";
import { clerkOf } from "../../../_payments";
import { openInvoices } from "./_invoices";

export interface OpenAccount {
  gate: OrderGate;
  invoice: Invoice;
  account: InvoiceAccount;
}

/** One invoice with its payments; throws a ClosingError if it is not there. */
export async function openAccount(
  req: NextRequest,
  { id, invoiceId }: { id: string; invoiceId: string },
  right: "write" | "release",
  feature: FeatureKey,
  otherIds: string[] = []
): Promise<OpenAccount | { error: Response }> {
  const gate = await openInvoices(req, id, right, invoiceId, otherIds);
  if ("error" in gate) return gate;
  const off = await requireFeature(feature);
  if (off) return { error: off };
  const invoice = await findInvoice({ submitId: id, invoiceId });
  const account = (await accountsOf([invoice])).get(invoiceId);
  if (!account) {
    throw new ClosingError("Das geht nur bei freigegebenen Rechnungen.");
  }
  return { gate, invoice, account };
}

/** Address the customer gave; "" if there is none. */
async function customerAddress(submitId: string): Promise<string> {
  const submit = await Submit.findById(
    submitId,
    "title data manual emailAddress"
  ).lean<{ emailAddress?: string | null }>();
  if (!submit) return "";
  return (submit.emailAddress ?? extractSubmitFields(submit).email).trim();
}

/** Every answer is about all invoices of the Anfrage. */
export async function answerWithAccounts({
  submitId,
  ctx,
}: Pick<OrderGate, "submitId" | "ctx">): Promise<Response> {
  const [invoices, sends, tracks, mailTo] = await Promise.all([
    invoicesOfSubmit(submitId),
    isFeatureOn("invoiceMails"),
    isFeatureOn("paymentTracking"),
    customerAddress(submitId),
  ]);
  const accounts = await accountsOf(invoices.filter(hasPayments));
  return json({
    success: true,
    data: {
      accounts: Object.fromEntries(
        Array.from(accounts, ([id, account]) => [
          id,
          tracks ? account : { ...account, payments: [], next: null },
        ])
      ),
      mailTo,
      sends,
      tracks,
      mayWrite: canManageOffers(ctx),
      maySend: canRelease(ctx),
    },
  });
}

/** Where it goes: an address, or null if it was sent without the dashboard. */
export function readReceiver(
  body: unknown
): { to: string | null } | { error: string } {
  const input = isObject(body) ? body : {};
  if (input.isByHand === true) return { to: null };
  const to = readText(input.to);
  return isEmail(to)
    ? { to }
    : { error: "Bitte eine gültige E-Mail-Adresse eintragen." };
}

/** By mail with the PDF, or only noted. Throws a ClosingError. */
export async function letterOut(
  req: NextRequest,
  { gate, invoice, account }: OpenAccount,
  letter: {
    kind: LetterKind;
    to: string | null;
    seen?: number;
    chargeCents?: number;
    termDay?: string | null;
  }
): Promise<void> {
  const { kind, to, seen, chargeCents = 0, termDay = null } = letter;
  const send = async () => {
    if (!to) return;
    const [pdf, words, company] = await Promise.all([
      // The original of an imported one lies in another program.
      invoice.isImported ? null : invoicePdfBytes(invoice, req.nextUrl.origin),
      companyWords(LETTER_TEXTS[kind]),
      invoice.issuer ?? loadCompany(),
    ]);
    const content = letterMail(
      {
        kind,
        invoice,
        balance: account.balance,
        chargeCents,
        termDay,
        account: company,
      },
      words
    );
    try {
      await sendDashboardMail(
        to,
        content,
        pdf
          ? [
              {
                filename: invoiceFilename(invoice),
                content: pdf,
                contentType: "application/pdf",
              },
            ]
          : []
      );
    } catch (error) {
      console.error("INVOICE_MAIL_FAILED", invoice._id, error);
      throw new ClosingError(
        "Die E-Mail ging nicht hinaus. Bitte die Adresse prüfen und noch einmal versuchen.",
        502
      );
    }
  };
  await sendLetter(
    invoice,
    { kind, to, chargeCents, termDay, seen: seen ?? countOf(account, kind) },
    await clerkOf(gate.ctx),
    send
  );
  await recordLetter(gate.ctx, invoice, letter);
}

const recordLetter = (
  ctx: AccessContext,
  invoice: Invoice,
  {
    kind,
    to,
    termDay,
  }: { kind: LetterKind; to: string | null; termDay?: string | null }
) =>
  recordChanges(
    ctx,
    {
      entityType: "invoice",
      entityId: invoice._id,
      submitId: invoice.submitId,
    },
    "update",
    "value",
    [
      {
        key: "Verschickt",
        before: null,
        after: [
          LETTERS[kind],
          to ? "per E-Mail" : "ohne das Dashboard",
          termDay && `neue Frist ${formatDay(termDay)}`,
        ]
          .filter(Boolean)
          .join(", "),
      },
    ],
    invoiceName(invoice)
  );
