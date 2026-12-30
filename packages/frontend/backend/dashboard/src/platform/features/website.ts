import { PRICE_KEYS, priceDay, STANDARD_PRICES } from "../../adviser/prices";
import { DEFAULT_YEARLY_FEE } from "../../adviser/tariffValues";
import { defineFeatures, type NumberField } from "./definition";

/** An energy price the Berater calculates with. */
const price = (
  key: keyof typeof STANDARD_PRICES,
  label: string,
  unit: string,
  max: number
): NumberField => ({
  type: "number",
  label,
  unit,
  min: 0,
  max,
  decimals: 1,
  standard: STANDARD_PRICES[key].value,
});

/** „Website“ */
export const WEBSITE_FEATURES = defineFeatures({
  pvConfigurator: {
    name: "PV-Konfigurator",
    description:
      "Die Seite, auf der Besucher ihre Anlage selbst planen und anfragen.",
    startsOn: true,
    knownTo: "office",
    effects: ["customers"],
  },
  adviser: {
    name: "Berater",
    description:
      "Besucher beantworten ein paar Fragen und bekommen eine erste Einschätzung. Dazu mindestens einen Bereich darunter einschalten.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
    fields: {
      electricityCt: price("electricityCt", "Strom", "Cent je kWh", 200),
      gasCt: price("gasCt", "Gas", "Cent je kWh", 200),
      oilCt: price("oilCt", "Heizöl", "Cent je Liter", 1000),
      pelletsCt: price("pelletsCt", "Pellets", "Cent je kg", 500),
      districtCt: price("districtCt", "Fernwärme", "Cent je kWh", 200),
      feedInCt: price("feedInCt", "Einspeisung", "Cent je kWh", 200),
      priceSource: {
        type: "text",
        label: "Quelle der Preise",
        help: "Nur nötig, wenn Sie einen Preis ändern. Die Quelle steht dann auf der Website.",
        maxLength: 120,
        standard: "",
      },
      priceDay: {
        type: "text",
        label: "Stand der Preise",
        help: "Zum Beispiel 15.01.2027",
        maxLength: 10,
        standard: "",
      },
    },
    check: (config) => {
      const changed = PRICE_KEYS.some(
        (key) => config[key] !== STANDARD_PRICES[key].value
      );
      if (!changed) return null;
      return config.priceSource && priceDay(config.priceDay)
        ? null
        : "Bitte Quelle und Stand der geänderten Preise eintragen.";
    },
  },
  adviserHeatPump: {
    name: "Berater: Wärmepumpe",
    description: "Passt eine Wärmepumpe zum Haus?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
  },
  adviserStorage: {
    name: "Berater: Stromspeicher",
    description: "Lohnt sich ein Speicher, und wie groß soll er sein?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
  },
  adviserRenovation: {
    name: "Berater: Sanierung",
    description: "Was bringt eine Sanierung, und was kommt zuerst?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
  },
  adviserTariff: {
    name: "Berater: Stromtarif",
    description: "Zahlt sich ein Tarif mit Börsenpreis aus?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
    fields: {
      yearlyFee: {
        type: "number",
        label: "Zusätzliche Fixkosten",
        unit: "Euro im Jahr",
        help: "Was so ein Tarif im Jahr mehr an Grundgebühr kostet.",
        min: 0,
        max: 500,
        standard: DEFAULT_YEARLY_FEE,
      },
    },
  },
  fundingInfo: {
    name: "Hinweise zu Förderungen",
    description:
      "Das Büro pflegt eine Liste, der Berater zeigt Freigegebenes mit Stand.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
  },
});
