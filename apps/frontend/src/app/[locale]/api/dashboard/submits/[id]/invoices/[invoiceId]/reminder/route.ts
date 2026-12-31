import { NextRequest } from "next/server";
import { ClosingError } from "@com.synergy/frontend-backend-dashboard/closing/closingStore";
import {
  isDunningKind,
  parseTermDay,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { projectRoute } from "../../../../../_company";
import { badRequest, readJsonBody } from "../../../../../_submitWrite";
import { refuse } from "../../../../../partners/_prices";
import { closingFailed } from "../../../closing/_closing";
import {
  answerWithAccounts,
  letterOut,
  openAccount,
  readReceiver,
} from "../../_accounts";

export const maxDuration = 60;

/**
 * { kind, to, termDay } sends the reminder or Mahnung that comes next,
 * { isByHand } only notes it. Nothing here happens by itself, and Spesen
 * come from the settings, not from the page.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; invoiceId: string } }
) {
  try {
    const opened = await openAccount(req, params, "release", "paymentTracking");
    if ("error" in opened) return opened.error;
    const body = await readJsonBody(req);
    if (!isObject(body) || !isDunningKind(body.kind)) return badRequest();
    const receiver = readReceiver(body);
    if ("error" in receiver) return refuse({ to: receiver.error });
    const term = parseTermDay(body.termDay);
    if ("error" in term) return refuse({ termDay: term.error });
    const { balance, next } = opened.account;
    if (balance.state !== "overdue") {
      throw new ClosingError("Diese Rechnung ist nicht überfällig.");
    }
    if (next?.kind !== body.kind) {
      throw new ClosingError(
        "Das ist schon verschickt. Bitte die Seite neu laden."
      );
    }
    await letterOut(req, opened, {
      kind: next.kind,
      to: receiver.to,
      chargeCents: next.chargeCents,
      termDay: term.value,
    });
    return await answerWithAccounts(opened.gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "mail" });
