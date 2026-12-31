/**
 * The jobs the company of the frame does for others. The only place that
 * looks at assignments of other companies: always by its own id, or by the
 * confirmed e-mail addresses of the admin who asks. What it finds decides in
 * which company the rest runs, never what somebody sent. Server only.
 */
import { Types } from "mongoose";
import type { AccessContext } from "../auth/access";
import GuestAssignment from "../db/models/guestAssignment";
import { dbConnect } from "../db/utils/mongodb";
import { findCompany } from "../platform/companies";
import {
  acrossCompanies,
  currentCompanyId,
  isConfined,
  runAsCompany,
} from "../platform/companyContext";
import { isFeatureOn } from "../platform/featureStore";
import { isDocumentId } from "../platform/inputs";
import { setPeople, type StoredAssignment } from "./assignmentStore";
import type { AssignmentState } from "./guestRules";

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/** What `filter` says is made in the frame, the looking up is across. */
async function lookUp<T>(
  filter: Record<string, unknown>,
  find: (filter: Record<string, unknown>) => Promise<T>
): Promise<T> {
  await dbConnect();
  return acrossCompanies("guestAssignments", () => find(filter));
}

/** Of this company, or offered to one of these addresses and not taken up. */
const isOurs = (emailAddresses: readonly string[]) => ({
  kind: "job",
  $or: [
    { guestCompanyId: currentCompanyId() },
    ...(emailAddresses.length ? [offeredTo(emailAddresses)] : []),
  ],
  // Nobody is a guest at home.
  tenantId: { $ne: currentCompanyId() },
});

/** Under the own domain of a company there is nothing of other companies. */
const isHidden = isConfined;

export async function jobsOfCompany(
  /** Confirmed ones of the admin; empty for everybody else. */
  emailAddresses: readonly string[],
  states?: readonly AssignmentState[]
): Promise<StoredAssignment[]> {
  if (isHidden()) return [];
  return lookUp(
    {
      ...isOurs(emailAddresses),
      ...(states ? { state: { $in: states } } : {}),
    },
    (filter) =>
      GuestAssignment.find(filter).sort({ from: 1 }).lean<StoredAssignment[]>()
  );
}

const offeredTo = (emailAddresses: readonly string[]) => ({
  kind: "job",
  guestCompanyId: null,
  state: "offered",
  emailAddress: {
    $in: emailAddresses.map((address) => address.toLowerCase()),
  },
});

/** For somebody without a company: did anybody offer them something? */
export async function isAskedByMail(
  emailAddresses: readonly string[]
): Promise<boolean> {
  if (isHidden() || !emailAddresses.length) return false;
  return !!(await lookUp(offeredTo(emailAddresses), async (filter) =>
    GuestAssignment.exists(filter)
  ));
}

/** Is there anything to show in the menu? */
export async function hasJobs(
  emailAddresses: readonly string[]
): Promise<boolean> {
  if (isHidden()) return false;
  return !!(await lookUp(isOurs(emailAddresses), async (filter) =>
    GuestAssignment.exists(filter)
  ));
}

/** One of them, else null: as if it were not there. */
export async function findJob(
  jobId: string,
  emailAddresses: readonly string[]
): Promise<StoredAssignment | null> {
  if (isHidden() || !isDocumentId(jobId)) return null;
  return lookUp({ _id: jobId, ...isOurs(emailAddresses) }, async (filter) =>
    GuestAssignment.findOne(filter).lean<StoredAssignment>()
  );
}

/** Projects in which this company is the customer, the newest first. */
export async function projectsAsCustomer(
  jobId?: string
): Promise<StoredAssignment[]> {
  if (isHidden() || (jobId && !isDocumentId(jobId))) return [];
  return lookUp(
    {
      kind: "customer",
      state: "accepted",
      guestCompanyId: currentCompanyId(),
      ...(jobId ? { _id: jobId } : {}),
    },
    (filter) =>
      GuestAssignment.find(filter)
        .sort({ acceptedAt: -1 })
        .lean<StoredAssignment[]>()
  );
}

/**
 * Does something with a job in the company whose project it is. The filter
 * holds the job to the guest company, whatever happened since it was found.
 */
export function atOwner<T>(
  job: Pick<StoredAssignment, "_id" | "tenantId" | "guestCompanyId">,
  work: (filter: Record<string, unknown>) => Promise<T>
): Promise<T> {
  const filter = { _id: job._id, guestCompanyId: job.guestCompanyId };
  return runAsCompany(job.tenantId, () => work(filter));
}

/** Can the owner still give jobs away? Ending one works in any case. */
export const isOwnerReady = (
  job: Pick<StoredAssignment, "tenantId">
): Promise<boolean> =>
  runAsCompany(job.tenantId, async () => {
    const owner = await findCompany(job.tenantId);
    return owner?.state === "active" && (await isFeatureOn("guestCompanies"));
  });

/**
 * Somebody left the company of the frame: also out of every project of
 * others they only were in for it, at once. How many it was.
 */
export async function leaveJobs(userId: string, actor: Actor): Promise<number> {
  const jobs = await lookUp(
    {
      guestCompanyId: currentCompanyId(),
      state: "accepted",
      "people.userId": new Types.ObjectId(userId),
    },
    (filter) => GuestAssignment.find(filter).lean<StoredAssignment[]>()
  );
  for (const job of jobs) {
    const stays = job.people
      .map((person) => String(person.userId))
      .filter((id) => id !== userId);
    await atOwner(job, (filter) => setPeople(filter, stays, actor));
  }
  return jobs.length;
}
