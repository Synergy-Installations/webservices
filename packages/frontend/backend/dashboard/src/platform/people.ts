/**
 * Which people a company may see when it looks for somebody: its members and
 * whoever takes part in one of its projects. A person has one account for all
 * companies, so the accounts themselves say nothing about that. Server only.
 *
 * Whoever knows the exact e-mail address finds the person anyway (an
 * invitation needs it); that is no list of people.
 */
import CompanyMember from "../db/models/companyMember";
import Submit from "../db/models/submit";
import { acrossCompanies, currentCompanyId } from "./companyContext";
import { listMembers } from "./companyMembers";
import { isDocumentId } from "./inputs";
import { isOperatorId } from "./tenant";

const ids = (values: readonly unknown[]): string[] =>
  Array.from(new Set(values.map(String).filter(isDocumentId)));

/**
 * Mongo filter for `User`. The operator also sees accounts that belong to
 * nobody yet (it looks after the platform and hands out the rights), but
 * nobody who only has to do with other companies.
 */
export async function ownPeopleFilter(): Promise<Record<string, unknown>> {
  const [members, participants] = await Promise.all([
    listMembers(),
    Submit.distinct("members.userUid"),
  ]);
  const own = ids([...members.map(({ userId }) => userId), ...participants]);
  if (!isOperatorId(currentCompanyId())) return { _id: { $in: own } };

  const others = await peopleOfOthers();
  const known = new Set(own);
  const hidden = others.filter((id) => !known.has(id));
  return hidden.length ? { _id: { $nin: hidden } } : {};
}

/** Only ids, and only to leave them out. */
const peopleOfOthers = async (): Promise<string[]> => {
  // Without the field: old, so it belongs to the operator.
  const notHere = { $nin: [currentCompanyId(), null] };
  const [members, participants] = await acrossCompanies("peopleOfOthers", () =>
    Promise.all([
      CompanyMember.distinct("userId", { tenantId: notHere, active: true }),
      Submit.distinct("members.userUid", { tenantId: notHere }),
    ])
  );
  return ids([...members, ...participants]);
};
