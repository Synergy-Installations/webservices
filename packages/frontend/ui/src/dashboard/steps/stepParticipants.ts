/**
 * Who is assigned to a step, for the small names in the step list. Names
 * come from the member list of the project (…/submits/[id]/members); who is
 * not in it (e.g. not visible to this user) is left out.
 */
export interface ParticipantPerson {
  _id: string;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
}

export interface StepParticipant {
  id: string;
  /** First name, else initials, else the first letter of the e-mail. */
  short: string;
  /** Full name or e-mail, for the tooltip. */
  full: string;
}

const clean = (value: string | null | undefined) => (value ?? "").trim();

export function stepParticipants(
  members: { userUid?: unknown }[] | null | undefined,
  people: ParticipantPerson[] | null | undefined
): StepParticipant[] {
  const byId = new Map((people ?? []).map((person) => [person._id, person]));
  const seen = new Set<string>();
  const result: StepParticipant[] = [];
  for (const member of members ?? []) {
    const id = member.userUid == null ? "" : String(member.userUid);
    const person = byId.get(id);
    if (!person || seen.has(id)) continue;
    seen.add(id);
    const first = clean(person.firstName);
    const last = clean(person.lastName);
    const email = clean(person.emailAddress);
    const full = [first, last].filter(Boolean).join(" ") || email || "?";
    const short =
      first ||
      (last ? last[0].toUpperCase() : "") ||
      (email ? email[0].toUpperCase() : "?");
    result.push({ id, short, full });
  }
  return result;
}
