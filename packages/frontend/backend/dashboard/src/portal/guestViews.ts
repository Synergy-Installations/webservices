/**
 * Assignments as each side gets to see them. What the other side may not
 * know is left out here, so that no route has to think of it. Server only.
 */
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "../auth/invitations";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { findCompany } from "../platform/companies";
import { runAsCompany } from "../platform/companyContext";
import type { StoredAssignment } from "./assignmentStore";
import { visibleQualifications } from "./crewStore";
import type {
  AssignmentLevel,
  AssignmentSide,
  AssignmentState,
  QualificationKind,
} from "./guestRules";
import { invoicesOfJob, mayBeBilled, takesInvoices } from "./settlementStore";
import type { Validity } from "./qualifications";
import { say } from "../language/serverLanguage";

export interface AssignmentNote {
  side: AssignmentSide;
  text: string;
  at: string;
}

interface AssignmentBase {
  id: string;
  scope: string;
  from: string;
  to: string;
  level: AssignmentLevel;
  state: AssignmentState;
  notes: AssignmentNote[];
  requirements: { kind: QualificationKind; state: Validity | null }[];
  /** Null without one, and for whoever may not see prices. */
  amountCents: number | null;
  acceptedAt: string | null;
  endedAt: string | null;
  endedBy: AssignmentSide | null;
}

export interface OwnerAssignment extends AssignmentBase {
  /** Does a job here, or is the customer of the project. */
  kind: "job" | "customer";
  /** Null until the company took the offer up. */
  company: { id: string; name: string } | null;
  emailAddress: string;
  people: { id: string; name: string }[];
  /** Of a customer, for the papers. */
  projectNumber?: string;
  costCentre?: string;
}

export interface GuestJob extends AssignmentBase {
  owner: { id: string; name: string };
  /** Not taken up by any company yet. */
  isUnclaimed: boolean;
  people: string[];
  /** Taken out by the owner; cannot be sent there again. */
  keptOut: string[];
  /** The other company takes the invoice here, or did before. */
  isBillable: boolean;
  /** Only while the job runs. */
  project: { id: string; title: string } | null;
}

const iso = (date: Date | null | undefined) =>
  date ? new Date(date).toISOString() : null;

const base = (
  job: StoredAssignment,
  states: { kind: QualificationKind; state: Validity }[] | null,
  seesAmount: boolean
): AssignmentBase => ({
  id: String(job._id),
  scope: job.scope,
  from: job.from,
  to: job.to,
  level: job.level,
  state: job.state,
  // Not who wrote it: the companies talk to each other.
  notes: job.notes.map(({ side, text, at }) => ({ side, text, at: iso(at)! })),
  requirements: job.requirements.map((kind) => ({
    kind,
    state: states?.find((entry) => entry.kind === kind)?.state ?? null,
  })),
  amountCents: seesAmount ? (job.amountCents ?? null) : null,
  acceptedAt: iso(job.acceptedAt),
  endedAt: iso(job.endedAt),
  endedBy: job.endedBy ?? null,
});

/** For the office of the company whose project it is. */
export async function ownerViews(
  jobs: readonly StoredAssignment[],
  seesAmount: boolean
): Promise<OwnerAssignment[]> {
  const ids = jobs.flatMap(({ people }) => people.map(({ userId }) => userId));
  const users = ids.length
    ? await User.find(
        { _id: { $in: ids } },
        "firstName lastName emailAddress"
      ).lean<{ _id: unknown }[]>()
    : [];
  const names = new Map(
    users.map((user) => [String(user._id), personLabel(user as never)])
  );
  return Promise.all(
    jobs.map(async (job) => {
      // An offer says nothing about whose address it is.
      const isKnown = !!job.guestCompanyId && !!job.acceptedAt;
      const guest = job.guestCompanyId
        ? await findCompany(job.guestCompanyId)
        : null;
      const states =
        isKnown && job.state === "accepted"
          ? await runAsCompany(job.guestCompanyId!, () =>
              visibleQualifications(job.requirements)
            )
          : null;
      return {
        ...base(job, states, seesAmount),
        kind: job.kind,
        ...(job.kind === "customer"
          ? { projectNumber: job.projectNumber, costCentre: job.costCentre }
          : {}),
        company: guest ? { id: guest.id, name: guest.name } : null,
        emailAddress: job.emailAddress,
        people: job.people.map(({ userId }) => ({
          id: String(userId),
          name: names.get(String(userId)) || say("Ohne Namen"),
        })),
      };
    })
  );
}

/** For the admins of the guest company; in the frame of that company. */
export async function guestViews(
  jobs: readonly StoredAssignment[]
): Promise<GuestJob[]> {
  const kinds = Array.from(
    new Set(jobs.flatMap(({ requirements }) => requirements))
  );
  const states = await visibleQualifications(kinds);
  return Promise.all(
    jobs.map(async (job) => {
      const owner = await findCompany(job.tenantId);
      return {
        ...base(job, states, true),
        owner: { id: job.tenantId, name: owner?.name ?? "" },
        isUnclaimed: !job.guestCompanyId,
        people: job.people.map(({ userId }) => String(userId)),
        keptOut: job.keptOut.map(String),
        isBillable:
          mayBeBilled(job) &&
          ((await takesInvoices(job)) || (await invoicesOfJob(job)).length > 0),
        project:
          job.state === "accepted"
            ? {
                id: String(job.submitId),
                title: await runAsCompany(job.tenantId, () =>
                  titleOf(job.submitId)
                ),
              }
            : null,
      };
    })
  );
}

const titleOf = async (submitId: unknown): Promise<string> => {
  const submit = await Submit.findById(submitId, SUBMIT_HEADING_FIELDS).lean<{
    _id: unknown;
  }>();
  return submit ? submitHeading(submit as never) : say("Projekt");
};
