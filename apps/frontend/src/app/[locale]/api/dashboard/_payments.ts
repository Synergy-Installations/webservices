import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  type Invoice,
  invoiceName,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  addPayment,
  type Clerk,
} from "@com.synergy/frontend-backend-dashboard/closing/paymentStore";
import type {
  Payment,
  PaymentInput,
  PaymentSource,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { recordChanges } from "./_audit";
import { nameOf } from "./_people";

/** The person who enters or sends something, with the name for the list. */
export const clerkOf = async ({ dbUserId }: AccessContext): Promise<Clerk> => ({
  userId: dbUserId,
  name: await nameOf(dbUserId),
});

export async function recordPayment(
  ctx: AccessContext,
  invoice: Invoice,
  payment: Payment,
  action: "create" | "delete"
): Promise<void> {
  const text = `${formatCents(payment.cents)} am ${formatDay(payment.day)}`;
  const isNew = action === "create";
  await recordChanges(
    ctx,
    {
      entityType: "payment",
      entityId: payment._id,
      submitId: payment.submitId,
    },
    action,
    "value",
    [
      {
        key: "Zahlung",
        before: isNew ? null : text,
        after: isNew ? text : null,
      },
    ],
    invoiceName(invoice)
  );
}

/**
 * By hand or out of a bank statement. False: this line of the statement was
 * entered before. Says once that the invoice is paid.
 */
export async function enterPayment(
  ctx: AccessContext,
  invoice: Invoice,
  input: PaymentInput,
  from: { by: Clerk; source: PaymentSource; bankKey?: string }
): Promise<boolean> {
  const added = await addPayment(invoice, input, from);
  if (!added) return false;
  await recordPayment(ctx, invoice, added.payment, "create");
  if (added.isPaidNow) {
    await emitEvent("invoicePaid", {
      submitId: invoice.submitId,
      byUserId: ctx.dbUserId,
      invoiceId: invoice._id,
    });
  }
  return true;
}
