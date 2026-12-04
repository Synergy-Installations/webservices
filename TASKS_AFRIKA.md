# Arbeitsanweisung für Claude: Arbeitspaket AFRIKA PROJEKT (Spendenseite & Landingpage)

> **Hinweis für dieses Repo:** Die Regeln in `CLAUDE.md` haben Vorrang. Insbesondere: **ein** gemeinsamer Arbeits-Branch `michael/*` für alle Änderungen (kein Branch pro Aufgabe), Veröffentlichung nur per Pull Request, den Elias prüft und auf `main` übernimmt.

> Diese Datei ist für Claude geschrieben. Lege sie ins Marketing-Projekt bzw. ins Website-Repo (als `TASKS_AFRIKA.md`) und sag: „Arbeite die offenen Aufgaben aus der Afrika-Arbeitsanweisung ab.“
> Quelle: SYNERGIE Working Doc. Stand: 02.12.2026.

---

## 1. Auftrag

Du baust die **Spendenseite** für den Verein „Synergie Entwicklungsarbeit“ (Projekt in Sambia) für die Weihnachtsaktion Dezember 2026 und danach eine ausführlichere **Afrika-Landingpage**. Auf die Spendenseite verlinken die Weihnachtsmail (Arbeitspaket NEWSLETTER), Instagram (Link in Bio, Story) und die Startseite der Website (Teaser mit 1–2 Projekten: Verein/Afrika-Projekt und Circular Farming).

Die Aktion läuft von Anfang Dezember bis Jahresende. Die Mail geht 10.–15.12. raus, die Erinnerungs-Story um den 17.12. **Die Spendenseite muss also bis ca. 8.12. stehen.**

## 2. Bevor du anfängst (jede Sitzung)

1. Lies `context.md` (Abschnitt „Sambia und Entwicklungsarbeit“), `CLAUDE.md` und `memory/projects/mamwari.md` aus `ADMIN SYNERGIE\claude`.
2. Lies diese Datei und den Status (Abschnitt 7).
3. Fehlende Fakten (Abschnitt 8) zuerst bei Michael einfordern, statt die Seite mit Platzhaltern fertig aussehen zu lassen.

## 3. Feste Regeln

- **Verein ≠ Firma ≠ MaMwaRi.** Spenden gehen ausschließlich an den Verein „Synergie Entwicklungsarbeit“ auf ein **Vereinskonto**. Nie an die Synergie Montagen Riegler GmbH und nie an MaMwaRi Circular Farming Ltd. (kommerziell). MaMwaRi/Circular Farming darf als verwandtes Projekt erscheinen, aber klar getrennt und ohne Spendenaufforderung.
- **Keine erfundenen Zahlen oder Wirkungsversprechen** („30 € = …“) ohne belegte Angaben von Michael. Fehlendes `OFFEN` markieren.
- **„Steuerlich absetzbar“** nur, wenn der Verein auf der BMF-Liste begünstigter Spendenempfänger steht (Michael bestätigt mit Registrierungsnummer). Sonst weglassen.
- **Fotos:** nur mit Einverständnis der abgebildeten Personen; bei Kindern zurückhaltend (keine Namen, keine Nahaufnahmen ohne Zustimmung).
- **Nichts veröffentlichen ohne Michaels OK.** Website-Änderungen in eigenem Branch/PR.
- **Branding:** Navy `#111827`, Türkis `#23B9D6`, Text `#3C3C3B`, Nunito Sans; Website-Look, aber eigene warme Fotos aus Sambia.
- Ton: persönlich, Michael als Absender, kurz, glaubwürdig, keine Mitleidsbilder.

## 4. Vorhandenes Material

- Landingpage-Vorschlag (Claude-Artifact): https://claude.ai/artifact/UXogNBHQHBj3ffmkEi8rZ6 (mit der Artifact-Read-Funktion lesen, nicht per Web-Fetch)
- SharePoint-Ordner „Spendensammlung“: https://synergiemontagenrieglerg998-my.sharepoint.com/:f:/g/personal/office_synergie_cc/IgCfH54z-JIGTrW9s4jNShmLAY9Gahy2pfrU3IzBbDT_-hg
- Lokale Ordner auf Michaels Laptop (Ordnerzugriff anfragen): `ADMIN SYNERGIE\2026\09_Zambia\Synergie Entwicklungs Arbeit`, `…\09_Zambia\Kalindini Farm`; Fotoordner in OneDrive: `2026 April Zambia`, `2026 Juli Zambia`, `Zambia Jahreswechsel 25-26`.
- Inhalte aus dem Mailtext: 5 Säulen = **Strom, sauberes Wasser, Bildung, sichere Gebäude, Gesundheit & Ernährung**. Beispiele: Unterstützung von Lehrer:innen bei der Ausbildung, Schulen mit Papier, Büchern und Computern ausstatten. Aus `context.md`: Spenden für Dächer, Türen und Fenster sowie Wasser- und Energieversorgung für Familien, Schulen und Bauernhöfe.

