/** What goes together with an Anfrage, in words. Pure, for the browser too. */
export interface SubmitContents {
  steps: number;
  chats: number;
  offers: number;
  /** Uploaded for it; not what the customer sent with the questionnaire. */
  files: number;
  hasBooking: boolean;
}

const count = (number: number, one: string, many: string): string[] =>
  number > 0 ? [`${number} ${number === 1 ? one : many}`] : [];

/** „12 Schritte, 3 Unterhaltungen, 8 Dateien“; empty if there is nothing. */
export const contentsText = (contents: SubmitContents): string =>
  [
    ...count(contents.steps, "Schritt", "Schritte"),
    ...count(contents.chats, "Unterhaltung", "Unterhaltungen"),
    ...count(contents.offers, "Angebot", "Angebote"),
    ...count(contents.files, "Datei", "Dateien"),
    ...(contents.hasBooking ? ["der Montagetermin"] : []),
  ].join(", ");
