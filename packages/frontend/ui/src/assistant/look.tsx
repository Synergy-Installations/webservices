/**
 * Words and looks of the assistant. Both come from outside if needed: the
 * website speaks two languages and has its own colours.
 *
 * A .tsx file although it has no JSX: Tailwind reads the classes of this
 * package only from .tsx files.
 */
import type { AssistantFailure } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import type { ProposalState } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";
import {
  buttonClasses,
  focusRing,
  inputClasses,
  linkClasses,
} from "../dashboard/shared/page/classes";

export interface AssistantTexts {
  /** Names for screen readers. */
  conversation: string;
  you: string;
  assistant: string;
  loading: string;
  thinking: string;
  answerDone: string;
  /** Label of the field and the text in it. */
  question: string;
  placeholder: string;
  send: string;
  stop: string;
  again: string;
  stopped: string;
  cut: string;
  suggestions: string;
  run: string;
  running: string;
  runAll: string;
  reject: string;
  /** Behind the name of a file that has been deleted. */
  fileGone: string;
  /** The second click, and before the word on its button: „Ja, löschen“ */
  really: string;
  yes: string;
  keep: string;
  states: Record<Exclude<ProposalState, "open">, string>;
  failures: Record<AssistantFailure, string>;
}

export const GERMAN: AssistantTexts = {
  conversation: "Gespräch mit dem Assistenten",
  you: "Sie",
  assistant: "Assistent",
  loading: "Lädt das Gespräch …",
  thinking: "Denkt nach …",
  answerDone: "Antwort:",
  question: "Ihre Frage",
  placeholder: "Frage schreiben …",
  send: "Senden",
  stop: "Anhalten",
  again: "Noch einmal",
  stopped: "Angehalten",
  cut: "Hier abgebrochen, weil die Antwort zu lang wurde.",
  suggestions: "Vorschläge für Fragen",
  run: "Ausführen",
  running: "Wird ausgeführt …",
  runAll: "Alle ausführen",
  reject: "Verwerfen",
  fileGone: "Datei nicht mehr da",
  really: "Wirklich?",
  yes: "Ja,",
  keep: "Doch nicht",
  states: {
    running: "Wird ausgeführt …",
    done: "Ausgeführt",
    failed: "Nicht ausgeführt",
    rejected: "Verworfen",
    practised: "Geübt. Im Beispiel wurde nichts geändert.",
    old: "Nicht mehr ausführbar",
  },
  failures: {
    not_available: "Der Assistent ist gerade nicht verfügbar.",
    no_answer: "Der Assistent antwortet gerade nicht.",
    no_credit: "Das Guthaben für Claude ist aufgebraucht.",
    limit_reached:
      "Die Grenze für den Assistenten ist erreicht. Später geht es wieder.",
    refused:
      "Dabei kann der Assistent nicht helfen. Für eine andere Frage am besten ein neues Gespräch beginnen.",
    too_long: "Das war zu lang. Bitte kürzer oder in Teilen fragen.",
    chat_full: "Das Gespräch ist sehr lang geworden. Bitte ein neues beginnen.",
    busy: "Es wird noch eine Antwort geschrieben. Bitte kurz warten.",
    network: "Die Verbindung ist abgebrochen.",
  },
};

export const ENGLISH: AssistantTexts = {
  conversation: "Conversation with the assistant",
  you: "You",
  assistant: "Assistant",
  loading: "Loading the conversation …",
  thinking: "Thinking …",
  answerDone: "Answer:",
  question: "Your question",
  placeholder: "Write a question …",
  send: "Send",
  stop: "Stop",
  again: "Try again",
  stopped: "Stopped",
  cut: "Cut off here because the answer became too long.",
  suggestions: "Suggested questions",
  run: "Confirm",
  running: "In progress …",
  runAll: "Confirm all",
  reject: "Discard",
  fileGone: "File no longer there",
  really: "Are you sure?",
  yes: "Yes,",
  keep: "No, keep it",
  states: {
    running: "In progress …",
    done: "Done",
    failed: "Not done",
    rejected: "Discarded",
    practised: "Practised. Nothing was changed in the example.",
    old: "Can no longer be carried out",
  },
  failures: {
    not_available: "The assistant is not available right now.",
    no_answer: "The assistant is not answering right now.",
    no_credit: "The credit for Claude is used up.",
    limit_reached:
      "The limit for the assistant has been reached. Please try again later.",
    refused:
      "The assistant cannot help with this. For another question it is best to start a new conversation.",
    too_long: "That was too long. Please ask in fewer words or in parts.",
    chat_full: "The conversation has become very long. Please start a new one.",
    busy: "An answer is still being written. Please wait a moment.",
    network: "The connection was interrupted.",
  },
};

/** Each entry replaces the standard look of its part. */
export interface AssistantClasses {
  /** The scrolling area. */
  thread: string;
  question: string;
  answer: string;
  /** „Liest Nachrichten …“, „Angehalten“ */
  note: string;
  failure: string;
  /** A question to start with. */
  suggestion: string;
  /** Card of a proposal. */
  card: string;
  link: string;
  field: string;
  /** „Senden“, „Ausführen“ */
  primary: string;
  secondary: string;
  /** The second click for deleting and rights. */
  danger: string;
}

export const DASHBOARD_LOOK: AssistantClasses = {
  thread: "flex flex-col gap-4 overflow-y-auto px-4 py-4",
  question:
    "ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-cyan-50 px-4 py-2 text-base text-gray-900",
  answer: "max-w-full text-base leading-relaxed text-gray-900",
  note: "text-sm text-gray-600",
  failure:
    "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900",
  suggestion: `min-h-[44px] rounded-full border border-gray-300 bg-white px-4 py-2 text-left text-sm text-gray-800 hover:border-gray-400 hover:bg-gray-50 ${focusRing}`,
  card: "rounded-xl border border-gray-200 border-l-4 border-l-synergy-light-blue bg-white p-4 shadow-sm",
  link: linkClasses,
  field: inputClasses,
  primary: buttonClasses("primary"),
  secondary: buttonClasses("secondary"),
  danger: buttonClasses("danger"),
};

/** What every part of the assistant takes. */
export interface LookProps {
  texts?: AssistantTexts;
  classes?: Partial<AssistantClasses>;
  /** For the reasons on a card, which our own code says in German. */
  t?: Translate;
}

export const lookOf = ({
  texts = GERMAN,
  classes,
  t = asWritten,
}: LookProps) => ({
  texts,
  t,
  classes: { ...DASHBOARD_LOOK, ...classes },
});