## 5. Aufgaben

### A-01 Fakten einsammeln (blockiert alles andere)
- Fordere bei Michael die Liste aus Abschnitt 8 an. Trag Antworten in Abschnitt 9 („Faktenblatt“) ein.
- **Akzeptanz:** Vereinsname, ZVR-Zahl, Vereinskonto (IBAN/BIC, Kontoinhaber), Status Spendenbegünstigung, Kontakt sind bestätigt.

### A-02 Fotos auswählen
- Fotoordner sichten, 8–12 beste Motive vorschlagen (Dateiname, Motiv, Verwendung: Hero / Säule / Projekt / Instagram), dabei mindestens 1 Foto von Michael vor Ort (wird auch in der Mail gebraucht).
- Ausgewählte Fotos zuschneiden, als WebP exportieren, Kopien im SharePoint-Ordner „Spendensammlung“ bzw. im Repo ablegen.
- **Akzeptanz:** Michael hat die Auswahl freigegeben.

### A-03 Spendenseite (Priorität 1, bis ca. 8.12.)
- Den Artifact-Entwurf lesen und auf **eine Seite, ein Ziel** kürzen. Aufbau:
  1. Hero: Foto Michael vor Ort + ein Satz Mission
  2. Die 5 Säulen als Kacheln (je 1 Satz)
  3. 2–3 konkrete Projekte mit Foto (Lehrer:innen-Ausbildung, Schulmaterial/Computer, …)
  4. „So können Sie helfen“: Vereinskonto, **EPC-QR-Code** (Python `segno`, Verwendungszweck „Weihnachtsspende 2026“, mit `zxing-cpp` gegenprüfen), optional Online-Spendenlink
  5. Vereinsdaten: Name, ZVR, Sitz, Kontakt; Hinweis Absetzbarkeit nur wenn bestätigt
  6. Transparenz: wer verwaltet, wie wird berichtet (z. B. Update im Jänner)
- Umsetzung als Unterseite der Website (z. B. `/sambia`), nicht als eigene Domain. Texte erst zur Freigabe vorlegen.
- **Akzeptanz:** Seite in Vorschau, QR-Code mit Banking-App getestet (Michael), Texte freigegeben, Mobile-Screenshots.

### A-04 Verlinkung verteilen
- Startseiten-Teaser (siehe Website-Arbeitsanweisung W-15) mit Link und 1–2 Projekten (Verein + Circular Farming, sauber getrennt).
- URL an Newsletter (Platzhalter „[Mehr über das Projekt]“) und Social Media (Link in Bio, Story 17.12.) weitergeben: in deren Arbeitsanweisungen bzw. im Status vermerken.
- **Akzeptanz:** Link überall eingetragen.

### A-05 Afrika-Landingpage ausführlich (Jänner 2027)
- Erst nach Michaels konkreteren Vorstellungen (Working Doc: „on hold, bis konkretere Infos da sind“). Fragen an Michael vorbereiten: Zielgruppe (Spender, Förderer wie OeEB/ADA, Partner), Inhalte (Verein, MaMwaRi/Circular Farming, Energieprojekte Lusaka), Sprache (DE/EN).
- Gliederungsvorschlag: Vision → Verein (5 Säulen, Projekte, Spenden) → Circular Farming/MaMwaRi (Unternehmen, Investoren-/Partnerkontakt, keine Spenden) → Energieprojekte → Team & Partner vor Ort → Updates/Berichte.
- **Akzeptanz:** Gliederung und Texte freigegeben, Seite live.

### A-06 Dankes-Update nach Aktionsende (Anfang Jänner 2027)
- Kurzes Update auf der Spendenseite und als Vorlage für Instagram/Mail: was gesammelt wurde (Zahl von Michael/Kassier), wofür es eingesetzt wird.

## 6. Abhängigkeiten

- Website-Repo-Zugang (Arbeitspaket WEBSITE). Wenn der Relaunch-Code noch nicht live ist: Spendenseite als eigenständige Seite auf der aktuellen Website oder als veröffentlichtes Artifact, Link später umziehen (Weiterleitung).
- Newsletter und Social Media warten auf die URL.

## 7. Status (von Claude zu pflegen)

