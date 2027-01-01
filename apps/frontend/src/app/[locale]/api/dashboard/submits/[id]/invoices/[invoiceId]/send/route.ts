import { NextRequest } from "next/server";
import { ClosingError } from "@com.synergy/frontend-backend-dashboard/closing/closingStore";
import {
  isValidInvoice,
  ONLY_AN_ENTRY,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { projectRoute } from "../../../../../_company";
import { badRequest, readJsonBody } from "../../../../../_submitWrite";
import { closingFailed } from "../../../closing/_closing";
import {
  answerWithAccounts,
  letterOut,
  openAccount,
  readReceiver,
} from "../../_accounts";

export const maxDuration = 60;

/**
 * { to, seen } sends the released invoice with its PDF, { isByHand } only
 * notes that it is out. `seen`: how often it went out, as the page knew it.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; invoiceId: string } }
) {
  try {
    const opened = await openAccount(req, params, "release", "invoiceMails");
    if ("error" in opened) return opened.error;
    const body = await readJsonBody(req);
    const receiver = readReceiver(body);
    if ("error" in receiver) return badRequest(receiver.error);
    if (!isObject(body) || !Number.isInteger(body.seen)) return badRequest();
    if (!isValidInvoice(opened.invoice)) {
      throw new ClosingError(
        "Diese Rechnung ist storniert und geht nicht mehr hinaus."
      );
    }
    if (opened.invoice.isImported && receiver.to) {
      throw new ClosingError(ONLY_AN_ENTRY);
    }
    await letterOut(req, opened, {
      kind: "invoice",
      to: receiver.to,
      seen: body.seen as number,
    });
    return await answerWithAccounts(opened.gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "mail" });
