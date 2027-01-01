/**
 * The first page of a project for its customer: where it stands, what comes
 * next, what is needed from them. Each part is a switch of the company
 * („Startseite für Kunden“); what is off is not sent at all. Pure.
 */
import type { FeatureConfig } from "../platform/features";
import { STEP_PHASES, type StepText } from "../templates/stepTexts";

export interface CustomerNeed {
  kind: "step" | "offer" | "extra" | "messages" | "approval";
  text: string;
  /** Below the project; null if there is nothing to open. */
  path: string | null;
}

export interface CustomerView {
  /** Somebody of the office looks at what the customer sees. */
  isPreview: boolean;
  state?: {
    title: string;
    text: string;
    phase: number | null;
    phases: readonly string[];
    isDone: boolean;
    /** What the project is about, by name; missing: not chosen. */
    services?: string[];
  };
  /** Null: nothing is planned after this. */
  next?: string | null;
  needs?: CustomerNeed[];
  appointment?: { from: string; to: string; isReserved: boolean } | null;
  contact?: {
    /** Who looks after the project. */
    person: string;
    company: string;
    phone: string;
    email: string;
  };
  documents?: { id: string; title: string }[];
  messages?: { id: string; title: string }[];
}

export interface CustomerFacts {
  isPreview: boolean;
  /** Title of the current step; empty before the first. */
  step: string;
  isDone: boolean;
  text: StepText;
  services?: string[];
  offers: { title: string; needsSecond: boolean; isMine: boolean }[];
  extras: { needsSecond: boolean; isMine: boolean }[];
  unread: number;
  appointment: { from: string; to: string; isReserved: boolean } | null;
  contact: NonNullable<CustomerView["contact"]>;
  documents: { id: string; title: string }[];
  messages: { id: string; title: string }[];
}

/** „Wir melden uns“ and „Sie müssen gerade nichts tun“ are no task. */
const NO_TASK =
  /^(nein\b|wir melden uns|sie müssen (gerade |jetzt |derzeit |im moment )?nichts tun)/i;
const isTask = (text: string): boolean => !!text && !NO_TASK.test(text.trim());

export function needsOf({
  step,
  isDone,
  text,
  offers,
  extras,
  unread,
}: Pick<
  CustomerFacts,
  "step" | "isDone" | "text" | "offers" | "extras" | "unread"
>): CustomerNeed[] {
  const needs: CustomerNeed[] = [];
  if (step && !isDone && isTask(text.customer)) {
    needs.push({ kind: "step", text: text.customer, path: null });
  }
  for (const offer of offers) {
    // Agreed already: somebody else has to.
    if (offer.isMine) {
      needs.push({
        kind: "approval",
        text: `„${offer.title}“: Sie haben freigegeben, es fehlt noch eine zweite Person.`,
        path: "angebot",
      });
    } else {
      needs.push({
        kind: "offer",
        text: offer.needsSecond
          ? `„${offer.title}“ als zweite Person freigeben`
          : `Angebot „${offer.title}“ ansehen und beantworten`,
        path: "angebot",
      });
    }
  }
  const open = extras.filter(({ isMine }) => !isMine).length;
  if (open) {
    needs.push({
      kind: "extra",
      text:
        open === 1
          ? "Eine zusätzliche Arbeit bestätigen"
          : `${open} zusätzliche Arbeiten bestätigen`,
      // The entries stand right below.
      path: null,
    });
  }
  if (unread) {
    needs.push({
      kind: "messages",
      text:
        unread === 1
          ? "Eine neue Nachricht lesen"
          : `${unread} neue Nachrichten lesen`,
      path: "chats",
    });
  }
  return needs;
}

/** What comes after the part of the work the project is in. */
export const nextPhase = (
  phase: number | null,
  isDone: boolean
): string | null =>
  isDone || phase === null ? null : (STEP_PHASES[phase + 1] ?? null);

export function customerView(
  show: FeatureConfig<"customerView">,
  facts: CustomerFacts
): CustomerView {
  const { step, text, isDone } = facts;
  return {
    isPreview: facts.isPreview,
    ...(show.showState && {
      state: {
        title: step,
        text: text.meaning,
        phase: text.phase,
        phases: STEP_PHASES,
        isDone,
        ...(facts.services?.length ? { services: facts.services } : {}),
      },
    }),
    ...(show.showNext && { next: nextPhase(text.phase, isDone) }),
    ...(show.showNeeds && { needs: needsOf(facts) }),
    ...(show.showAppointment && { appointment: facts.appointment }),
    ...(show.showContact && { contact: facts.contact }),
    ...(show.showDocuments && { documents: facts.documents }),
    ...(show.showMessages && { messages: facts.messages }),
  };
}