| ID | Status | Notiz |
|---|---|---|
| A-01 | fast erledigt (02.12.) | Fakten aus Vereinsordner `09_Zambia\Synergie Entwicklungs Arbeit` (context.md, Registerauszug). Offen: Online-Spendenlink, Hosting, MaMwaRi auf Startseite |
| A-02 | Vorschlag (02.12.) | 13 Motive als WebP in `ADMIN SYNERGIE\claude\Arbeitspakete Marketing\Spendenseite_Fotoauswahl\web`; Freigabe offen. Hinweis: Fotos im Hauptordner 08_29.12 sind nur online (OneDrive), nur Unterordner „Menschen in Begegnung…“ lesbar |
| A-03 | auf Website (03.12.) | Unterseite /afrika im Branch michael/aenderungen-2026-11-08: Verein (5 Bereiche, Projekt „Strom für Bildung“ Nkwazi, Spendenkonto + EPC-QR aus Entwurf, ohne Spendenstand/Frist, kein Steuerhinweis), MaMwaRi klar getrennt ohne Spendenaufruf, PV in Sambia (GmbH). Fotos: Schule ohne Personen, Michael mit Team (aus Entwurf). OFFEN: Textfreigabe, Banking-App-Test QR, „Limited“ beim Vereinsnamen klären |
| A-04 | teilweise (03.12.) | Startseite: blauer Knopf im Feld „Wo sind wir tätig“ + Menüpunkt „Afrika“; URL nach Livegang: https://synergie.cc/at-AT/afrika – an Newsletter/Social Media weitergeben |
| A-05 | teilweise (03.12.) | michael/aenderungen-2026-12-03: MaMwaRi mit Kennzahlen, Einzugsgebiet-Grafik (18,6 km), Arealplan 37,85 ha, Zeitleiste; neuer Bereich „Solarkraftwerke in Sambia“ (Chitoshi 50 MW, Chirundu 50 MW, Magetsi 5 MW) mit Zeitleisten, Partner nur nach Rolle, Hinweis-Text. 03.12. von Michael geklärt: Einzugsgebiet unmittelbar 8.000 ha, gesamt ≈ 108.000 ha; Partner nur umschrieben (+ Hinweis „bei Interesse Kontakt“), Projektdaten Mimshach freigegeben; FH/Living Lab als „in Vorbereitung“; Partner ergänzt (europäische Partner bei Solar, Vereine + Landwirtschafts-/Handelsbetriebe bei MaMwaRi); Magetsi-Zahlen aus Investment-Präsentation v1 (USD 4,7 Mio., 30/70, Frauen-Beteiligung, ohne Renditeangaben) · 03.12. später: MaMwaRi-Logo, 6 Fotos, echter Arealplan, Permakultur-Band, Zonen neu (Agrar 17 ha inkl. Tierhaltung, Biodiversität mit mobiler Weide 12,14 ha), Solarbereich hell im SYNERGIE-Design mit KI-Visualisierungen. OFFEN: Fotos Brunnenbohrung (Ordner „2026 Juli Zambia“ nur HEIC – Michael schickt JPG) |
| A-06 | offen | Jänner 2027 |

## 8. Rückfragen an Michael

| ID | Frage |
|---|---|
| R-01 | Exakter Vereinsname und ZVR-Zahl? |
| R-02 | Gibt es ein eigenes Vereinskonto (IBAN, BIC, Kontoinhaber) oder einen Spendenlink? Falls nein: das ist der kritische Pfad. |
| R-03 | Ist der Verein spendenbegünstigt (BMF-Liste, Registrierungsnummer)? |
| R-04 | Fotos aus Sambia inkl. Foto von dir vor Ort – welcher Ordner? Einverständnis der Abgebildeten? |
| R-05 | 2–3 konkrete Projekte mit Zahlen (z. B. wie viele Lehrer:innen, Schulen, Computer)? |
| R-06 | Online-Spenden gewünscht (PayPal, Bank-Link, Plattform) oder reicht IBAN + QR? |
| R-07 | Circular Farming / MaMwaRi auf der Startseite neben dem Verein zeigen – ja/nein? |

## 9. Faktenblatt (von Claude nach Bestätigung auszufüllen)

- Vereinsname: Synergie Entwicklungs Arbeit
- ZVR: 1219751740 (BH Baden), gegründet 17.06.2026
- Sitz: Großau (Bad Vöslau), Anton Krenn Straße 23/2, 2540 Großau
- Obmann/Obfrau, Kassier: Registerauszug nennt Gründer Michael und Gerta Riegler (Funktionen OFFEN)
- Vereinskonto (IBAN/BIC/Inhaber): AT90 2020 5010 0011 3082, Inhaber Synergie Entwicklungs Arbeit (BIC nicht nötig für EPC-QR)
- Spendenbegünstigt: nein (frühestens ab Juni 2027) – nie „absetzbar“ schreiben
- Kontakt: office@synergie.cc
- Spendenseite-URL: Vorschau https://claude.ai/artifact/QpBvvA7PHWE4GBsMMgRuH8 (noch nicht öffentlich)
