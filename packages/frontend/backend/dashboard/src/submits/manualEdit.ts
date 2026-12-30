/**
 * Changing an Anfrage entered by hand afterwards („Alle Angaben“ →
 * „Bearbeiten“) — pure, no database. The route is
 * api/dashboard/submits/[id]/manual.
 */
import type { MemberAccessShape } from "../auth/access";
import { normalizeEmailAddress } from "../auth/emailAddress";
import { extractSubmitFields } from "../scheduling/submitFields";
import { manualCustomerName, manualEntryOf } from "./manualSubmit";

/** What the form starts with; the project name has its own field above. */
export interface ManualContact {
  name: string;
  email: string;
  phone: string;
  address: string;
}

/** Uids of the same questions in the questionnaire. */
const ANSWER_UIDS: Record<string, keyof ManualContact> = {
  "submit-form-name": "name",
  "submit-form-email": "email",
  "submit-form-telephone": "phone",
  "submit-form-textarea-address": "address",
};

type Answers = Record<
  string,
  {
    form?: Record<
      string,
      { uid?: string; selected?: { inputValue?: unknown } | null }
    >;
  } | null
>;

const answersOf = (data: unknown): Answers =>
  data && typeof data === "object" && !(data instanceof Map)
    ? (data as Answers)
    : {};

/**
 * Name, phone and address as the dashboard shows them: an answer in the
 * questionnaire counts before what was typed in „Neue Anfrage“.
 */
export function manualFormValues(submit: {
  data?: unknown;
  manual?: unknown;
}): { firstName: string; lastName: string; phone: string; address: string } {
  const manual = manualEntryOf(submit);
  const answers: Partial<ManualContact> = {};
  for (const question of Object.values(answersOf(submit.data))) {
    for (const entry of Object.values(question?.form ?? {})) {
      const field = ANSWER_UIDS[entry?.uid ?? ""];
      const value = entry?.selected?.inputValue;
      if (field && typeof value === "string" && value.trim()) {
        answers[field] ??= value.trim();
      }
    }
  }
  const [first = "", ...rest] = (answers.name ?? "").split(/\s+/);
  const isSameName =
    !answers.name || answers.name === manualCustomerName(submit);
  return {
    firstName: isSameName
      ? (manual?.firstName ?? "")
      : rest.length
        ? first
        : "",
    lastName: isSameName ? (manual?.lastName ?? "") : rest.join(" ") || first,
    phone: answers.phone ?? manual?.phone ?? "",
    address: answers.address ?? manual?.address ?? "",
  };
}

/**
 * The questionnaire with the new contact data, where it has such an answer:
 * it would hide the change otherwise. Empty answers stay empty. Null if
 * nothing is to be changed.
 */
export function withContactAnswers(
  data: unknown,
  contact: ManualContact
): Record<string, unknown> | null {
  let isChanged = false;
  const next = Object.entries(answersOf(data)).map(([key, question]) => {
    if (!question?.form) return [key, question];
    const form = Object.entries(question.form).map(([formKey, entry]) => {
      const field = ANSWER_UIDS[entry?.uid ?? ""];
      const current = entry?.selected?.inputValue;
      if (!field || !current || current === contact[field]) {
        return [formKey, entry];
      }
      isChanged = true;
      return [
        formKey,
        {
          ...entry,
          selected: { ...entry.selected, inputValue: contact[field] },
        },
      ];
    });
    return [key, { ...question, form: Object.fromEntries(form) }];
  });
  return isChanged ? Object.fromEntries(next) : null;
}

/** Are these two addresses the same, however they are written? */
export const isSameEmail = (a: unknown, b: unknown): boolean =>
  (normalizeEmailAddress(a) ?? "") === (normalizeEmailAddress(b) ?? "");

/**
 * The members when the Anfrage gets another customer. Who has the old address
 * leaves; except who may hand out rights here: they work on the Anfrage, and
 * their address was only entered in place of the customer's.
 */
export function withoutOldCustomer<T extends MemberAccessShape>(
  members: readonly T[] | null | undefined,
  /** Users with the old address. */
  oldUserIds: readonly string[]
): { members: T[]; removedIds: string[]; staysMember: boolean } {
  const isOld = (member: T) => oldUserIds.includes(String(member.userUid));
  const staying = (members ?? []).filter(
    (member) => isOld(member) && !!member.rights?.includes("assignRights")
  );
  return {
    members: (members ?? []).filter(
      (member) => !isOld(member) || staying.includes(member)
    ),
    removedIds: oldUserIds.filter(
      (id) => !staying.some((member) => String(member.userUid) === id)
    ),
    staysMember: staying.length > 0,
  };
}

/**
 * The copy of the contact data a Montagetermin keeps. Without the fields it
 * cannot do without when they are empty now: the old ones stay.
 */
export function bookingContact(submit: unknown): Record<string, string> {
  const { customerName, address, phone, email } = extractSubmitFields(submit);
  return {
    ...(customerName ? { customerName } : {}),
    ...(address ? { address } : {}),
    phone,
    email,
  };
}
