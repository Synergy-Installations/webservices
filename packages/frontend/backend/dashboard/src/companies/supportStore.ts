/**
 * „Zugang für Hilfe“ in the database: letting the operator in, ending it and
 * noting every visit. Server only; in the company of the frame, except for
 * `companiesLettingIn`.
 */
import SupportAccess, {
  type SupportAccessInterface,
} from "../db/models/supportAccess";
import { dbConnect } from "../db/utils/mongodb";
import { acrossCompanies, currentCompanyId } from "../platform/companyContext";
import { isFeatureOn } from "../platform/featureStore";
import { isOperatorId } from "../platform/tenant";
import {
  type SupportGrant,
  type SupportLevel,
  VISIT_PAUSE_MS,
} from "./supportRules";

/** A running access, for whoever comes with it. */
export interface RunningSupport extends SupportGrant {
  id: string;
}

const running = (now: Date) => ({ endedAt: null, until: { $gt: now } });

const toRunning = (doc: SupportAccessInterface): RunningSupport => ({
  id: String(doc._id),
  level: doc.level,
  until: new Date(doc.until).toISOString(),
});

/** The access that counts right now in this company; null if there is none. */
export async function runningSupport(
  now = new Date()
): Promise<RunningSupport | null> {
  if (isOperatorId(currentCompanyId())) return null;
  if (!(await isFeatureOn("supportAccess"))) return null;
  await dbConnect();
  const doc = await SupportAccess.findOne(running(now), "level until")
    .sort({ createdAt: -1 })
    .lean<SupportAccessInterface>();
  return doc && toRunning(doc);
}

/**
 * Every company that lets the operator in right now. Only for admins of the
 * operator; whoever asks checks that and the switch.
 */
export async function companiesLettingIn(
  now = new Date()
): Promise<Map<string, RunningSupport>> {
  await dbConnect();
  const docs = await acrossCompanies("supportAccess", () =>
    SupportAccess.find(running(now), "tenantId level until")
      .sort({ createdAt: 1 })
      .lean<SupportAccessInterface[]>()
  );
  return new Map(docs.map((doc) => [doc.tenantId, toRunning(doc)]));
}

/** Another one ends the one before. */
export async function grantSupport(
  { level, until }: { level: SupportLevel; until: Date },
  grantedBy: string,
  now = new Date()
): Promise<RunningSupport> {
  await endSupport(now);
  const doc = await SupportAccess.create({ level, until, grantedBy });
  return toRunning(doc);
}

/** False if none was running. */
export async function endSupport(now = new Date()): Promise<boolean> {
  await dbConnect();
  const { modifiedCount } = await SupportAccess.updateMany(running(now), {
    $set: { endedAt: now },
  });
  return modifiedCount > 0;
}

/** What was granted lately, the newest first. */
export async function listSupport(
  limit = 10
): Promise<SupportAccessInterface[]> {
  await dbConnect();
  return SupportAccess.find({}, "level until endedAt grantedBy createdAt")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean<SupportAccessInterface[]>();
}

/**
 * Is this visit worth a line in the protocol? Once for each person and
 * area, and again after a pause; of two requests at once only one is told
 * so.
 */
export async function isNewVisit(
  supportId: string,
  dbUserId: string,
  /** An area or the id of a project; letters, digits, „-“. */
  key: string,
  now = new Date()
): Promise<boolean> {
  const field = `visits.${dbUserId}:${key.replace(/[^\w-]/g, "")}`;
  const { modifiedCount } = await SupportAccess.updateOne(
    {
      _id: supportId,
      [field]: { $not: { $gt: new Date(now.getTime() - VISIT_PAUSE_MS) } },
    },
    { $set: { [field]: now } }
  );
  return modifiedCount > 0;
}
