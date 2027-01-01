/**
 * What a new Anfrage stores, whatever its source (Funnel, PV-Konfigurator,
 * entered by hand) — pure, no database. The server (api/dashboard/
 * _createSubmit.ts) resolves the people and saves it.
 */
import type { MemberAccessShape } from "../auth/access";
import type { StoredMember } from "../auth/submitInput";
import { addMemberRights } from "../auth/invitations";
import {
  companyContentMembers,
  type DefaultMemberUser,
  withDefaultMembers,
} from "./defaultMembers";
import type { ManualSubmitEntry } from "./manualSubmit";
import type { SubmitService } from "../services/ofProject";
import type { SubmitSource } from "./submitSources";

/** The own questionnaire an Anfrage was made with (forms/formStore.ts). */
export interface QuestionnaireRef {
  id: string;
  version: number;
  /** Shown as „Eingegangen über“, as it was called then. */
  name: string;
  /** Random number of the visit: sending twice makes one Anfrage. */
  visit: string;
}

export interface NewSubmitInput {
  source: SubmitSource;
  /** The questionnaire (see submitSources.ts). */
  data: unknown;
  emailAddress?: string | null;
  title?: string | null;
  /** Only for Anfragen entered by hand. */
  manual?: ManualSubmitEntry | null;
  /** Only for Anfragen from an own questionnaire. */
  questionnaire?: QuestionnaireRef | null;
  /** From `uploadsToKeep` (storage/uploadNoticeStore.ts), never as sent. */
  keptUploads?: readonly string[];
  /** „Leistungen“, if anything says which (services/ofNewSubmit.ts). */
  services?: readonly SubmitService[];
}

/** Whoever entered the Anfrage, with the rights they get in it. */
export interface NewSubmitCreator {
  userUid: string;
  userAuthId: string | null;
  rights: readonly string[];
}

export interface NewSubmitPeople {
  customer: DefaultMemberUser | null;
  companies: readonly DefaultMemberUser[];
}

const filled = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/**
 * The document of a new Anfrage: only these fields, never ids, status or
 * visibility. Members: the creator (if any), the companies, the customer.
 */
export function buildNewSubmit(
  input: NewSubmitInput,
  people: NewSubmitPeople,
  creator: NewSubmitCreator | null,
  now: Date
): Record<string, unknown> {
  const title = filled(input.title);
  const emailAddress = filled(input.emailAddress);
  const members: MemberAccessShape[] = creator
    ? (addMemberRights(
        [],
        {
          userUid: creator.userUid,
          userAuthId: creator.userAuthId,
          rights: [...creator.rights],
        },
        now
      ) as MemberAccessShape[])
    : [];
  return {
    source: input.source,
    data: input.data,
    ...(title ? { title } : {}),
    ...(emailAddress ? { emailAddress } : {}),
    ...(input.source === "manual" && input.manual
      ? { manual: input.manual }
      : {}),
    ...(input.source === "questionnaire" && input.questionnaire
      ? { questionnaire: input.questionnaire }
      : {}),
    ...(input.keptUploads?.length
      ? { keptUploads: [...input.keptUploads] }
      : {}),
    ...(input.services?.length
      ? { services: input.services.map(({ key, name }) => ({ key, name })) }
      : {}),
    members: withDefaultMembers(members, people, now),
  };
}

/**
 * The companies as members of the steps of the templates, without the
 * creator (who takes part with their own rights, added by the caller).
 */
export function companyStepMembers(
  companies: readonly DefaultMemberUser[],
  creator: Pick<NewSubmitCreator, "userUid"> | null,
  now: Date
): StoredMember[] {
  return companyContentMembers(companies, now).filter(
    (company) => company.userUid !== creator?.userUid
  );
}
