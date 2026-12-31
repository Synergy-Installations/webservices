/** What goes together with an Anfrage, in words. Pure, for the browser too. */
import { asWritten, type Translate } from "../language/translate";

export interface SubmitContents {
  steps: number;
  chats: number;
  offers: number;
  /** Uploaded for it; not what the customer sent with the questionnaire. */
  files: number;
  hasBooking: boolean;
}

const count = (number: number, one: string, many: string): string[] =>
  number > 0 ? [number === 1 ? one : many] : [];

/** „12 Schritte, 3 Unterhaltungen, 8 Dateien“; empty if there is nothing. */
export const contentsText = (
  { steps, chats, offers, files, hasBooking }: SubmitContents,
  t: Translate = asWritten
): string =>
  [
    ...count(steps, "1 Schritt", `${steps} Schritte`),
    ...count(chats, "1 Unterhaltung", `${chats} Unterhaltungen`),
    ...count(offers, "1 Angebot", `${offers} Angebote`),
    ...count(files, "1 Datei", `${files} Dateien`),
    ...(hasBooking ? ["der Montagetermin"] : []),
  ]
    .map((part) => t(part))
    .join(", ");
