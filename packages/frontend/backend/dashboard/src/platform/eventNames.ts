/**
 * What happens in the dashboard that others may want to know about — pure,
 * also for pages that let people choose from it. Sent with `emitEvent`
 * (events.ts), received by the list in eventReceivers.ts.
 *
 * An event carries ids only. Who receives it reads what it needs, and sees
 * the state of that moment.
 */
export interface EventData {
  /** By the website, a questionnaire or the office, with its first steps. */
  submitCreated: { source: string };
  /** Another step counts now. Not for the first one of a new Anfrage. */
  stepChanged: { stepId: string; previousStepId: string | null };
  taskDone: { stepId: string; taskId: string };
  /** Once, by the daily reminder on the day after the deadline. */
  stepOverdue: { stepId: string; assigneeId: string; dueDate: string };
  /** In a conversation or a step. */
  messageCreated: {
    messageId: string;
    chatId: string | null;
    stepId: string | null;
  };
  /** Put into a folder of the Anfrage. */
  fileAdded: { assetId: string; vaultId: string };
  offerSent: { offerId: string };
  offerAccepted: { offerId: string };
  offerDeclined: { offerId: string };
  /** Fixed or reserved. */
  bookingCreated: { bookingId: string };
  /** `previousId`: the appointment it replaces. */
  bookingMoved: { bookingId: string; previousId: string };
  bookingCancelled: { bookingId: string };
  invoiceReleased: { invoiceId: string };
  invoicePaid: { invoiceId: string };
  projectClosed: object;
  /** „Etwas anfordern“: a photo, a paper, an answer or a day. */
  requestCreated: { requestId: string };
  requestAnswered: { requestId: string };
  requestAccepted: { requestId: string };
  /** Once per deadline, by the hourly run. */
  requestOverdue: { requestId: string };
  /** Nothing required is open any more; `requestId`: what was the last one. */
  requestsComplete: { requestId: string };
}

export type EventName = keyof EventData;

/** What every event says. */
export interface EventSubject {
  submitId: string;
  /** Mongo `User._id` of who did it; null for visitors and the clock. */
  byUserId: string | null;
  /**
   * Comes from an import (platform/viaImport.ts): no rule, notice, mail or
   * process starts with it. Set by `emitEvent`.
   */
  viaImport?: true;
}

/** An event as a receiver gets it; `name` tells what else it carries. */
export type PlatformEvent<N extends EventName = EventName> = {
  [K in N]: { name: K; companyId: string; at: Date } & EventSubject &
    EventData[K];
}[N];

export const EVENT_LABELS: Readonly<Record<EventName, string>> = {
  submitCreated: "Neue Anfrage",
  stepChanged: "Nächster Schritt erreicht",
  taskDone: "Aufgabe erledigt",
  stepOverdue: "Frist überschritten",
  messageCreated: "Neue Nachricht",
  fileAdded: "Neue Datei",
  offerSent: "Angebot gesendet",
  offerAccepted: "Angebot angenommen",
  offerDeclined: "Angebot abgelehnt",
  bookingCreated: "Neuer Montagetermin",
  bookingMoved: "Montagetermin verschoben",
  bookingCancelled: "Montagetermin abgesagt",
  invoiceReleased: "Rechnung freigegeben",
  invoicePaid: "Rechnung bezahlt",
  projectClosed: "Projekt abgeschlossen",
  requestCreated: "Etwas angefordert",
  requestAnswered: "Angefordertes ist da",
  requestAccepted: "Angefordertes angenommen",
  requestOverdue: "Angefordertes fehlt nach der Frist",
  requestsComplete: "Alles Angeforderte ist da",
};
