/**
 * Names for the ids in the data of a company, for „Daten mitnehmen“. Only
 * people the company knows anyway: its members, and who takes part in one of
 * its projects. An id of anybody else stays without a name, wherever it is
 * written. Server only, in the frame of the company.
 */
import { personLabel, submitHeading } from "../auth/invitations";
import CompanyMember from "../db/models/companyMember";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { currentCompanyId } from "../platform/companyContext";
import { listMembers } from "../platform/companyMembers";
import { isDocumentId } from "../platform/inputs";
import { isOperatorId } from "../platform/tenant";
import type { Names } from "./dataExport";

interface Person {
  _id: unknown;
  firstName?: string;
  lastName?: string;
  emailAddress?: string;
  phoneNumber?: string;
  createdUserAuthId?: string | null;
}
const PERSON = "firstName lastName emailAddress phoneNumber createdUserAuthId";

/** Everybody who belongs to the company, with address and rights. */
export async function memberRecords(): Promise<Record<string, unknown>[]> {
  const [members, former] = await Promise.all([
    listMembers(),
    isOperatorId(currentCompanyId())
      ? []
      : CompanyMember.find({ active: false }, "userId createdAt").lean<
          { userId: unknown; createdAt?: Date }[]
        >(),
  ]);
  const users = await findPeople([
    ...members.map(({ userId }) => userId),
    ...former.map(({ userId }) => String(userId)),
  ]);
  const record = (userId: string, isActive: boolean, rights: string[]) => {
    const user = users.get(userId);
    return {
      userId,
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      // Who left is only a name in what they wrote.
      ...(isActive
        ? {
            emailAddress: user?.emailAddress ?? "",
            phoneNumber: user?.phoneNumber ?? "",
          }
        : {}),
      active: isActive,
      accessRights: rights,
    };
  };
  return [
    ...members.map(({ userId, accessRights }) =>
      record(userId, true, accessRights)
    ),
    ...former.map(({ userId }) => record(String(userId), false, [])),
  ];
}

async function findPeople(ids: string[]): Promise<Map<string, Person>> {
  const found = new Map<string, Person>();
  const wanted = Array.from(new Set(ids.filter(isDocumentId)));
  for (let at = 0; at < wanted.length; at += 1000) {
    const users = await User.find(
      { _id: { $in: wanted.slice(at, at + 1000) } },
      PERSON
    ).lean<Person[]>();
    for (const user of users) found.set(String(user._id), user);
  }
  return found;
}

/** The names of the people the company knows, by both of their ids. */
export async function peopleNames(): Promise<Map<string, string>> {
  const [members, inProjects] = await Promise.all([
    memberRecords(),
    Submit.distinct("members.userUid", {}),
  ]);
  const people = await findPeople(
    [...members.map(({ userId }) => userId), ...(inProjects as unknown[])].map(
      String
    )
  );
  const names = new Map<string, string>();
  for (const [id, person] of Array.from(people)) {
    const name = personLabel(person);
    if (!name) continue;
    names.set(id, name);
    if (person.createdUserAuthId) names.set(person.createdUserAuthId, name);
  }
  return names;
}

type Project = { _id?: unknown } & Parameters<typeof submitHeading>[0];

/** Titles of projects of this company, read when they are needed. */
export class ProjectNames {
  private names = new Map<string, string>();

  async learn(ids: readonly unknown[]): Promise<void> {
    const wanted = Array.from(new Set(ids.map(String))).filter(
      (id) => isDocumentId(id) && !this.names.has(id)
    );
    for (let at = 0; at < wanted.length; at += 100) {
      const some = wanted.slice(at, at + 100);
      const projects = await Submit.find(
        { _id: { $in: some } },
        "title data manual"
      ).lean<Project[]>();
      for (const id of some) this.names.set(id, "");
      for (const project of projects) this.add(project);
    }
  }

  add(project: Project): void {
    this.names.set(String(project._id), submitHeading(project));
  }

  get = (id: string): string => this.names.get(id) ?? "";

  /** What was learned, for the ids in a text. */
  known = (ids: readonly unknown[]): Record<string, string> =>
    Object.fromEntries(
      Array.from(new Set(ids.map(String))).flatMap((id) =>
        this.names.get(id) ? [[id, this.names.get(id)!]] : []
      )
    );
}

export const namesFor = (
  people: ReadonlyMap<string, string>,
  projects: ProjectNames
): Names => ({
  person: (id) => people.get(id) ?? "Person außerhalb der Firma",
  project: (id) => projects.get(id) || "Projekt gelöscht oder nicht Ihres",
});
