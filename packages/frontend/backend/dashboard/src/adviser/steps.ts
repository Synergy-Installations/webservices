/**
 * The steps we propose for an Anfrage from the Berater and what to do in
 * them. The steps themselves (keys, titles, order) are those of every
 * Anfrage, see templates/stepTemplates.ts. Pure.
 */
import type { StepKey } from "../templates/stepTemplates";
import type { AdviserProduct } from "./topics";

const FINISH: Partial<Record<StepKey, string[]>> = {
  rechnung: ["Schlussrechnung erstellen und senden", "Zahlung prüfen"],
  abgeschlossen: ["Unterlagen übergeben", "Anfrage abschließen"],
};

export const ADVISER_TASKS: Record<
  AdviserProduct,
  Partial<Record<StepKey, string[]>>
> = {
  "heat-pump": {
    anfrage: [
      "Persönlich Kontakt aufnehmen",
      "Letzte Heizkostenabrechnung und Fotos vom Heizraum anfordern",
      "Annahmen aus dem Energieberater mit dem Kunden klären",
    ],
    besichtigung: [
      "Heizkörper, Vorlauftemperatur und Dämmung ansehen",
      "Standort für das Außengerät und Abstand zu den Nachbarn prüfen",
      "Zählerkasten und freie Leistung prüfen",
    ],
    angebot: [
      "Heizlast berechnen lassen",
      "Fachbetrieb für Heizung und Kältetechnik einbinden",
      "Angebot erstellen, senden und besprechen",
    ],
    auftrag: [
      "Auftragsbestätigung senden",
      "Mögliche Förderungen mit dem Kunden prüfen",
      "Wärmepumpe beim Netzbetreiber anmelden",
    ],
    material: ["Wärmepumpe und Zubehör bestellen"],
    vorbereitung: ["Termin mit Kunden und Fachbetrieb abstimmen"],
    montage: ["Alte Heizung abbauen", "Wärmepumpe montieren und anschließen"],
    inbetriebnahme: [
      "Heizung hydraulisch abgleichen und einstellen",
      "Bedienung erklären",
    ],
    ...FINISH,
  },
  storage: {
    anfrage: [
      "Persönlich Kontakt aufnehmen",
      "Fotos von Wechselrichter, Zählerkasten und Aufstellort anfordern",
      "Datenblätter der bestehenden Anlage anfordern",
    ],
    besichtigung: [
      "Wechselrichter prüfen: passt ein Speicher dazu?",
      "Aufstellort und Brandschutz prüfen",
      "Klären, ob Notstrom gewünscht ist",
    ],
    angebot: [
      "Speicherpreise einholen",
      "Angebot erstellen, senden und besprechen",
    ],
    auftrag: [
      "Auftragsbestätigung senden",
      "Speicher beim Netzbetreiber anmelden",
      "Mögliche Förderungen mit dem Kunden prüfen",
    ],
    material: ["Speicher und Zubehör bestellen"],
    vorbereitung: ["Termin mit dem Kunden abstimmen"],
    montage: ["Speicher montieren und anschließen"],
    inbetriebnahme: ["Speicher einstellen und testen", "Bedienung erklären"],
    ...FINISH,
  },
  renovation: {
    anfrage: [
      "Persönlich Kontakt aufnehmen",
      "Pläne, Fotos und Energieausweis anfordern, wenn vorhanden",
      "Annahmen aus dem Energieberater mit dem Kunden klären",
    ],
    besichtigung: [
      "Dach, Fassade, Fenster und Keller ansehen",
      "Reihenfolge der Maßnahmen festlegen",
    ],
    angebot: [
      "Partnerbetriebe für die Maßnahmen anfragen",
      "Angebot erstellen, senden und besprechen",
    ],
    auftrag: [
      "Auftragsbestätigung senden",
      "Mögliche Förderungen vor Beginn der Arbeiten prüfen",
    ],
    planung: ["Ablauf und Termine der Betriebe abstimmen"],
    montage: ["Arbeiten begleiten und dokumentieren"],
    ...FINISH,
  },
  tariff: {
    anfrage: [
      "Persönlich Kontakt aufnehmen",
      "Klären, ob ein Smart Meter eingebaut ist",
      "Klären, welche Geräte sich verschieben lassen",
    ],
    angebot: [
      "Technik vorschlagen, die den Verbrauch verschiebt (z. B. Energiemanager, Wallbox)",
      "Angebot erstellen, senden und besprechen",
    ],
    abgeschlossen: FINISH.abgeschlossen,
  },
};
