/** Names for the ids in a process, in the company of the frame. Server only. */
import { personLabel } from "../auth/invitations";
import { valueText } from "../builder/customFields";
import type { FieldValue } from "../builder/customFields";
import { loadSetup } from "../builder/setupStore";
import User from "../db/models/user";
import { membersById } from "../platform/companyMembers";
import { isDocumentId } from "../platform/inputs";
import { loadTemplates } from "../templates/templateStore";
import type { Block, ProcessNames } from "./blocks";
import type { Process } from "./process";

/** Every `personId` in there, however deep. */
export function personIdsIn(value: unknown): string[] {
  const found = new Set<string>();
  const look = (entry: unknown): void => {
    if (Array.isArray(entry)) entry.forEach(look);
    else if (entry && typeof entry === "object") {
      for (const [key, inner] of Object.entries(entry)) {
        if (key === "personId" && isDocumentId(inner)) found.add(inner);
        else look(inner);
      }
    }
  };
  look(value);
  return Array.from(found);
}

export async function peopleNames(
  ids: readonly string[]
): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  // Nobody of another company, whatever id stands there.
  const members = await membersById([...ids]);
  const users = await User.find(
    { _id: { $in: ids.filter((id) => members.has(id)) } },
    "firstName lastName emailAddress"
  ).lean<
    {
      _id: unknown;
      firstName?: string;
      lastName?: string;
      emailAddress?: string;
    }[]
  >();
  return new Map(users.map((user) => [String(user._id), personLabel(user)]));
}

export async function namesFor(
  processes: readonly Pick<Process, "id" | "name">[],
  about: readonly (readonly Block[])[]
): Promise<ProcessNames> {
  const [people, { fields }, { services }, templates] = await Promise.all([
    peopleNames(personIdsIn(about)),
    loadSetup("customFields"),
    loadSetup("services"),
    loadTemplates(),
  ]);
  return {
    person: (id) => people.get(id),
    field: (id) => fields.find((field) => field.id === id)?.label,
    fieldValue: (id, value) => {
      const field = fields.find((entry) => entry.id === id);
      return field && valueText(field, value as FieldValue);
    },
    service: (key) => services.find((service) => service.key === key)?.name,
    template: (key) => templates.find((template) => template.key === key)?.name,
    process: (id) => processes.find((process) => process.id === id)?.name,
  };
}
