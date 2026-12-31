import { NextRequest } from "next/server";
import { removePayment } from "@com.synergy/frontend-backend-dashboard/closing/paymentStore";
import { projectRoute } from "../../../../../../_company";
import { recordPayment } from "../../../../../../_payments";
import { closingFailed } from "../../../../closing/_closing";
import { answerWithAccounts, openAccount } from "../../../_accounts";

/** Takes back a payment that was entered by mistake. */
async function handleDelete(
  req: NextRequest,
  {
    params,
  }: { params: { id: string; invoiceId: string; paymentId: string } }
) {
  try {
    const opened = await openAccount(req, params, "write", "paymentTracking", [
      params.paymentId,
    ]);
    if ("error" in opened) return opened.error;
    const { gate, invoice } = opened;
    const payment = await removePayment(invoice, params.paymentId);
    await recordPayment(gate.ctx, invoice, payment, "delete");
    return await answerWithAccounts(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const DELETE = projectRoute(handleDelete);
