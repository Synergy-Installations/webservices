import { defineFeatures } from "./definition";

/** „Nachrichten“ */
export const MESSAGE_FEATURES = defineFeatures({
  messagePasteDraft: {
    name: "Nachricht einfügen mit Claude",
    description:
      "Bei „Neue Anfrage“ liest Claude eine WhatsApp-Nachricht oder E-Mail und füllt das Formular aus.",
    startsOn: true,
    knownTo: "office",
    effects: ["claude"],
  },
  unreadMessages: {
    name: "Ungelesene Nachrichten",
    description: "Das Dashboard zeigt, wo neue Nachrichten stehen.",
    startsOn: false,
    knownTo: "everyone",
    inProgress: true,
  },
  messageDelete: {
    name: "Nachrichten löschen",
    description: "Eine gesendete Nachricht kann wieder gelöscht werden.",
    startsOn: false,
    knownTo: "everyone",
    inProgress: true,
  },
});
