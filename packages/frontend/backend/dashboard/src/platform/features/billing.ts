import { TAX_REASONS } from "../money";
import { defineFeatures } from "./definition";

/** „Abos“: what other companies pay for the dashboard. */
export const BILLING_FEATURES = defineFeatures({
  subscriptions: {
    name: "Abos und Abrechnung",
    description:
      "Firmen wählen ein Paket und bezahlen es im Dashboard. Ausgeschaltet gibt es für niemanden Grenzen.",
    startsOn: false,
    requires: "companies",
    knownTo: "office",
    operatorOnly: true,
    effects: ["mails"],
    fields: {
      freeDays: {
        type: "number",
        label: "Firmen ohne Paket: nur lesen nach",
        unit: "Tagen",
        help: "0 heißt: nie. Gezählt ab dem ersten Tag, an dem dieser Schalter ein ist. Für Firmen, die sich selbst anlegen, gilt stattdessen die Frist bei „Firma selbst anlegen“.",
        min: 0,
        max: 365,
        standard: 0,
      },
      trialMailDays: {
        type: "number",
        label: "E-Mail vor dem Ende der Probezeit",
        unit: "Tage vorher",
        min: 1,
        max: 30,
        standard: 3,
      },
      trialNeedsPayment: {
        type: "yesNo",
        label: "Zahlungsart schon für die Probezeit verlangen",
        help: "Nein heißt: Bezahlt wird erst nach der Probezeit. Dann kommt vielleicht keine Zahlung.",
        standard: true,
      },
      secondMailDays: {
        type: "number",
        label: "Zahlung offen: zweite E-Mail nach",
        unit: "Tagen",
        help: "Die erste geht am selben Tag hinaus.",
        min: 1,
        max: 60,
        standard: 7,
      },
      readOnlyDays: {
        type: "number",
        label: "Zahlung offen: nur lesen nach",
        unit: "Tagen",
        min: 1,
        max: 180,
        standard: 14,
      },
      readOnlyWarnDays: {
        type: "number",
        label: "Letzte E-Mail davor",
        unit: "Tage vorher",
        min: 1,
        max: 30,
        standard: 3,
      },
      paymentDueDays: {
        type: "number",
        label: "Auf Rechnung: zu zahlen binnen",
        unit: "Tagen",
        min: 0,
        max: 90,
        standard: 14,
      },
      noticeDays: {
        type: "number",
        label: "Neue Preise für bestehende Kunden ankündigen",
        unit: "Tage vorher",
        min: 0,
        max: 365,
        standard: 30,
      },
      warnPercent: {
        type: "number",
        label: "Hinweis auf eine Grenze ab",
        unit: "% Verbrauch",
        min: 1,
        max: 100,
        standard: 80,
      },
      taxPercent: {
        type: "number",
        label: "Umsatzsteuer",
        unit: "%",
        min: 0,
        max: 30,
        decimals: 1,
        standard: 20,
      },
      reverseChargeNote: {
        type: "text",
        label: "Text auf Rechnungen an Firmen in der EU mit geprüfter UID",
        maxLength: 200,
        standard: TAX_REASONS.reverseCharge,
      },
      thirdCountryNote: {
        type: "text",
        label: "Text auf Rechnungen an Firmen außerhalb der EU",
        maxLength: 200,
        standard: "Leistung in Österreich nicht steuerbar",
      },
      termsUrl: {
        type: "text",
        label: "Bedingungen für Abos: Adresse der Seite",
        help: "Wird beim Bestellen verlinkt. Leer heißt: ohne Link.",
        maxLength: 300,
        standard: "",
      },
      termsVersion: {
        type: "text",
        label: "Stand der Bedingungen",
        help: "Steht bei jeder Bestellung dabei, z. B. „Jänner 2027“.",
        maxLength: 60,
        standard: "",
      },
      inputDollars: {
        type: "number",
        label: "Assistent: Kosten je Million gelesener Token",
        unit: "Dollar",
        help: "Token sind Teile von Wörtern. Damit wird geschätzt, was eine Firma verbraucht; die Zahlen stehen auf der Preisliste von Claude.",
        min: 0,
        max: 1000,
        decimals: 2,
        standard: 4,
      },
      outputDollars: {
        type: "number",
        label: "Assistent: Kosten je Million geschriebener Token",
        unit: "Dollar",
        min: 0,
        max: 1000,
        decimals: 2,
        standard: 20,
      },
    },
    check: ({ secondMailDays, readOnlyWarnDays, readOnlyDays }) =>
      secondMailDays >= readOnlyDays
        ? "Die zweite E-Mail muss kommen, bevor nur noch gelesen werden kann."
        : readOnlyWarnDays >= readOnlyDays
          ? "Die letzte E-Mail braucht weniger Tage als die Frist bis „nur lesen“."
          : null,
  },
});
