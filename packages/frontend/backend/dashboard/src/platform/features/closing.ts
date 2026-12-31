import { isEmail } from "../inputs";
import { isNumberPrefix } from "../numberPrefix";
import { defineFeatures } from "./definition";

const RECIPIENT = {
  type: "text",
  label: "Empfänger",
  help: "Leer: die E-Mail-Adresse aus den Firmendaten.",
  maxLength: 120,
  standard: "",
} as const;
const checkRecipient = ({ recipient }: { recipient: string }) =>
  !recipient.trim() || isEmail(recipient.trim())
    ? null
    : "Der Empfänger ist keine richtige E-Mail-Adresse.";

/** „Abschluss“ */
export const CLOSING_FEATURES = defineFeatures({
  projectClosing: {
    name: "Projekt abschließen",
    description:
      "Am Ende zeigt das Dashboard, was noch fehlt, und vergleicht das Angebot mit dem, was gemacht wurde.",
    startsOn: false,
    knownTo: "office",
  },
  invoiceDrafts: {
    name: "Rechnungsentwürfe",
    description:
      "Aus dem Angebot und dem, was gemacht wurde, entsteht ein Entwurf. Verschickt wird nichts von selbst.",
    startsOn: false,
    requires: "projectClosing",
    knownTo: "office",
    fields: {
      numberPrefix: {
        type: "text",
        label: "Rechnungsnummern beginnen mit",
        help: "Höchstens 8 Buchstaben oder Ziffern. Bitte anders als bei Rechnungen, die Sie woanders schreiben, damit keine Nummer zweimal vorkommt.",
        maxLength: 8,
        standard: "RE",
      },
      paymentDays: {
        type: "number",
        label: "Zahlungsziel",
        unit: "Tage",
        min: 0,
        max: 90,
        standard: 14,
      },
    },
    check: ({ numberPrefix }: { numberPrefix: string }) =>
      isNumberPrefix(numberPrefix)
        ? null
        : "Rechnungsnummern dürfen nur mit Buchstaben oder Ziffern beginnen.",
  },
  evaluation: {
    name: "Auswertung",
    description:
      "Offene Anfragen, Umsatz, Trefferquote, Dauer und Stunden, für jeden Zeitraum und im Vergleich.",
    startsOn: false,
    knownTo: "office",
  },
  weeklyCheck: {
    name: "Prüfliste",
    description:
      "Eine Liste, was liegen geblieben ist, einmal in der Woche auch per E-Mail.",
    startsOn: false,
    knownTo: "office",
    effects: ["mails"],
    fields: {
      weekday: {
        type: "choice",
        label: "E-Mail am",
        options: [
          { value: "1", label: "Montag" },
          { value: "2", label: "Dienstag" },
          { value: "3", label: "Mittwoch" },
          { value: "4", label: "Donnerstag" },
          { value: "5", label: "Freitag" },
          { value: "6", label: "Samstag" },
          { value: "0", label: "Sonntag" },
        ],
        standard: "1",
      },
      unchangedDays: {
        type: "number",
        label: "„Lange nichts passiert“ ab",
        unit: "Tagen",
        min: 3,
        max: 180,
        standard: 14,
      },
      recipient: RECIPIENT,
    },
    check: checkRecipient,
  },
  failureReport: {
    name: "Fehlerbericht",
    description:
      "Einmal am Tag eine E-Mail, wenn im Hintergrund etwas nicht geklappt hat, zum Beispiel eine E-Mail an einen Kunden. Ohne Namen und Adressen.",
    startsOn: false,
    knownTo: "office",
    effects: ["mails"],
    fields: { recipient: RECIPIENT },
    check: checkRecipient,
  },
});
