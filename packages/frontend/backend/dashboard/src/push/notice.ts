/**
 * What a notification says — pure. It shows on a locked screen, so it never
 * names a person, a project or what was written.
 */

export type NoticeKind =
  | "message"
  | "bookingNew"
  | "bookingMoved"
  | "bookingCancelled"
  | "bookingDeclined"
  | "stepAssigned";

const TEXTS: Record<NoticeKind, { title: string; body: string }> = {
  message: {
    title: "Neue Nachricht",
    body: "Neue Nachricht in einem Projekt",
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
};

export interface PushNotice {
  title: string;
  body: string;
  /** Path of the page that opens on a tap. */
  link: string;
}

/** `page` without the language, e.g. „/submits/…/steps/…/chat“. */
export const noticeOf = (kind: NoticeKind, page: string): PushNotice => ({
  ...TEXTS[kind],
  link: `/at-AT/dashboard${page}`,
});
