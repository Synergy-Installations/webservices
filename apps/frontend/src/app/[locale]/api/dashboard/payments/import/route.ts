import { NextRequest } from "next/server";
import {
  parseBankStatement,
  parseChoices,
  suggestInvoices,
} from "@com.synergy/frontend-backend-dashboard/closing/bankStatement";
import { findInvoice } from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import {
  knownLines,
  openInvoices,
  paymentRows,
} from "@com.synergy/frontend-backend-dashboard/closing/paymentStore";
import { PAYMENT_LIMITS } from "@com.synergy/frontend-backend-dashboard/closing/payments";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { getClerkEmailAddresses, json } from "../../_auth";
import { companyRoute } from "../../_company";
import { clerkOf, enterPayment } from "../../_payments";
import { readableSubmitsFilter } from "../../_readableSubmits";
import { badRequest, readJsonBody } from "../../_submitWrite";
import { openPrices } from "../../partners/_prices";
import { closingFailed } from "../../submits/[id]/closing/_closing";

export const maxDuration = 60;

/**
 * A bank statement: { kind, content, mapping } only suggests which line pays
 * which invoice. With `choices` ([{ row, invoiceId }], what the person
 * confirmed) exactly these lines are entered; nothing else of it is stored.
 */
async function handlePost(req: NextRequest) {
  const gate = await openPrices(req, "write", ["paymentTracking"]);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = await readJsonBody(req);
  const statement = parseBankStatement(body);
  if ("error" in statement) return badRequest(statement.error);
  const { rows, skipped } = statement.value;
  try {
    const readable = await readableSubmitsFilter(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    );
    const open = openInvoices(
      await paymentRows(ctx, readable, { onlyOpen: true })
    );
    if (!isObject(body) || body.choices === undefined) {
      return json({
        success: true,
        data: {
          rows: suggestInvoices(rows, open, await knownLines(rows)),
          skipped,
          open,
          applied: null,
        },
      });
    }

    const choices = parseChoices(body.choices);
    if ("error" in choices) return badRequest(choices.error);
    const today = todayInVienna();
    const chosen = Array.from(choices, ([number, invoiceId]) => ({
      row: rows.find(({ row }) => row === number),
      invoice: open.find((entry) => entry.invoiceId === invoiceId),
    }));
    // Before anything is entered.
    if (
      chosen.some(({ row, invoice }) => !row || !invoice || row.day > today)
    ) {
      return badRequest(
        "Eine der Rechnungen ist inzwischen bezahlt, oder die Datei hat sich geändert. Bitte noch einmal prüfen lassen."
      );
    }
    const by = await clerkOf(ctx);
    let applied = 0;
    for (const { row, invoice } of chosen) {
      const isNew = await enterPayment(
        ctx,
        await findInvoice(invoice!),
        {
          cents: row!.cents,
          day: row!.day,
          note: [row!.payer, row!.purpose]
            .filter(Boolean)
            .join(": ")
            .slice(0, PAYMENT_LIMITS.note),
        },
        { by, source: "bank", bankKey: row!.key }
      );
      if (isNew) applied += 1;
    }
    return json({
      success: true,
      data: { rows: [], skipped, open: [], applied },
    });
  } catch (error) {
    return closingFailed(error);
  }
}

export const POST = companyRoute(handlePost, { costs: "import" });
