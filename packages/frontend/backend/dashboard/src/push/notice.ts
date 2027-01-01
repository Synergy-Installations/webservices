/**
 * What a notification says — pure. It shows on a locked screen, so it never
 * names a person, a project or what was written.
 */
import type { Occasion } from "../daily/notices";

/** An occasion, or what exactly happened to a Montagetermin. */
export type PhoneText =
  | Occasion
  | "bookingNew"
  | "bookingMoved"
  | "bookingCancelled"
  | "bookingDeclined";

const TEXTS: Record<PhoneText, { title: string; body: string }> = {
  message: {
    title: "Neue Nachricht",
    body: "Neue Nachricht in einem Projekt",
  },
  booking: {
    title: "Montagetermin",
    body: "Bei einem Montagetermin hat sich etwas geändert",
  },
  bookingNew: {
    title: "Neuer Termin",
    body: "Neuer Montagetermin in einem Projekt",
  },
  bookingMoved: {
    title: "Termin verschoben",
    body: "Ein Montagetermin hat sich geändert",
  },
  bookingCancelled: {
    title: "Termin abgesagt",
    body: "Ein Montagetermin fällt weg",
  },
  bookingDeclined: {
    title: "Team kann nicht",
    body: "Ein Montageteam kann zu einem Termin nicht kommen",
  },
  stepAssigned: {
    title: "Neuer Schritt",
    body: "Ihnen wurde ein Schritt in einem Projekt zugeteilt",
  },
  myTurn: {
    title: "Sie sind an der Reihe",
    body: "Ein Schritt, um den Sie sich kümmern, ist jetzt dran",
  },
  process: {
    title: "Ein Ablauf braucht Sie",
    body: "In einem Projekt wartet etwas auf Ihre Entscheidung",
  },
  request: {
    title: "Wir brauchen etwas von Ihnen",
    body: "Für ein Projekt fehlt noch etwas",
  },
  progress: {
    title: "Neues in Ihrem Projekt",
    body: "In Ihrem Projekt geht es weiter",
  },
  requestAnswer: {
    title: "Angefordertes",
    body: "Bei etwas, das angefordert wurde, gibt es Neues",
  },
  due: { title: "Frist", body: "Etwas, um das Sie sich kümmern, ist fällig" },
  taskAssigned: { title: "Neue Aufgabe", body: "Eine Aufgabe ist für Sie" },
  accessRequest: {
    title: "Zugang",
    body: "Jemand möchte Zugang zu einem Projekt",
  },
  rule: { title: "Mitteilung", body: "Es gibt etwas Neues für Sie" },
  file: { title: "Neue Datei", body: "Neue Datei in einem Projekt" },
  submitCreated: { title: "Neue Anfrage", body: "Eine Anfrage ist da" },
  offerAnswer: {
    title: "Angebot",
    body: "Es gibt eine Antwort auf ein Angebot",
  },
  invoice: { title: "Rechnung", body: "Bei einer Rechnung gibt es Neues" },
  signature: { title: "Unterschrift", body: "Etwas wurde unterschrieben" },
};

export interface PushNotice {
  title: string;
  body: string;
  /** Path of the page that opens on a tap. */
  link: string;
}

/** `path` without the language, e.g. „/dashboard/submits/…/chat“. */
export const noticeOf = (text: PhoneText, path: string): PushNotice => ({
  ...TEXTS[text],
  link: `/at-AT${path}`,
});
