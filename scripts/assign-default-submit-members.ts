/**
 * One-off backfill: every existing Anfrage gets the members new ones get at
 * creation (see backend/dashboard/src/submits/defaultMembers.ts):
 *   - the company it goes to (SYNERGIE Montagen, office@synergie.cc) with
 *     read, write and "Rechte zuteilen",
 *   - the customer (the Anfrage's e-mail address) with read and write.
 * Existing members and rights stay; running it twice changes nothing.
 *
 * Mongo only (no Clerk): a person is the user with that e-mail address,
 * preferring one that belongs to an account. A customer without any user
 * gets a user without account, like an invitation creates one; their
 * account takes it over at sign-up (linkMemberEntries).
 *
 * Dry run by default (counts only, no addresses). To write:
 *   pnpm db:assign-default-members --apply
 */
import {
  connectedDatabaseName,
  dbConnect,
} from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  emailAddressRegex,
  normalizeEmailAddress,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  companyEmailsForSubmit,
  DefaultMemberUser,
  hasDefaultMembers,
  withDefaultMembers,
} from "@com.synergy/frontend-backend-dashboard/defaultMembers";
import type { MemberAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";

const apply = process.argv.includes("--apply");

type LeanUser = { _id: unknown; createdUserAuthId?: string | null };

/** Like findCustomerId: the account's user, else the newest one. */
async function findUser(email: string): Promise<DefaultMemberUser | null> {
  const users = await User.find(
    { emailAddress: emailAddressRegex(email) },
    "_id createdUserAuthId"
  )
    .sort({ _id: -1 })
    .limit(10)
    .lean<LeanUser[]>();
  const user = users.find((entry) => !!entry.createdUserAuthId) ?? users[0];
  return user
    ? { userUid: String(user._id), userAuthId: user.createdUserAuthId || null }
    : null;
}

async function main() {
  const mongoose = await dbConnect();
  console.log(`Database: ${connectedDatabaseName()}`);
  console.log(apply ? "Connected. Writing (--apply)." : "Connected. Dry run.");

  const companyCache = new Map<string, DefaultMemberUser | null>();
  const customerCache = new Map<string, DefaultMemberUser | null>();
  const counts = {
    submits: 0,
    unchanged: 0,
    updated: 0,
    withoutCustomerAddress: 0,
    customerUsersCreated: 0,
  };

  for (const email of companyEmailsForSubmit()) {
    const address = normalizeEmailAddress(email);
    const company = address ? await findUser(address) : null;
    if (!company) {
      console.error(
        "No user for the company address yet; sign in with it once, then run again."
      );
      await mongoose.disconnect();
      process.exit(1);
    }
    companyCache.set(email, company);
  }

  const submits = await Submit.find({}, "_id emailAddress members").lean<
    { _id: unknown; emailAddress?: string | null; members?: MemberAccessShape[] }[]
  >();

  for (const submit of submits) {
    counts.submits++;
    const companies = companyEmailsForSubmit(submit)
      .map((email) => companyCache.get(email))
      .filter((company): company is DefaultMemberUser => !!company);

    let customer: DefaultMemberUser | null = null;
    const address = normalizeEmailAddress(submit.emailAddress);
    if (!address) {
      counts.withoutCustomerAddress++;
    } else if (customerCache.has(address)) {
      customer = customerCache.get(address) ?? null;
    } else {
      customer = await findUser(address);
      if (!customer) {
        counts.customerUsersCreated++;
        if (apply) {
          const created = await User.create({
            status: "missing_requirements",
            emailAddress: address,
          });
          customer = { userUid: String(created._id), userAuthId: null };
        } else {
          // Placeholder so the dry run counts the Anfrage as updated.
          customer = { userUid: `new:${address}`, userAuthId: null };
        }
      }
      customerCache.set(address, customer);
    }

    const people = { customer, companies };
    if (hasDefaultMembers(submit.members, people)) {
      counts.unchanged++;
      continue;
    }
    counts.updated++;
    if (apply) {
      await Submit.updateOne(
        { _id: submit._id },
        { $set: { members: withDefaultMembers(submit.members, people, new Date()) } }
      );
    }
  }

  console.log(apply ? "Done:" : "Would change (dry run):", counts);
  await mongoose.disconnect();
}

// Only the operator, like everything from before there were companies.
runAsCompany(OPERATOR_ID, main).catch((err) => {
  console.error(err);
  process.exit(1);
});
