/** Who can be given something to do in a project. Server only. */
import {
  canReadSubmit,
  deriveAccess,
  isOfficeStaff,
  type SubmitAccessShape,
} from "../auth/access";
import { personLabel } from "../auth/invitations";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { findCompany } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { listMembers } from "../platform/companyMembers";
import { findCustomerId } from "../portal/customerAccount";

export interface ProjectPerson {
  userId: string;
  name: string;
  isOffice: boolean;
}

/** People of the company who may open this project; never the customer. */
export async function peopleOfProject(
  submitId: string
): Promise<ProjectPerson[]> {
  const [submit, members, company] = await Promise.all([
    Submit.findById(
      submitId,
      "emailAddress members visibility"
    ).lean<SubmitAccessShape>(),
    listMembers(),
    findCompany(currentCompanyId()),
  ]);
  if (!submit || !company) return [];
  const customerId = await findCustomerId(submit.emailAddress);
  const readers: { userId: string; isOffice: boolean }[] = [];
  for (const member of members) {
    if (member.userId === customerId) continue;
    const ctx = deriveAccess({
      // Nobody is a member by an empty id.
      userId: "",
      dbUserId: member.userId,
      accessRights: member.accessRights,
      montageTeamId: member.montageTeamId,
      company,
    });
    if (await canReadSubmit(ctx, submit, async () => [])) {
      readers.push({ userId: member.userId, isOffice: isOfficeStaff(ctx) });
    }
  }
  const users = await User.find(
    { _id: { $in: readers.map(({ userId }) => userId) } },
    "firstName lastName emailAddress"
  ).lean<{ _id: unknown; firstName?: string; lastName?: string }[]>();
  const names = new Map(
    users.map((user) => [String(user._id), personLabel(user as never)])
  );
  return readers.map((reader) => ({
    ...reader,
    name: names.get(reader.userId) ?? "",
  }));
}

export const mayTakePart = async (
  userId: string,
  submitId: string
): Promise<boolean> =>
  (await peopleOfProject(submitId)).some((person) => person.userId === userId);
