import { NextRequest } from "next/server";
import { parsePayment } from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { projectRoute } from "../../../../../_company";
import { clerkOf, enterPayment } from "../../../../../_payments";
import { readJsonBody } from "../../../../../_submitWrite";
import { refuse } from "../../../../../partners/_prices";
import { closingFailed } from "../../../closing/_closing";
import { answerWithAccounts, openAccount } from "../../_accounts";

/** { cents: „1.200,00“, day, note }: money that arrived, also a part. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; invoiceId: string } }
) {
  try {
    const opened = await openAccount(req, params, "write", "paymentTracking");
    if ("error" in opened) return opened.error;
    const parsed = parsePayment(await readJsonBody(req));
    if ("errors" in parsed) return refuse(parsed.errors);
    const { gate, invoice } = opened;
    await enterPayment(gate.ctx, invoice, parsed.value, {
      by: await clerkOf(gate.ctx),
      source: "hand",
    });
    return await answerWithAccounts(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const POST = projectRoute(handlePost);
