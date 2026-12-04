# Arbeitsanweisung für Claude: Arbeitspaket WEBSITE (Relaunch)

> **Hinweis für dieses Repo:** Die Regeln in `CLAUDE.md` haben Vorrang. Insbesondere: **ein** gemeinsamer Arbeits-Branch `michael/*` für alle Änderungen (kein Branch pro Aufgabe), Veröffentlichung nur per Pull Request, den Elias prüft und auf `main` übernimmt.

> Diese Datei ist für Claude geschrieben. Lege sie als `TASKS_WEBSITE.md` ins Root des Website-Relaunch-Repos und verweise in der `CLAUDE.md` darauf
> ("Offene Aufgaben stehen in TASKS_WEBSITE.md. Arbeite sie nach den dortigen Regeln ab und pflege den Status.").
> Quelle: SYNERGIE Working Doc, Arbeitswochen 16.–26.11. und 26.11.–3.12.2026. Stand: 02.12.2026.

---

## 1. Auftrag

Du überarbeitest die Website der Synergie Montagen Riegler GmbH. Die Website richtet sich ab jetzt an **B2B**: Elektro- und Installationsbetriebe, Anlagenerrichter, Unternehmen mit Endkundenzugang. Sie soll diesen Betrieben in wenigen Sekunden zeigen, was SYNERGIE für sie tut, **ohne als direkter Mitbewerber zu wirken**. Kernbotschaft: *Ihr Montage- und Projektpartner für PV. Ihr Kunde bleibt Ihr Kunde.*

B2C-Inhalte (Privatkunden, Privat-FAQ) werden **ausgeblendet, nicht gelöscht**. Sie werden später für einen eigenen Privat-Bereich wiederverwendet (Aufgabe W-14).

## 2. Bevor du anfängst (jede Sitzung)

1. Lies Michaels Kontext: `context.md`, `kontext_v2Rechnung erstellen.md` (Firmendaten, Branding) und `CLAUDE.md` aus `ADMIN SYNERGIE\claude` (bzw. die Kopien im Repo unter `/docs/kontext/`, falls vorhanden).
2. Lies diese Datei ganz, dann Abschnitt 7 (Status). Nimm die oberste offene Aufgabe, deren Abhängigkeiten erfüllt sind, oder die Aufgabe, die Michael nennt.
3. Verschaff dir einen Überblick über das Repo (Framework, Routing, wo Texte, Bilder, Komponenten liegen), bevor du etwas änderst. Halte das Ergebnis einmalig in Abschnitt 8 fest.

## 3. Feste Regeln

- **Branch pro Aufgabe** (`w-03-leistungsseite` usw.), kleine Commits, Pull Request statt direkt auf `main`. Nichts live deployen ohne Michaels OK.
- **Texte erst zeigen, dann einbauen.** Neue oder stark gekürzte Texte legst du Michael als Entwurf vor (im PR-Text oder als Datei `/docs/entwuerfe/<aufgabe>.md`).
- **Keine erfundenen Fakten.** Kennzahlen (Anzahl Anlagen, Jahre, kWp), Referenzen, Partnerlogos, Preise und Bewertungen nur aus freigegebenen Quellen. Fehlt etwas: `OFFEN` markieren und in Abschnitt 6 als Rückfrage eintragen. Dynamische/abweichende Kennzahlen wurden bewusst entfernt, nicht wieder einführen.
- **Firmendaten überall identisch** (eine Quelle der Wahrheit, am besten eine zentrale Konfigurationsdatei im Repo):
  Synergie Montagen Riegler GmbH · Anton Krenn Straße 23/2, 2540 Großau (nicht Bad Vöslau) · +43 664 244 87 42 · office@synergie.cc · FN 593978 y · ATU78880338 · LG Wiener Neustadt · GF Michael Riegler. Hauptdomain: siehe W-09 (bis zur Entscheidung `OFFEN`).
