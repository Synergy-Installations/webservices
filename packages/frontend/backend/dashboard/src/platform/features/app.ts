import { defineFeatures } from "./definition";

/** „App“: the dashboard as a program on phones and computers. */
export const APP_FEATURES = defineFeatures({
  appSignIn: {
    name: "App für Handy und Computer",
    description:
      "Wer sich im Dashboard anmelden kann, kann das auch in der App: Anmelden im Browser, dann weiter in der App.",
    startsOn: false,
    knownTo: "everyone",
    operatorOnly: true,
  },
  appPush: {
    name: "Mitteilungen aufs Handy",
    description:
      "Die App meldet neue Nachrichten, Termine und zugeteilte Schritte. Auf dem Bildschirm stehen dabei keine Namen und kein Inhalt.",
    startsOn: false,
    requires: "appSignIn",
    knownTo: "everyone",
    operatorOnly: true,
    effects: ["customers"],
  },
});
