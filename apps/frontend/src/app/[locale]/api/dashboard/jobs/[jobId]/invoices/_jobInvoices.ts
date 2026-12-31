import { NextRequest } from "next/server";
import { isIssued } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import type { StoredAssignment } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { findJob } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import {
  arrivedOf,
  invoicesOfJob,
  mayBeBilled,
  type StoredIncoming,
  takesInvoices,
} from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import { json } from "../../../_auth";
import { type GuestGate, openGuestSide } from "../../../_guests";
import { notFound } from "../../../_submitWrite";

/** The invoices of a job are for the admins of the company that did it. */
export async function openJobInvoices(
  req: NextRequest,
  jobId: string
): Promise<(GuestGate & { job: StoredAssignment }) | { error: Response }> {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate;
  const job = await findJob(jobId, []);
  return job && mayBeBilled(job) ? { ...gate, job } : { error: notFound() };
}

/** What the other side made of it. Not who there wrote something. */
const stateOf = (entry: StoredIncoming) => ({
  state: entry.state,
  notes: entry.notes.map(({ side, text, at }) => ({
    side,
    text,
    at: new Date(at).toISOString(),
  })),
  paidOn: entry.paidOn,
});

export async function answerJobInvoices(
  job: StoredAssignment,
  status = 200,
  openId: string | null = null
): Promise<Response> {
  const [invoices, arrived, issuer, isOpen] = await Promise.all([
    invoicesOfJob(job),
    arrivedOf(job),
    loadCompany(),
    takesInvoices(job),
  ]);
  return json(
    {
      success: true,
      data: {
        invoices: invoices.map((invoice) => {
          const entry = arrived.get(invoice._id);
          return {
            ...invoice,
            arrival: entry ? stateOf(entry) : null,
            /** Has its number, but the other side does not have it yet. */
            isStuck:
              !entry &&
              isIssued(invoice) &&
              !invoice.cancels &&
              !invoice.cancelledBy,
          };
        }),
        issuer,
        isOpen,
        openId,
      },
    },
    status
  );
}