- **Branding:** Navy `#111827`, Türkis `#23B9D6`, Text `#3C3C3B`, Schrift Nunito Sans, abgerundete Karten. Logo `synergie-logo-farbe.svg` / `synergie-symbol-farbe.svg` (liegt in `P-L-A-T-F-O-R-M\webservices\apps\frontend\public\brand`). Altes blaues Dreieck-Logo nie verwenden.
- **KI-Bilder** müssen gekennzeichnet bleiben. Ziel ist, sie durch echte Fotos zu ersetzen.
- **Secrets** (API-Keys) nur als Umgebungsvariable, nie im Code oder in Commits.
- **Belegen statt behaupten:** Zu jeder abgeschlossenen Aufgabe Screenshots in Handy- (390 px) und Desktopbreite (1440 px), z. B. mit Playwright, im PR anhängen.
- Antworte Michael auf Deutsch, kurz, mit Tabellen statt Fließtext, wo es passt.

## 4. Bereits erledigt (nicht erneut anfassen)

- Bewertungen laufen nicht mehr automatisch durch (stoppen bei Hover/Touch), falscher Twitter/X-Link geprüft, Datum der Bewertungen entfernt
- Telefonnummern in Header und Footer vereinheitlicht
- KI-Kennzeichnung für Bilder bzw. KI-Inhalte
- Dynamische Kennzahlen entfernt
- Falsche Google-Snippets (erledigt bzw. pendelt sich ein)

## 5. Aufgaben

Format je Aufgabe: Ziel · Vorgehen · Akzeptanzkriterien · Abhängigkeiten.

