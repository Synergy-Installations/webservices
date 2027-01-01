/**
 * The areas of the dashboard whose tools the assistant only gets once it
 * opens them (`areaTool`), with what is in there. One place for a new area:
 * its key here, its tools in api/dashboard/assistant/_tools/index.ts. Pure.
 */
export const ASSISTANT_AREAS = {
  auftrag:
    "Angebote, Material, Stunden und Zusatzleistungen, Unterlagen, Unterschriften und Abnahme, Abschluss: lesen, eintragen, entwerfen, freigeben, verschicken; Anfragen anlegen, ihre Angaben und Leistungen ändern",
  schritte:
    "Schritte und Aufgaben eines Projekts ändern, weiterrücken, Fristen; was der Kunde sehen darf",
  termine: "freie Tage, Montagen reservieren, buchen, verschieben, zusagen",
  anforderungen:
    "Fehlendes vom Kunden oder Montageteam anfordern (Fotos, Dokumente, Antworten, Terminwahl), annehmen, nochmal verlangen, erinnern; worauf gerade gewartet wird",
  ablaeufe:
    "was von selbst läuft („immer wenn …, dann …, nach drei Tagen …“): Abläufe entwerfen, ändern, ein- und ausschalten; in einem Projekt starten, weiterlassen, anhalten; Protokoll",
  alltag:
    "Seite „Heute“, freie Aufgaben, Mitteilungen, eigene Felder ausfüllen",
  kontakte: "Kunden und andere Kontakte lesen, speichern, zusammenführen",
  geld: "Rechnungen, Zahlungen, Mahnungen, Eingangsrechnungen",
  firmen:
    "Partnerfirmen und Subfirmen: beauftragen, Aufträge annehmen, Leute einteilen, verrechnen, Verfügbarkeit, Qualifikationen und Nachweise",
  auswertung:
    "Zahlen der Firma, Prüfliste, Förderungen, wer welche Datei geöffnet hat",
  frageboegen:
    "Fragebögen und PV-Konfiguratoren entwerfen, ändern, online stellen",
  einrichtung:
    "Einstellungen: Funktionen, Menü, Leistungen, die die Firma anbietet, eigene Felder, Rollen, Regeln, Texte, Vorlagen, Firmendaten, Montagekalender, Verlauf der Einstellungen",
  import:
    "Listen der Firma übernehmen (Kunden, Projekte, Artikel, Termine, Aufgaben, offene Rechnungen aus Excel, CSV, Word, PDF, Fotos), Spalten zuordnen, Import zurücknehmen",
  gespraeche:
    "frühere Gespräche dieser Person mit dir suchen, lesen, umbenennen, löschen; wie lange Gespräche bleiben",
  personen:
    "wer dabei ist und was er darf: Personen, Rechte, Einladungen, Teams, Zugriffsanfragen, wer was geändert hat",
  abo: "Paket, Verbrauch, Paket wechseln",
  hilfe: "wie das Dashboard bedient wird, was neu ist, Fragen an den Betreiber",
  betreiber: "alle Firmen, ihre Abos, Einnahmen, Betrieb, Fragen der Firmen",
  loeschen: "einen Eintrag löschen",
} as const;
export type AssistantArea = keyof typeof ASSISTANT_AREAS;
