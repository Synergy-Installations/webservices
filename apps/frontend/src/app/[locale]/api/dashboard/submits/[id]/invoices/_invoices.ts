import { NextRequest } from "next/server";
import {
  AccessContext,
  canManageOffers,
  canRelease,
  canSeePrices,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  Invoice,
  INVOICE_KINDS,
  invoiceName,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { invoicesOfSubmit } from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { acceptedOffer } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import {
  Release,
  releaseChange,
} from "@com.synergy/frontend-backend-dashboard/platform/release";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { openOrder, OrderGate } from "../../../_order";
import { forbidden } from "../../../_submitWrite";

type InvoiceRight = "read" | "write" | "release";

const RIGHTS: Record<
  InvoiceRight,
  { has: (ctx: AccessContext) => boolean; missing: string }
> = {
  read: {
    has: canSeePrices,
    missing: "Zum Ansehen fehlt das Recht „Angebote und Preise“.",
  },
  write: {
    has: canManageOffers,
    missing: "Zum Ändern fehlt das Recht „Angebote und Preise“.",
  },
  release: {
    has: canRelease,
    missing:
      "Zum Freigeben fehlt das Recht „Angebote, Rechnungen und Unterlagen freigeben“.",
  },
};

/** Invoices are for the office only, and only for who may see prices. */
export async function openInvoices(
  req: NextRequest,
  submitId: string,
  right: InvoiceRight,
  invoiceId?: string,
  otherIds: readonly string[] = []
): Promise<OrderGate | { error: Response }> {
  const gate = await openOrder(
    req,
    submitId,
    "invoiceDrafts",
    ["office"],
    invoiceId === undefined ? [] : [invoiceId, ...otherIds]
  );
  if ("error" in gate) return gate;
  return RIGHTS[right].has(gate.ctx)
    ? gate
    : { error: forbidden(RIGHTS[right].missing) };
}

/** Every answer is the whole list: a Storno also changes another invoice. */
export async function answerWithInvoices(
  { submitId, ctx }: OrderGate,
  extra: { openId?: string } = {}
): Promise<Response> {
  const [invoices, issuer, offer] = await Promise.all([
    invoicesOfSubmit(submitId),
    loadCompany(),
    acceptedOffer(submitId),
  ]);
  return json({
    success: true,
    data: {
      invoices,
      issuer,
      hasOffer: !!offer,
      mayWrite: canManageOffers(ctx),
      mayRelease: canRelease(ctx),
      openId: extra.openId ?? null,
    },
  });
}

const target = ({ _id, submitId }: Invoice) =>
  ({ entityType: "invoice", entityId: _id, submitId }) as const;

export const recordInvoice = (
  ctx: AccessContext,
  invoice: Invoice,
  action: "create" | "update" | "delete",
  key: string,
  before: string | null,
  after: string | null
) =>
  recordChanges(
    ctx,
    target(invoice),
    action,
    "value",
    [{ key, before, after }],
    invoiceName(invoice)
  );

/** Release and Storno: such entries are kept whatever the retention. */
export const recordInvoiceRelease = (
  ctx: AccessContext,
  invoice: Invoice,
  before: Release | null
) =>
  recordChanges(
    ctx,
    target(invoice),
    "update",
    "release",
    [
      {
        ...releaseChange(before, invoice.release),
        key: INVOICE_KINDS[invoice.content.kind],
        ...(invoice.cancelledBy
          ? { after: `Storniert mit ${invoice.cancelledBy.number}` }
          : {}),
      },
    ],
    invoiceName(invoice)
  );
