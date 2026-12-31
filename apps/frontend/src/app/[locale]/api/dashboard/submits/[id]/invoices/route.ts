import { NextRequest } from "next/server";
import { loadComparison } from "@com.synergy/frontend-backend-dashboard/closing/closingData";
import { undecided } from "@com.synergy/frontend-backend-dashboard/closing/comparison";
import {
  InvoiceContent,
  isLastInvoice,
  isValidInvoice,
  openDeductions,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  advanceDraft,
  correctedDraft,
  finalDraft,
  partialDraft,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceDraft";
import {
  createInvoice,
  invoicesOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import {
  PREFILL_FIELDS,
  recipientOf,
} from "@com.synergy/frontend-backend-dashboard/offers/prefill";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isObject,
  readNumber,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";
import { closingFailed } from "../closing/_closing";
import { answerWithInvoices, openInvoices, recordInvoice } from "./_invoices";
import { projectRoute } from "../../../_company";
import { ownStart } from "@com.synergy/frontend-backend-dashboard/builder/ownText";

type Params = { params: { id: string } };

async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openInvoices(req, params.id, "read");
  if ("error" in gate) return gate.error;
  try {
    return await answerWithInvoices(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

/**
 * A new draft: { from: "work" } out of the comparison, { from: "advance",
 * percent }, { from: "partial" } or { from: "correct", invoiceId } after a
 * Storno.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openInvoices(req, params.id, "write");
  if ("error" in gate) return gate.error;
  const { submitId, ctx } = gate;
  const body = await readJsonBody(req);
  const input = isObject(body) ? body : {};
  try {
    const [invoices, { offer, rows, work }, { paymentDays }, submit] =
      await Promise.all([
        invoicesOfSubmit(submitId),
        loadComparison(submitId),
        featureConfig("invoiceDrafts"),
        Submit.findById(submitId, PREFILL_FIELDS).lean<{
          title?: string | null;
          data?: unknown;
          manual?: unknown;
        }>(),
      ]);
    if (!submit) return notFound();
    const last = invoices.find(
      (invoice) =>
        isValidInvoice(invoice) && isLastInvoice(invoice.content.kind)
    );
    if (last) {
      return badRequest(
        `Für dieses Projekt gibt es schon die Rechnung ${last.number}.`
      );
    }
    const start = {
      offer,
      recipient: recipientOf(submit),
      days: work.days,
      paymentDays,
      intro: (
        await ownStart("invoiceIntro", {
          "kunde.name": recipientOf(submit).split("\n")[0],
          "rechnung.titel": offer?.content.title,
        })
      )?.body,
    };
    const deductions = openDeductions(invoices);

    let content: InvoiceContent;
    if (input.from === "work") {
      const open = undecided(rows).length;
      if (open) {
        return badRequest(
          open === 1
            ? "Eine Abweichung vom Angebot ist noch nicht entschieden."
            : `${open} Abweichungen vom Angebot sind noch nicht entschieden.`
        );
      }
      content = finalDraft(start, rows, deductions);
    } else if (input.from === "correct") {
      const old = invoices.find(
        ({ _id, cancelledBy }) => _id === input.invoiceId && cancelledBy
      );
      if (!old) return badRequest("Diese Rechnung ist nicht storniert.");
      content = correctedDraft(old, deductions, start.intro);
    } else if (input.from === "advance" || input.from === "partial") {
      if (!offer)
        return badRequest("Dafür braucht es ein angenommenes Angebot.");
      if (input.from === "partial") {
        content = partialDraft({ ...start, offer });
      } else {
        const percent = readNumber(input.percent);
        if (percent === null || percent <= 0 || percent > 100) {
          return badRequest("Bitte einen Anteil von 1 bis 100 % eintragen.");
        }
        content = advanceDraft({ ...start, offer }, percent);
      }
    } else return badRequest();

    const invoice = await createInvoice(submitId, content, personAuthor(ctx));
    await recordInvoice(
      ctx,
      invoice,
      "create",
      "Rechnung",
      null,
      "Entwurf angelegt"
    );
    return await answerWithInvoices(gate, { openId: invoice._id });
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true });
export const POST = projectRoute(handlePost);
