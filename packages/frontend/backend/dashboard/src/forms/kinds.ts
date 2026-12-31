/** What kinds of questions there are. Pure. */

export const QUESTION_KINDS = {
  choice: { label: "Auswahl", help: "Eine Antwort aus einer Liste" },
  multiple: { label: "Mehrfachauswahl", help: "Mehrere Antworten möglich" },
  cards: { label: "Bildkarten", help: "Auswahl mit Bild oder Zeichen" },
  yesNo: { label: "Ja oder Nein", help: "Zwei Knöpfe" },
  text: { label: "Text", help: "Eine Zeile oder ein großes Feld" },
  number: { label: "Zahl", help: "Mit Einheit, auf Wunsch mit Schieber" },
  date: { label: "Datum", help: "Ein Tag aus dem Kalender" },
  address: { label: "Adresse", help: "Straße, Postleitzahl, Ort" },
  contact: { label: "Kontakt", help: "Name, E-Mail und Telefon" },
  files: { label: "Dateien und Fotos", help: "Der Kunde lädt etwas hoch" },
  note: { label: "Hinweis", help: "Nur Text, keine Frage" },
  consent: { label: "Zustimmung", help: "Ein Häkchen, z. B. zum Datenschutz" },
  montage: {
    label: "Montagetermin",
    help: "Der Kunde wählt einen freien Termin aus Ihrem Kalender",
  },
  pv: { label: "PV-Konfigurator", help: "Der Kunde plant seine Anlage" },
} as const;
export type QuestionKind = keyof typeof QUESTION_KINDS;

export const KIND_KEYS = Object.keys(QUESTION_KINDS) as QuestionKind[];

export const isQuestionKind = (value: unknown): value is QuestionKind =>
  KIND_KEYS.includes(value as QuestionKind);

export const hasOptions = (kind: QuestionKind): boolean =>
  kind === "choice" || kind === "multiple" || kind === "cards";

/** Has no answer. */
export const isOnlyText = (kind: QuestionKind): boolean => kind === "note";

/** At most one of them: each stands for one thing in an Anfrage. */
export const ONLY_ONCE: readonly QuestionKind[] = ["contact", "montage", "pv"];
