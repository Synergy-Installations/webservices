/**
 * The customer of a project is a company: its people read along and agree
 * for it. Runs in the company whose project it is. Server only.
 *
 * The person whose confirmed address the project has takes it into their
 * company; as soon as the project gets another address, that is over.
 */
import mongoose, { type Model, Types } from "mongoose";
import type { AccessContext } from "../auth/access";
import { normalizeEmailAddress } from "../auth/emailAddress";
import Chat from "../db/models/chat";
import GuestAssignment from "../db/models/guestAssignment";
import Step from "../db/models/step";
import Vault from "../db/models/vault";
import { dbConnect } from "../db/utils/mongodb";
import { runAsCompany } from "../platform/companyContext";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import {
  endJob,
  findAssignment,
  GuestProblem,
  recordAssignment,
  setPeople,
  type StoredAssignment,
} from "./assignmentStore";

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

const running = (submitId: string) => ({
  submitId,
  kind: "customer",
  state: "accepted",
});

export const customerCompanyOf = (
  submitId: string
): Promise<StoredAssignment | null> => findAssignment(running(submitId));

/** From now on the project belongs to this company as its customer. */
export async function becomeCustomer(
  submitId: string,
  { companyId, emailAddress }: { companyId: string; emailAddress: string },
  actor: Actor
): Promise<StoredAssignment> {
  await dbConnect();
  if (await customerCompanyOf(submitId)) throw new GuestProblem("HAS_CUSTOMER");
  const today = todayInVienna();
  try {
    const made = await GuestAssignment.create({
      submitId,
      kind: "customer",
      guestCompanyId: companyId,
      emailAddress: normalizeEmailAddress(emailAddress) ?? emailAddress,
      scope: "Kunde",
      from: today,
      to: today,
      level: "read",
      state: "accepted",
      acceptedAt: new Date(),
      createdBy: actor.dbUserId,
    });
    await recordAssignment(made, actor, "create", [
      { key: "Kunde ist eine Firma", before: null, after: "ja" },
    ]);
    return made.toObject() as StoredAssignment;
  } catch (error) {
    // Two at the same moment.
    if ((error as { code?: unknown } | null)?.code === 11000) {
      throw new GuestProblem("HAS_CUSTOMER");
    }
    throw error;
  }
}

/**
 * What the office added for the customer meanwhile is there for the people
 * of their company as well.
 */
export async function keepUpWithCustomer(
  submitId: string,
  customerId: string | null,
  actor: Actor
): Promise<void> {
  if (!customerId) return;
  const [leader, own] = [customerId, actor.dbUserId].map(
    (id) => new Types.ObjectId(id)
  );
  const missing = {
    submitId,
    $and: [{ "members.userUid": leader }, { "members.userUid": { $ne: own } }],
  };
  const found = await Promise.all(
    [Step, Chat, Vault].map((model) => (model as Model<any>).exists(missing))
  );
  if (!found.some(Boolean)) return;
  const link = await customerCompanyOf(submitId);
  if (!link) return;
  await setPeople(
    { _id: link._id },
    link.people.map(({ userId }) => String(userId)),
    actor,
    customerId
  );
}

/** The project got another customer: the company of the old one is out. */
export async function settleCustomerCompany(
  submitId: string,
  emailAddress: string | null | undefined,
  actor: Actor
): Promise<void> {
  const link = await customerCompanyOf(submitId);
  if (!link || link.emailAddress === normalizeEmailAddress(emailAddress)) {
    return;
  }
  await endJob({ _id: link._id }, "owner", actor);
}

/** Do people of this company agree in twos from this amount on? */
export const needsTwoPeople = (
  /** Null: the customer does not know the amount. */
  cents: number | null
): Promise<boolean> =>
  isFeatureOn("businessCustomers").then(async (isOn) => {
    if (!isOn) return false;
    const { twoFromEuros } = await featureConfig("businessCustomers");
    return twoFromEuros > 0 && (cents === null || cents >= twoFromEuros * 100);
  });

export const offerRef = (offerId: string, version: number): string =>
  `offer:${offerId}:${version}`;
/** Taken back and shown again is something new to agree to. */
export const extraRef = (service: {
  _id: string;
  sharedAt: Date | string | null;
}): string =>
  `extra:${service._id}:${service.sharedAt ? new Date(service.sharedAt).getTime() : ""}`;

export interface ApprovalState {
  needsSecond: boolean;
  /** The first yes is from whoever asks. */
  isMine: boolean;
}

/** Who agreed to this and still belongs to it. */
const approvalsOf = (
  link: Pick<StoredAssignment, "approvals" | "people" | "createdBy">,
  ref: string
) => {
  const there = new Set(
    [link.createdBy, ...link.people.map(({ userId }) => userId)].map(String)
  );
  return (link.approvals ?? []).filter(
    (entry) => entry.ref === ref && there.has(String(entry.byUserId))
  );
};

/** Who agreed so far, for the page of the customer. */
export function approvalState(
  link: StoredAssignment | null,
  ref: string,
  dbUserId: string
): ApprovalState {
  const given = link ? approvalsOf(link, ref) : [];
  return {
    needsSecond: given.length > 0,
    isMine: given.some(({ byUserId }) => String(byUserId) === dbUserId),
  };
}

/**
 * Somebody of the customer says yes. True: that is enough. False: noted, a
 * second person has to agree. For a customer without a company one always is.
 */
export async function agree(
  submitId: string,
  { ref, cents, name }: { ref: string; cents: number | null; name: string },
  actor: Actor
): Promise<boolean> {
  const link = await customerCompanyOf(submitId);
  if (!link?.guestCompanyId) return true;
  if (!(await runAsCompany(link.guestCompanyId, () => needsTwoPeople(cents)))) {
    return true;
  }
  const session = await mongoose.startSession();
  try {
    let others = 0;
    await session.withTransaction(async () => {
      const now = await GuestAssignment.findOne(running(submitId))
        .session(session)
        .lean<StoredAssignment>();
      if (!now) throw new GuestProblem("ENDED");
      const given = approvalsOf(now, ref);
      const isMine = ({ byUserId }: { byUserId: unknown }) =>
        String(byUserId) === actor.dbUserId;
      others = given.filter((entry) => !isMine(entry)).length;
      if (given.some(isMine)) return;
      await GuestAssignment.updateOne(
        { _id: now._id },
        {
          $set: {
            approvals: [
              ...(now.approvals ?? []),
              {
                ref,
                byUserId: new Types.ObjectId(actor.dbUserId),
                name,
                at: new Date(),
              },
            ],
          },
        },
        { session }
      );
    });
    await recordAssignment(link, actor, "update", [
      {
        key: others ? "Zweite Freigabe" : "Erste Freigabe",
        before: null,
        after: name,
      },
    ]);
    return others > 0;
  } finally {
    await session.endSession();
  }
}

/** Somebody said no: a yes from before does not count for later. */
export async function forgetApprovals(
  submitId: string,
  ref: string
): Promise<void> {
  const link = await customerCompanyOf(submitId);
  if (!link?.approvals?.some((entry) => entry.ref === ref)) return;
  await GuestAssignment.updateOne(
    { _id: link._id },
    {
      $set: {
        approvals: link.approvals.filter((entry) => entry.ref !== ref),
      },
    }
  );
}
