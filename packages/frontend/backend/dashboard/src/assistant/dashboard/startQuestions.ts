/** What an empty conversation offers, by role and open page — pure. */
import type { OrderRole } from "../../auth/access";
import type { AssistantPage } from "./page";

/** Opens the choice of files instead of asking. */
export const SORT_FILES = "Dateien einsortieren";

/** With files, but outside of an Anfrage. */
export const FIND_SUBMIT = "Zu welcher Anfrage gehören diese Dateien?";

/** Asked by itself once files have become an import. */
export const LOOK_AT_LIST = "Die Liste ist hochgeladen. Was wird daraus?";

/** Asked with „Weiter“, once the cards of an answer are decided. */
export const GO_ON = "Das ist erledigt. Bitte mach weiter.";

type Questions = Partial<
  Record<AssistantPage | "inSubmit" | "outside", string[]>
>;

const QUESTIONS: Record<OrderRole, Questions> = {
  office: {
    inSubmit: ["Was ist als Nächstes zu tun?", "Was ist neu seit gestern?"],
    steps: ["Was ist in diesem Schritt noch offen?", "Eine Aufgabe anlegen"],
    offer: ["Wie steht es um das Angebot?", "Ein Angebot vorbereiten"],
    material: ["Welches Material fehlt noch?", "Material eintragen"],
    onSite: ["Was wurde zuletzt gearbeitet?", "Stunden eintragen"],
    messages: ["Fass die Nachrichten zusammen", "Schreib eine Antwort"],
    documents: ["Welche Unterlagen fehlen noch?"],
    papers: ["Welche Unterlagen fehlen noch?"],
    appointment: ["Wann ist ein Team frei?", "Reservier einen Termin"],
    people: ["Wer ist hier wofür dabei?"],
    closing: ["Was fehlt noch zum Abschließen?"],
    outside: [
      "Was ist neu seit gestern?",
      "Was habe ich heute zu tun?",
      "Eine Anfrage aus einer Nachricht anlegen",
    ],
    calendar: [
      "Welche Termine gibt es diese Woche?",
      "Wann ist ein Team frei?",
    ],
    tasks: ["Welche Aufgaben sind überfällig?", "Eine Aufgabe anlegen"],
    contacts: ["Einen Kontakt anlegen", "Gibt es Kontakte doppelt?"],
    payments: ["Welche Rechnungen sind überfällig?", "Eine Zahlung eintragen"],
    incoming: ["Welche Rechnungen warten auf mich?"],
    jobs: ["Welche Aufträge warten auf eine Antwort?"],
    evaluation: ["Wie war der letzte Monat?"],
    weeklyCheck: ["Was ist am dringendsten?"],
    forms: ["Bau mir einen Fragebogen für Wärmepumpen"],
    settings: [
      "Welche Funktionen sind eingeschaltet?",
      "Wo stelle ich das um?",
    ],
    help: ["Wie lade ich jemanden ein?", "Was ist neu?"],
    operator: ["Gibt es offene Fragen von Firmen?", "Läuft alles?"],
  },
  crew: {
    inSubmit: ["Was ist hier zu tun?", "Stunden eintragen"],
    steps: ["Was ist in diesem Schritt noch offen?"],
    material: ["Welches Material fehlt noch?"],
    onSite: ["Stunden eintragen", "Eine Zusatzleistung eintragen"],
    messages: ["Fass die Nachrichten zusammen"],
    appointment: ["Wann ist die Montage?"],
    outside: ["Was sind meine nächsten Termine?", "Was habe ich zu tun?"],
  },
  customer: {
    inSubmit: ["Wie steht es um meine Anfrage?", "Muss ich etwas tun?"],
    offer: ["Erklären Sie mir das Angebot"],
    messages: ["Eine Nachricht schreiben"],
    appointment: ["Wann ist mein Montagetermin?"],
    outside: ["Wie steht es um meine Anfrage?", "Was ist neu?"],
  },
  guest: {
    inSubmit: ["Was ist für mich zu tun?", "Was ist neu seit gestern?"],
    messages: ["Fass die Nachrichten zusammen"],
    outside: ["Was habe ich zu tun?", "Was ist neu seit gestern?"],
  },
};

/** Where files can be sorted right away. */
const WITH_FILES: readonly AssistantPage[] = [
  "overview",
  "steps",
  "documents",
  "papers",
];

export function startQuestions(
  role: OrderRole,
  { page, submitId }: { page: AssistantPage; submitId: string | null }
): string[] {
  const own = QUESTIONS[role];
  const questions = own[page] ?? own[submitId ? "inSubmit" : "outside"] ?? [];
  return submitId && WITH_FILES.includes(page)
    ? [...questions, SORT_FILES]
    : questions;
}
