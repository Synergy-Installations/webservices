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
    inProgress: true,
  },
});
