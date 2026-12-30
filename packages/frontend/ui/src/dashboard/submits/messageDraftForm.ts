/**
 * „Nachricht einfügen“ in „Neue Anfrage“: puts what Claude read in a message
 * into the form — pure, so it can be tested without React.
 */
import {
  MANUAL_SUBMIT_SOURCES,
  ManualSubmitSource,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import {
  emailAddressesIn,
  MessageDraft,
} from "@com.synergy/frontend-backend-dashboard/messageDraft";

/** The fields of „Neue Anfrage“. */
export interface NewSubmitFormState {
  title: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  services: string[];
  note: string;
  source: ManualSubmitSource;
  inviteCustomer: boolean;
}

export const EMPTY_FORM: NewSubmitFormState = {
  title: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  address: "",
  services: [],
  note: "",
  source: MANUAL_SUBMIT_SOURCES[0],
  inviteCustomer: false,
};

type DraftKey = Exclude<keyof MessageDraft, "source">;

/** The fields as the office sees them: first and last name are one. */
const PARTS: readonly { label: string; keys: readonly DraftKey[] }[] = [
  { label: "Name", keys: ["firstName", "lastName"] },
  { label: "Projektname", keys: ["title"] },
  { label: "E-Mail", keys: ["email"] },
  { label: "Telefon", keys: ["phone"] },
  { label: "Adresse", keys: ["address"] },
  { label: "Leistungen", keys: ["services"] },
  { label: "Notiz", keys: ["note"] },
];

/** The value of a part, to compare; "" if it is empty. */
const valueOf = (
  values: Pick<MessageDraft, DraftKey>,
  keys: readonly DraftKey[]
): string =>
  keys
    .map((key) => String(values[key]))
    .join("\n")
    .trim()
    .toLowerCase();

export interface FilledForm {
  form: NewSubmitFormState;
  /** Labels of the fields that hold what the message says. */
  filled: string[];
  /** Empty: not found in the message. */
  missing: string[];
  /** The office had typed something else; that stays. */
  kept: string[];
}

/**
 * Puts a draft into the form. What the office typed stays: a field gets a
 * new value only while it is empty or still holds what the last draft put
 * there. Such a field becomes empty again if the new message does not say
 * it, so two messages never mix. With another e-mail address „Kunden
 * einladen“ has to be ticked again.
 */
export function fillForm(
  form: NewSubmitFormState,
  draft: MessageDraft,
  lastDraft: MessageDraft | null
): FilledForm {
  const next = { ...form };
  const filled: string[] = [];
  const missing: string[] = [];
  const kept: string[] = [];

  for (const { label, keys } of PARTS) {
    const current = valueOf(form, keys);
    const read = valueOf(draft, keys);
    const typed =
      !!current && !(lastDraft && current === valueOf(lastDraft, keys));
    if (!typed) {
      for (const key of keys) Object.assign(next, { [key]: draft[key] });
      (read ? filled : missing).push(label);
    } else if (read) {
      (read === current ? filled : kept).push(label);
    }
  }
  if (form.source === EMPTY_FORM.source || form.source === lastDraft?.source) {
    next.source = draft.source ?? EMPTY_FORM.source;
  }
  if (next.email !== form.email) next.inviteCustomer = false;

  return { form: next, filled, missing, kept };
}

const listed = (labels: readonly string[]): string =>
  labels.length > 1
    ? `${labels.slice(0, -1).join(", ")} und ${labels[labels.length - 1]}`
    : labels.join("");

/** What the office should know after „Formular ausfüllen“, line by line. */
export function filledFormNotes(
  { filled, missing, kept }: FilledForm,
  message: string
): string[] {
  const notes: string[] = [];
  if (filled.length) {
    notes.push(`Ausgefüllt: ${listed(filled)}. Bitte alles prüfen.`);
    if (missing.length) {
      notes.push(`Nicht gefunden: ${listed(missing)}.`);
    }
  } else if (!kept.length) {
    notes.push("In der Nachricht steht nichts für das Formular.");
  }
  if (kept.length) {
    notes.push(`Nicht geändert, weil schon ausgefüllt: ${listed(kept)}.`);
  }
  if (emailAddressesIn(message).length > 1) {
    notes.push(
      "In der Nachricht stehen mehrere E-Mail-Adressen. Bitte prüfen, ob die des Kunden eingetragen ist."
    );
  }
  return notes;
}

/** Message for a failed „Formular ausfüllen“ (RTK Query error). */
export function messageDraftErrorText(error: unknown): string {
  const { status, data } = (error ?? {}) as {
    status?: unknown;
    data?: { error?: unknown } | null;
  };
  // The answers of the route with a text for the office.
  return [400, 403, 422, 503].includes(status as number) &&
    typeof data?.error === "string"
    ? data.error
    : "Die Nachricht konnte nicht ausgelesen werden. Bitte noch einmal versuchen oder das Formular von Hand ausfüllen.";
}
