/**
 * What the Auswertung counts besides the projects themselves: steps, money
 * and hours. Server only. It reads for the whole company; `evaluate` leaves
 * out what belongs to an Anfrage the user may not read.
 */
import AuditLog from "../db/models/auditLog";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import Payment from "../db/models/payment";
import Step from "../db/models/step";
import Team from "../db/models/team";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import WorkTime from "../db/models/workTime";
import { dbConnect } from "../db/utils/mongodb";
import { say } from "../language/serverLanguage";
import { personHours, type WorkTimeInput } from "../orders/workTime";
import { listMembers } from "../platform/companyMembers";
import { isDocumentId, todayInVienna } from "../platform/inputs";
import type {
  BilledInvoice,
  PaidAmount,
  StepStay,
  TeamHours,
} from "./evaluation";
import type { EvaluationRange } from "./evaluationRows";
import { invoiceName, invoiceTotals } from "./invoice";
import { toInvoice } from "./invoiceStore";
import type { ProjectFacts } from "./projects";
import { stepStays } from "./stepStays";

/** From the Protokoll; a deleted step still has the title it had there. */
export async function loadStays(
  projects: readonly ProjectFacts[]
): Promise<StepStay[]> {
  await dbConnect();
  const entries = await AuditLog.find(
    { entityType: "submit", "changes.field": "currentStepId" },
    "submitId changes createdAt"
  )
    .sort({ createdAt: 1 })
    .lean<
      {
        submitId: unknown;
        changes: { field: string; before: unknown; after: unknown }[];
        createdAt: Date;
      }[]
    >();
  const moves = new Map<
    string,
    { day: string; before: string | null; after: string | null }[]
  >();
  const idOf = (value: unknown) =>
    isDocumentId(String(value ?? "")) ? String(value) : null;
  for (const { submitId, changes, createdAt } of entries) {
    const change = changes.find(({ field }) => field === "currentStepId");
    if (!change) continue;
    const key = String(submitId);
    moves.set(key, [
      ...(moves.get(key) ?? []),
      {
        day: todayInVienna(new Date(createdAt)),
        before: idOf(change.before),
        after: idOf(change.after),
      },
    ]);
  }
  const stays = projects.flatMap((project) =>
    stepStays(project, moves.get(project.submitId) ?? [])
  );
  const ids = Array.from(new Set(stays.map(({ stepId }) => stepId)));
  const [steps, deleted] = await Promise.all([
    Step.find({ _id: { $in: ids } }, "title").lean<
      { _id: unknown; title?: string }[]
    >(),
    AuditLog.find(
      { entityType: "step", action: "delete", entityId: { $in: ids } },
      "entityId label"
    ).lean<{ entityId: unknown; label?: string | null }[]>(),
  ]);
  const titles = new Map([
    ...deleted.map(({ entityId, label }) => [String(entityId), label] as const),
    ...steps.map(({ _id, title }) => [String(_id), title] as const),
  ]);
  return stays.flatMap(({ stepId, ...stay }) => {
    const step = titles.get(stepId)?.trim();
    return step ? [{ ...stay, step }] : [];
  });
}

/** Every invoice with a number that was given out in this time. */
export async function loadBilled({
  from,
  to,
}: EvaluationRange): Promise<BilledInvoice[]> {
  await dbConnect();
  const invoices = await InvoiceModel.find({
    issuedOn: { $gte: from, $lte: to },
    // Taken over from another program: it counted there.
    importId: null,
  })
    .sort({ issuedOn: 1 })
    .lean<InvoiceInterface[]>();
  return invoices.map(toInvoice).map((invoice) => ({
    submitId: invoice.submitId,
    name: invoiceName(invoice, say),
    day: invoice.issuedOn!,
    netCents: invoiceTotals(invoice.content).due.netCents,
  }));
}

export async function loadPaid({
  from,
  to,
}: EvaluationRange): Promise<PaidAmount[]> {
  await dbConnect();
  const payments = await Payment.find(
    { day: { $gte: from, $lte: to } },
    "submitId day cents"
  )
    .sort({ day: 1 })
    .lean<{ submitId: unknown; day: string; cents: number }[]>();
  return payments.map(({ submitId, day, cents }) => ({
    submitId: String(submitId),
    day,
    cents,
  }));
}

export async function loadTeamHours({
  from,
  to,
}: EvaluationRange): Promise<TeamHours[]> {
  await dbConnect();
  const [times, members, teams, planned] = await Promise.all([
    WorkTime.find(
      { day: { $gte: from, $lte: to } },
      "submitId day persons from to breakMinutes createdBy"
    ).lean<
      (Omit<WorkTimeInput, "names" | "note" | "km"> & {
        submitId: unknown;
        createdBy: string;
      })[]
    >(),
    listMembers(),
    Team.find({}, "name").lean<{ _id: unknown; name?: string }[]>(),
    TeamDayOccupancy.find(
      { dateKey: { $gte: from, $lte: to }, type: "booking" },
      "teamId dateKey inquiryId"
    ).lean<{ teamId: unknown; dateKey: string; inquiryId?: unknown }[]>(),
  ]);
  const teamOf = new Map(
    members.map(({ userId, montageTeamId }) => [userId, montageTeamId])
  );
  const names = new Map(
    teams.map(({ _id, name }) => [String(_id), name ?? "Team"])
  );
  const thatDay = new Map<string, Set<string>>();
  for (const { teamId, dateKey, inquiryId } of planned) {
    const key = `${inquiryId}|${dateKey}`;
    thatDay.set(key, (thatDay.get(key) ?? new Set()).add(String(teamId)));
  }
  return times.map((time) => {
    const submitId = String(time.submitId);
    const there = Array.from(thatDay.get(`${submitId}|${time.day}`) ?? []);
    const id =
      teamOf.get(String(time.createdBy)) ??
      // Two teams on one day: nobody can tell whose hours these are.
      (there.length === 1 ? there[0] : null);
    return {
      submitId,
      team: id ? { id, name: names.get(id) ?? "Team" } : null,
      day: time.day,
      hours: personHours(time),
    };
  });
}
