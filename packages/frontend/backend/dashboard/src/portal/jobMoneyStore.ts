/**
 * The own invoices for jobs of others, with what became of them there.
 * Server only. The invoices are read in the own company; only their state is
 * asked at the company that got them, held to the own id.
 */
import { type AccessContext, canSeePrices } from "../auth/access";
import { dueDay, invoiceName, invoiceTotals } from "../closing/invoice";
import { toInvoice } from "../closing/invoiceStore";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import { dbConnect } from "../db/utils/mongodb";
import { say } from "../language/serverLanguage";
import { isConfined } from "../platform/companyContext";
import { jobsOfCompany } from "./guestJobs";
import type { JobMoney } from "./jobMoney";
import { arrivedOfAll } from "./settlementStore";

const LIMIT = 2_000;

/**
 * The newest first. Empty for who may not see prices and, like „Aufträge“,
 * under an own domain, where nothing of other companies is shown.
 */
export async function loadJobMoney(ctx: AccessContext): Promise<JobMoney[]> {
  if (!canSeePrices(ctx) || isConfined()) return [];
  await dbConnect();
  const docs = await InvoiceModel.find({
    isForJob: true,
    "release.state": { $ne: "draft" },
  })
    .sort({ issuedOn: -1 })
    .limit(LIMIT)
    .lean<InvoiceInterface[]>();
  if (!docs.length) return [];
  const invoices = docs.map(toInvoice);
  const billed = new Set(invoices.map(({ submitId }) => submitId));
  const arrived = await arrivedOfAll(
    (await jobsOfCompany([])).filter(({ _id }) => billed.has(String(_id)))
  );
  return invoices.map((invoice) => {
    const { content, issuedOn } = invoice;
    const { netCents, grossCents } = invoiceTotals(content).due;
    const there = arrived.get(invoice._id);
    return {
      invoiceId: invoice._id,
      jobId: invoice.submitId,
      name: invoiceName(invoice, say),
      customer: content.recipient.split("\n")[0],
      title: content.title,
      issuedOn: issuedOn ?? "",
      dueDay: issuedOn ? dueDay(issuedOn, content.paymentDays) : "",
      netCents,
      grossCents,
      isStorno: content.kind === "cancellation",
      // Taken back here counts, also if the other side does not know yet.
      state: invoice.cancelledBy ? "cancelled" : (there?.state ?? null),
      paidOn: there?.paidOn ?? null,
    };
  });
}