### W-01 Bestandsaufnahme und Sitemap neu (Priorität 1)
- **Ziel:** Klarer Seitenbaum mit max. 5 Hauptmenüpunkten für B2B.
- **Vorgehen:** Alle Seiten und Sections auflisten (Tabelle: Seite, Section, Zielgruppe B2B/B2C/beide, behalten/kürzen/ausblenden/verschieben). Michaels **Bedenkenliste** lesen (Google Doc: https://docs.google.com/document/d/1uheU_FnxXHQN4iM13wRrFqERxl3RZCrs/edit) und die Punkte nach Positionierung, Inhalt, Vertrauen, Technik sortieren. Daraus Vorschlag Navigation: *Leistungen · Referenzen · Partnerprogramm · Über uns · Kontakt*; Sambia als Teaser auf der Startseite und im Footer.
- **Akzeptanz:** Tabelle + Sitemap-Vorschlag liegen als `/docs/entwuerfe/w-01-sitemap.md` vor, Michael hat freigegeben.
- **Abhängig von:** Zugriff auf Bedenkenliste (sonst Rückfrage).

### W-02 B2C-Inhalte ausblenden
- **Ziel:** Keine Inhalte mehr, die Betrieben das Gefühl geben, SYNERGIE sei ihr Konkurrent beim Endkunden.
- **Vorgehen:** B2C-Sections/Seiten per Feature-Flag oder Auskommentieren ausblenden (nicht löschen), Links und Menüeinträge darauf entfernen, Weiterleitungen für entfallene URLs (301 auf passende B2B-Seite).
- **Akzeptanz:** Keine sichtbaren B2C-Inhalte, keine toten Links (Link-Check), Inhalte im Code wiederherstellbar.
- **Abhängig von:** W-01.

### W-03 Leistungsseite umbauen
- **Ziel:** Überblick sofort sichtbar, weniger Text, ein klarer nächster Schritt.
- **Vorgehen:**
  - Überblick „Kernkompetenzen“ ganz nach oben (bisher erst nach ca. 10 Screens) als 4–6 Kacheln, z. B. PV-Montage · Speicher & Notstrom · Projektmanagement & Bauleitung · Materialbeschaffung · Großanlagen/BESS · Service & Wartung. Jede Kachel führt per Klick zu einer eigenen Unterseite oder klappt auf.
  - Detailblöcke im Design abwechseln (Bild links/rechts, Karte, Zahlenblock), nicht immer gleich.
  - Nur **ein** Call-to-Action am Ende („Projekt anfragen“), Section-CTAs entfernen.
  - Projektreferenzen und Partnerlogos von hier auf die neue Referenzen-Seite verschieben (W-05).
  - Beachte: Im Working Doc steht bei mehreren Punkten „siehe neu“, d. h. es gibt bereits eine neue Version. **Erst prüfen, was davon schon umgesetzt ist**, und nur die Lücken schließen.
- **Akzeptanz:** Kacheln im ersten oder zweiten Screen auf Desktop, max. 1 CTA, Screenshots.
- **Abhängig von:** W-01.

### W-04 Textmenge reduzieren (Startseite und Leistungen)
- **Ziel:** Weniger Text (Feedback Steffi: besser als vorher, aber noch zu viel).
- **Vorgehen:** Regel pro Section: 1 Überschrift, max. 2 Sätze, dann Bulletpoints oder Zahlen. Untertitel in den blauen Feldern auf der Startseite weglassen. Kürzungsvorschlag als Vorher/Nachher-Tabelle vorlegen.
- **Akzeptanz:** Michael hat die Kürzung freigegeben; Textumfang Startseite sichtbar reduziert (Wortzahl vorher/nachher im PR).

### W-05 Neuer Menüpunkt „Referenzen“
- **Ziel:** Projektreferenzen, Partnerlogos und Kundenrezensionen gebündelt statt auf der Leistungsseite versteckt.
- **Vorgehen:** Seite mit Projektkacheln (Ort, kWp, Leistung, Foto), Partnerlogo-Leiste, Google-Bewertungen (W-08). Nur freigegebene Referenzen/Logos verwenden; bekannte B2B-Referenzen (Slovak Elektrotechnik, P & R², Elektro Pasterer, Ing. Sumetzberger, REICHEL-Haustechnik) erst nach Freigabe zeigen.
- **Akzeptanz:** Seite im Menü, alle Inhalte freigegeben.
- **Abhängig von:** Rückfrage R-03.

### W-06 Über uns überarbeiten
- **Vorgehen:** Mehr Abstand zwischen Hero-Shot und Text (Text klebt oben). Größeres Bild von Michael rechts neben dem Text. 3–4 Sätze Persönliches/Expertise: Bachelor Energie- und Umweltmanagement (FH Burgenland), Energieberater (ENU NÖ), Energieeffizienzbeauftragter, Senior Process Manager, IPMA Level D, ISO 9001; Werte Handschlagqualität, Transparenz, Vier-Augen-Prinzip; Engagement in Sambia. Text vorher freigeben lassen.
- **Akzeptanz:** Layout-Fix + freigegebener Text live in der Vorschau.

### W-07 Pop-up und Ladebildschirm (Heldenfoto)
- **Vorgehen:**
  - KI-Bild-Pop-up beim Öffnen der Leistungsseite und bei Seitenwechsel **entfernen**.
  - Ladebildschirm mit Heldenfoto nur (a) beim ersten Besuch (`localStorage`, in try/catch) und (b) nach erfolgreich gesendeter Anfrage bzw. gebuchter PV-Montage. Animation etwas langsamer (ca. 1,5–2 s), mit „Überspringen“, `prefers-reduced-motion` beachten.
  - Nach Erfolg: Bestätigung „Ja, hat geklappt“ mit dem Helden und „You are the hero“ auf der Brust (Heldenbilder: `ADMIN SYNERGIE\2026\01_Marketing\Heldenbilder & Digiversum webseite`).
- **Akzeptanz:** Test im privaten Fenster (erster Besuch: zeigt), Reload (zeigt nicht), Formularversand (zeigt Erfolgs-Screen).

### W-08 Google-Bewertungen automatisch aktualisieren
- **Hintergrund:** Ein früherer Versuch hat nichts bewirkt. Nicht wiederholen, ohne die Ursache zu kennen.
- **Vorgehen:** Variante dem Michael vorschlagen, Standard ist A:
  - **A (empfohlen):** Serverseitiger Abruf über Google Places API (New), 1x täglich, Ergebnis cachen (Datei/KV), anzeigen: Gesamtnote, Anzahl, bis zu 5 neueste Bewertungen, Google-Attribution, Link „Alle Bewertungen auf Google“. Fallback auf letzten Cache bzw. statische Liste, wenn die API ausfällt. Benötigt Place-ID + API-Key als Env-Variable (Michael legt den Key an; gib ihm eine exakte Schritt-für-Schritt-Anleitung).
  - B: Fertiges Widget (Trustindex/Elfsight): schnell, aber externes Script, Cookie-Thema, evtl. Abo.
  - C: Google Business Profile API (alle Bewertungen, OAuth als Inhaber): aufwändig.
  - Bewertungen weiterhin ohne Datum anzeigen (Michaels Entscheidung).
- **Akzeptanz:** Neue Google-Bewertung erscheint spätestens nach 24 h, Seite funktioniert auch ohne API-Antwort.

### W-09 Domains vereinheitlichen (.cc, .eco, .at)
- **Vorgehen:** Inventur von außen (DNS A/CNAME/MX, Weiterleitungen, HTTPS, indexierte Seiten via `site:`). Empfehlung Hauptdomain: **synergie.cc** (Mail und neues Branding laufen schon dort), Entscheidung trifft Michael. Danach URL-Mapping alt → neu, Anleitung für seitengenaue 301-Weiterleitungen beim Hoster, Canonical-Tags und Sitemap auf Hauptdomain, Search Console Adressänderung. Prüfskript (curl über alle alten URLs, Ausgabe Status + Ziel). Checkliste aller Fundstellen (Google-Profil, Instagram, Signaturen, Canva-Angebots-/Rechnungsvorlagen, Partnerbroschüre).
- **Nie** DNS- oder MX-Einträge ändern ohne Michaels OK. Alte Domains nicht kündigen.
- **Akzeptanz:** Alle alten URLs liefern 301 auf die richtige Seite, Prüfskript grün.

### W-10 Firmendaten maschinenlesbar (GEO)
- **Vorgehen:** Schema.org JSON-LD im `<head>`: `Organization` + `LocalBusiness` (passender Untertyp, z. B. `Electrician`/`HomeAndConstructionBusiness`) mit Name, Adresse, Telefon, Mail, URL, Logo, Geschäftsführer, `areaServed` (Wien, Niederösterreich, Burgenland), `sameAs` (Instagram u. a., nur echte Profile), Leistungen als `Service`/`OfferCatalog`. Validieren mit Google Rich Results Test und validator.schema.org.
  - `llms.txt` im Root anlegen (Achtung: im Working Doc steht „llms.tx“, prüfen ob eine falsch benannte Datei existiert und korrigieren). Inhalt: kurze Firmenbeschreibung + Links auf Kernseiten, B2B-Fokus.
  - `robots.txt`: KI-Crawler (GPTBot, ClaudeBot, PerplexityBot, Google-Extended) nicht aussperren, `sitemap.xml` verlinken.
  - Meta-Title/-Description je Seite mit B2B-Keywords (z. B. „PV Montage Partner Wien“, „Photovoltaik Montagefirma Niederösterreich“, „PV Subunternehmer Burgenland“, „Großanlagen Montage“).
  - Michael fragen, was die KMU-Digital-Beratung konkret empfohlen hat (R-05), und abgleichen.
- **Akzeptanz:** JSON-LD fehlerfrei, llms.txt und robots.txt erreichbar, Meta-Texte gesetzt.
- **Abhängig von:** W-09 (Hauptdomain) für URLs im Markup.

### W-11 B2B-FAQ (GEO-optimiert)
- **Vorgehen:** Aus Bedenkenliste, typischen Partnerfragen und `context.md` 12–15 Fragen mit konkreten Antworten. Beispiele: Montiert ihr unter unserem Namen? Wie läuft die Abrechnung (inkl. Reverse Charge § 19 Abs. 1a UStG bei Bauleistungen)? Welche Dach- und Unterkonstruktionstypen? Wie schnell könnt ihr starten? Wer übernimmt Doku und Haftung? Großanlagen und BESS? Welche Regionen? Wie funktioniert das Partnerprogramm? Keine Preise ohne Freigabe. Seite + `FAQPage`-Schema. Die frühere B2C-FAQ (z. B. „Was kostet eine PV-Anlage mit Speicher in NÖ?“) nur ausblenden, für W-14 aufheben.
- **Akzeptanz:** Fragen und Antworten von Michael freigegeben, Schema valide.

### W-12 Synergie Digiversum
- **Vorgehen:** Ist zu groß und passt in Stil und Farben nicht. Standard: **vorerst ausblenden**. Alternative (wenn Michael will): neu im Branding, so dass es auf einen Blick passt (ein Screen, ohne Scrollen).
- **Akzeptanz:** Michaels Entscheidung umgesetzt.

### W-13 Bilder und Videos
- **Vorgehen:** Bildinventur (Seite, Position, Datei, Typ KI/Stock/eigen, Ersatzvorschlag). KI-Bilder schrittweise ersetzen: eigene Projektfotos vor Stock; Stockvorschläge von Steffi im Drive-Ordner https://drive.google.com/drive/u/0/folders/1n8vPSl4DF69M7fXy-6UES0F0wcr0ljh5. Eigenes Material u. a. in `ADMIN SYNERGIE\claude\Arbeitsordner Claude\Canva-Upload PV-Grossanlagen` und den OneDrive-Fotoordnern.
  - Montagefotos sollen wie die Heldenfotos **zufällig regelmäßig wechseln** (zufällige Auswahl je Seitenaufruf).
  - Baustellen- und Teamvideos: kurze stumme Loops (10–30 s), MP4/WebM < 5 MB oder YouTube nicht gelistet, lazy geladen.
  - Alle Bilder als WebP, mit beschreibenden Alt-Texten (hilft GEO).
- **Akzeptanz:** Startseite und Leistungen ohne ungekennzeichnete KI-Bilder, Fotorotation aktiv, mind. 1 Video eingebunden, Ladezeit nicht schlechter (Lighthouse vorher/nachher).

### W-14 Partner- und Privat-Bereich (Priorität 3, Jänner)
- **Vorgehen:** Partner-Landingpage `/partner`: Nutzen für Betriebe, Ablauf der Zusammenarbeit, Partnerprogramm (nur aus der von Michael freigegebenen finalen Fassung; ältere Varianten mit 10-%-Pool oder Staffelrabatten nicht verwenden), Anfrageformular. Für Privat: Entscheidungsvorlage an Michael (eigener Auftritt / Vermittlung an Partnerbetriebe / beides), danach mit den in W-02 ausgeblendeten Inhalten umsetzen.
- **Akzeptanz:** `/partner` live, Privat-Entscheidung dokumentiert.

### W-15 Afrika/Sambia-Teaser auf der Startseite
- **Vorgehen:** Kleine Section auf der Startseite, die auf die Sambia-/Spendenseite verlinkt und 1–2 Projekte zeigt (Verein „Synergie Entwicklungsarbeit“ und Circular Farming). Die Spendenseite selbst gehört zum Arbeitspaket AFRIKA PROJEKT (eigene Datei). Spenden immer dem **Verein** zuordnen, nie der GmbH oder MaMwaRi Circular Farming Ltd.
- **Abhängig von:** URL der Spendenseite.

### W-16 Barrierefreiheit der ganzen Website prüfen (für Elias)
- **Vorgehen:** Vollständige Prüfung nach WCAG 2.1 AA (in Österreich relevant u. a. durch das Barrierefreiheitsgesetz): Bedienung nur mit Tastatur, Vorleseprogramm (Screenreader), Formulare und Fehlermeldungen, Fokus-Rahmen, Alternativtexte, Überschriften-Reihenfolge, Sprache je Seite, Farbkontraste auf allen Seiten.
- **Bekannt:** Link in einem Link in der Fußzeile (Hydration-Fehler) beheben. Afrika-Seite: Farbkontraste am 03.12. gemessen und verbessert.
- **Wer:** Elias (Technik), Michael gibt Ergebnis frei.

## 6. Rückfragen an Michael (offen halten, bis beantwortet)

| ID | Frage | Für |
|---|---|---|
| R-01 | Zugriff auf die Bedenkenliste (Google Doc) | W-01, W-11 |
| R-02 | Hauptdomain: synergie.cc, .at oder .eco? Wer hat Registrar-/Hosting-Zugang? Läuft über .eco/.at Mail? | W-09, W-10 |
| R-03 | Welche Referenzprojekte und Partnerlogos sind freigegeben? | W-05 |
| R-04 | Digiversum neu gestalten oder weglassen? | W-12 |
| R-05 | Was empfahl die KMU-Digital-Beratung konkret (Dokument)? | W-10 |
| R-06 | Bewertungen: Variante A, B oder C? Place-ID / Google-Cloud-Zugang? | W-08 |
| R-07 | Offizielle Kennzahl „Anzahl Anlagen“ (600+?) – oder gar keine Zahl? | W-04, W-06 |
| R-08 | Privatkund:innen: eigener Auftritt, Vermittlung oder beides? | W-14 |

Trag neue Fragen hier ein, statt zu raten.

## 7. Status (von Claude zu pflegen)

Zusätzlich erledigt (02.12.2026): Fehler im Kontaktformular behoben („Bitte füllen Sie alle erforderlichen Felder aus“ trotz ausgefüllter Felder).

| ID | Status | Branch/PR | Notiz |
|---|---|---|---|
| W-01 | zur Freigabe | michael/aenderungen-2026-11-08 | Entwurf `docs/entwuerfe/w-01-sitemap.md`; Bedenkenliste nicht lesbar (R-01) |
| W-02 | zur Freigabe | michael/aenderungen-2026-11-08 | Privatkunden-Seiten /focus, /produkte, /products leiten auf /leistungen um (307, für 301 → Elias); PV-Konfigurator-Sonne bleibt laut Michael (03.12.), jetzt kleiner (Skalierung 0,6/0,52/0,45); OFFEN: /funnel/photovoltaik |
| W-03 | zur Freigabe | michael/aenderungen-2026-11-08 | Überblick-Kacheln direkt unter dem Titelbild, abwechselndes Design, aufklappbare Details (war schon „neu“); jetzt nur noch 1 Call-to-Action am Ende; Referenzen/Partner/Bewertungen nach /referenzen verschoben |
| W-04 | teilweise | michael/aenderungen-2026-11-08 | Untertitel der blauen Felder entfernt (in Titel zusammengefasst). Weitere Kürzung: Vorher/Nachher-Entwurf folgt |
| W-05 | zur Freigabe | michael/aenderungen-2026-11-08 | Seite /referenzen: Video, Projektfotos. Marken-Karussell „Starke Partner brauchen starke Marken“ (03.12.): Fenecon entfernt, 31 neue Logos von den Hersteller-Websites bzw. Wikimedia (u. a. Huawei, Sungrow, SolarEdge, LONGi, Trina, Schletter, K2, Memodo, Tepto, Solarvie) – 44 Marken; DAH Solar und Tongwei nur als Name (Logo-Download gesperrt). Gegenläufiges Karussell „Einige unserer Firmenkunden“: 11 Logos (10 aus der Cloud + Vollstrom von vollstrom.at). Hinter jedem Logo Name im Alt-Text + unsichtbare Namensliste für Google/KI; Markenliste auch in llms.txt. Fürnsin, Mur Elektrik und Utner: Logos von Michael ergänzt; Karussell langsamer (8 s pro Logo). OFFEN: Sunergy (nur weißes Logo), Pholtaix, Velartis – Website/Logo von Michael |
| W-06 | zur Freigabe | michael/aenderungen-2026-11-08 | Mehr Abstand nach dem Titelbild, großes Foto von Michael rechts, Expertise-Kasten; Qualifikation laut Michael (03.12.): Senior Project Manager, Junior Process Manager, IPMA Level D, ISO 9001 |
| W-07 | zur Freigabe | michael/aenderungen-2026-11-08 | Helden-Popup beim Seitenaufruf ganz entfernt (03.12.), auch nicht mehr beim ersten Besuch; Held nur auf der Danke-Seite /danke nach Kontaktformular und PV-Montage-Buchung (Buchung mit neuem Kundenkonto führt weiter ins Kundenportal – Elias) |
| W-08 | wartet auf Michael | michael/aenderungen-2026-11-08 | Variante A ist schon eingebaut; Ursache: Schlüssel fehlen in Vercel. Anleitung `docs/entwuerfe/w-08-google-bewertungen.md` |
| W-09 | wartet auf Michael | | Inventur `docs/entwuerfe/w-09-domains.md`: synergie.cc → www (307), synergiemontagen.eco → 301 nur Startseite, synergie.at 404 + Mail bei vim.at |
| W-10 | zur Freigabe | michael/aenderungen-2026-11-08 | Sitemap (DE/EN, hreflang, Referenzen, Afrika), robots.txt, Canonical/hreflang, LocalBusiness + Service JSON-LD (areaServed: alle 9 Bundesländer, Österreich, Deutschland, Europa, Sambia, Afrika), llms.txt erweitert (Speicher, Demontage, Wartung, Materialbeschaffung, Untergründe, Kapazität), ~55 DE- und 25 EN-Keywords; sichtbare Übersicht „Was wir machen – und wo“ auf der Leistungs-Seite. OFFEN: R-05, Hauptdomain/www (W-09) |
| W-11 | zur Freigabe | michael/aenderungen-2026-11-08 | 23 Fragen + FAQPage-Schema auf der Startseite; 03.12. ergänzt aus Partnerbroschüre und Informationsformular (Kapazität, Sauberkeit, Normen, Auftritt, Vier-Augen-Prinzip, Preis, Ablauf, Partnerprogramm, Speicher/Demontage, Sonderlösungen); Entwurf `docs/entwuerfe/w-11-faq-b2b.md` |
| W-12 | zur Freigabe | michael/aenderungen-2026-11-08 | Digiversum laut Michael (03.12.) weg; stattdessen Grafik „So arbeiten wir“ (Prozess · Digital · Dokumentation, wenige Worte) auf der Leistungs-Seite |
| W-13 | teilweise | michael/aenderungen-2026-11-08 | Fotorotation aktiv (Leistungs-Titelbild, Startseiten-Box, Galerie-Reihenfolge); 1 Video (Kottulinsky) auf /referenzen – spielt erst nach Middleware-Ausnahme für .mp4 (Elias), bis dahin Standbild. Weitere Videos folgen laut Michael demnächst. OFFEN: Stockfotos, Lighthouse · 03.12.: 17 neue Fotos aus „07_Showcase zum Herzeigen“ und „02_Ausfuehrung“ (Titelbilder, Startseiten-Boxen, Galerie jetzt 17 Bilder); „Für wen wir arbeiten“ wechselt jetzt auch; jedes Foto nur einmal; Partner-Luftbilder (PV-Grossprojekte) weiter ausgeschlossen · 03.12. (Branch michael/aenderungen-2026-12-03): Fotos verkleinert, Einblenden schneller, Abstände vereinheitlicht, Partnerprogramm-Block mit Rabattaktionen auf Startseite und Leistungsseiten. FÜR ELIAS: Clerk auf öffentlichen Seiten, Texte-Paket zu groß, kein Caching, Umleitung synergie.cc→www, Link-in-Link in Fußzeile (Hydration-Fehler) |
| W-14 | offen | | |
| W-15 | zur Freigabe | michael/aenderungen-2026-11-08 | Afrika-Seite /afrika (Verein + MaMwaRi getrennt); blauer Knopf „Afrika-Projekte ansehen“ in der Startseiten-Box „Wo sind wir tätig“, Menüpunkt „Afrika“ oben und im Footer |
| W-16 | offen | | Barrierefreiheit gesamte Website prüfen (Tastatur, Screenreader, Formulare, Kontraste) – für Elias; Afrika-Kontraste 03.12. bereits verbessert |

Statuswerte: offen · in Arbeit · wartet auf Michael · zur Freigabe · erledigt (Datum).

## 8. Repo-Notizen (von Claude beim ersten Durchgang auszufüllen)

- Framework / Build: pnpm-Monorepo mit Turborepo, Next.js 14 (App Router), next-intl, Tailwind
- Hosting / Deployment: Vercel; `main` = live synergie.cc, jeder andere Branch = Vorschau-URL
- Wo liegen Texte, Bilder, Komponenten: Texte `packages/frontend/shared/internationalization/messages/at-AT.json` + `en.json`; Seiten `apps/frontend/src/app/[locale]/(landing-page)/`; Komponenten `packages/frontend/ui/src/landingPage/`; Bilder `apps/frontend/public/brand/`; SEO-Texte `(landing-page)/seo.ts`
- Formular-Backend (Anfrage, PV-Montage buchen): Kontakt `contact/form/Form.tsx` → `/api/contact/submitForm`; Buchung `contact/funnel/Funnel.tsx` → `/api/dashboard/submits`, `/api/contact/submitFunnel` (API = Bereich von Elias)
- Befehle (dev, build, test): `pnpm dev` (Port 3000), `pnpm lint`, `pnpm type-check`, `pnpm submit` (Pull Request an Elias)
