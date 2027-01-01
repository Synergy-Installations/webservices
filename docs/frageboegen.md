# Eigene Fragebögen, Einbetten und eigene PV-Konfiguratoren

Für Entwickler. Jede Firma baut sich Fragebögen selbst; die Antworten werden zu einer Anfrage in ihrem Bereich. Der Fragebogen und der PV-Konfigurator auf synergie.cc haben damit nichts zu tun und bleiben, wie sie sind.

Die Pfade gelten ab `packages/frontend/backend/dashboard/src` (B), `packages/frontend/ui/src` (UI) und `apps/frontend/src/app/[locale]/api` (API).

## Schalter

| Schalter                 | Wofür                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `questionnaires`         | alles hier. Dazu: Anfragen je Tag, Mindestzeit, Größe der Dateien                          |
| `questionnaireEmbed`     | die Fassung für andere Websites. Ohne ihn zeigt dort niemand etwas                         |
| `ownPvConfigurators`     | die Frage „PV-Konfigurator“ und eigene Fassungen davon. Aus: Die Frage fällt weg           |
| `keepQuestionnaireFiles` | schreibt unter jede Frage nach Dateien, dass sie mit der Anfrage bleiben und mit ihr gehen |

Neue Umgebungsvariablen gibt es nicht. `UPLOAD_TOKEN_SECRET` unterschreibt auch den Besuch (`B/forms/visit.ts`).

## Aufbau

- **Beschreibung** (`B/forms/definition.ts`): Seiten, Fragen, Bedingungen, Aussehen, Texte, was danach passiert. `readDefinition` nimmt alles und liefert etwas, das man zeigen kann. Ob es online gehen darf, sagt `publishProblems`.
- **Entwurf und Fassung:** Der Editor speichert nur den Entwurf. „Veröffentlichen“ legt eine Fassung an, die sich nie mehr ändert (`QuestionnaireVersion`). Wer angefangen hat, bleibt auf seiner Fassung. Die Anfrage merkt sich Fragebogen und Fassung (`submit.questionnaire`).
- **Schlüssel:** Jede Seite, Frage und Antwort hat einen festen Schlüssel. Umbenennen ändert ihn nicht, Kopien bekommen einen eigenen.
- **Antworten:** Browser und Server prüfen gleich (`B/forms/answers.ts`). Der Server lässt weg, was mit diesen Antworten niemand sehen konnte.
- **Speichern:** `B/forms/submitData.ts` schreibt die Antworten in derselben Form wie der Fragebogen der Website, `createSubmit` legt die Anfrage an. Deshalb lesen „Alle Angaben“, Filter, Kalender, Angebot und Vorlagen sie wie immer. Eine Frage, die einem Kernfeld zugeordnet ist (`B/forms/coreFields.ts`), liegt unter dessen `uid`.
- **Zahlen:** nur Summen je Tag (`B/forms/statistics.ts`), ohne Cookies und ohne Personen.

**Neue Art von Frage:** `B/forms/kinds.ts` (Name, Bedeutung), Standard und Leser in `definition.ts`, Prüfung in `answers.ts`, Speichern in `submitData.ts`, Feld in `UI/ownForms/fields.tsx`, Einstellungen in `UI/dashboard/forms/QuestionSettings.tsx`. `ownFormViews.test.ts` zeigt jede Art einmal an.

## Öffentliche Seiten

| Adresse                         | Was                                   |
| ------------------------------- | ------------------------------------- |
| `/f/<firma>/<kürzel>`           | die Seite, auch auf eigenen Adressen  |
| `/f/<firma>/<kürzel>/einbetten` | nur der Fragebogen, für den `iframe`  |
| `API/forms/<firma>/<kürzel>/…`  | die Routen dazu, alle mit `formRoute` |

- Die Firma steht in der Adresse. `formRoute` und `formPage` öffnen ihren Rahmen; unter der Adresse einer anderen Firma gibt es den Fragebogen nicht.
- Auf diesen Seiten gibt es kein Clerk, keine Cookies und keine Statistik der Website. Die Middleware setzt dafür die Kopfzeile `x-own-form` und entfernt sie, wenn sie von außen kommt.
- **Wer einbetten darf:** Die Middleware setzt `Content-Security-Policy: frame-ancestors`. Auf der Fassung zum Einbetten stehen die Websites, die beim Fragebogen angehakt **und** bei den Einstellungen der Firma eingetragen sind. Überall sonst steht `'self'`: Anmeldung, Dashboard und Website lassen sich nirgends einbauen.
- **Höhe:** Mit dem kleinen Skript fragt die Website nach der Höhe (`postMessage`). Beide Seiten prüfen, woher die Nachricht kommt (`B/forms/embed.ts`).
- **Der Code zum Kopieren** zeigt immer auf `https://synergie.cc`, damit das Hochladen von Dateien dort geht. Wird ein Fragebogen mit Dateien auch unter `<slug>.synergie.cc` oder einer eigenen Domain geöffnet, muss diese Adresse in `ALLOWED_ORIGIN` der Edge Script bei Bunny stehen (`B/storage/edge/README.md`).

**Missbrauch:** Grenzen je Anschluss (`own-form-…` in `B/rateLimit/limits.ts`), Obergrenze je Fragebogen und Tag mit einer E-Mail ans Büro, verstecktes Feld, Mindestzeit, Art und Größe der Dateien. Doppeltes Abschicken legt nur eine Anfrage an. In der E-Mail an den Kunden steht nichts, was jemand eingetippt hat: Die Adresse hat niemand geprüft.

**Dateien** aus eigenen Fragebögen liegen unter `user-upload/…/funnel/fragebogen-<Besuch>/`. Sie bleiben immer bei ihrer Anfrage und gehen mit ihr; `keepQuestionnaireFiles` der Firma sagt das auch dem Kunden. Die Frist von 30 Tagen gilt nur für den Fragebogen der Website (siehe „Dateien löschen“ in [dashboard-erweitern.md](dashboard-erweitern.md)).

**Paket:** `refuseWithoutRoom("questionnaires")` beim Anlegen und beim Zurückholen. Stillgelegte zählen nicht. Was Kunden schicken, wird deshalb nie abgelehnt.

## Eigene PV-Konfiguratoren

Es ist derselbe Konfigurator (`UI/pvConfigurator`). Was eine Firma daran ändert, kommt über `PvSetupProvider` (`setup.tsx`); ohne ihn ist er wie auf synergie.cc.

- **Einstellungen:** `B/pvConfigurator/options.ts` (Länder, Gebiet, Module, Speicher, Zusatzleistungen, Preisanzeige, Annahmen, Texte). Gespeichert wird in `PvConfigurator`, gelesen über `configuratorStore.ts`. „Speichern“ gilt sofort in jedem Fragebogen, der ihn zeigt; auf anderen Servern nach höchstens einer halben Minute.
- **Im Plan** steht das alles in `plan.own`. So sehen Kunde und Büro dieselben Zahlen, auch wenn sich der Konfigurator später ändert. Der Server gleicht jeden Plan zuerst mit `fitPlan` ab: Was die Firma nicht anbietet, fällt weg.
- **Standard:** Eine PV-Frage ohne eigenen Konfigurator nimmt den Standard, mit der Preisliste der Firma von „PV-Preise“.
- **Preise** rechnet nur der Server. Besucher sehen sie genau, als Spanne oder gar nicht; die Preisliste und die Preise der Zusatzleistungen verlassen ihn nie. In der E-Mail ans Büro steht der genaue Preis.
- **Luftbild:** kommt von basemap.at und kennt nur Österreich. In anderen Ländern, und wenn jemand auf der Karte außerhalb landet, werden Maße eingegeben.

### Preisliste

Eine JSON-Datei je Konfigurator. „Muster-Datei herunterladen“ liefert die richtige Form ohne Preise (`samplePriceList.ts`). Alle Beträge sind netto in Euro.

| Feld       | Inhalt                                                                                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stand`    | Datum der Preise, `JJJJ-MM-TT`                                                                                                                           |
| `KW`, `ST` | Stufen für Leistung (kWp) und Speicher (kWh), aufsteigend; `ST` beginnt bei 0. Dazwischen wird gerechnet                                                 |
| `CONS`     | Alle Dacharten aus der Muster-Datei, genau so geschrieben. Fehlt eine oder ist eine unbekannt, wird die Datei abgelehnt                                  |
| `P`        | `P[Privat oder Firma][System][Stufe KW][Stufe ST]` = vier Beträge: Module und Unterkonstruktion, Technik, Speicher, Planung. „System“ ist frei benennbar |
| `C`        | `C[Privat oder Firma][System]` = Aufpreis je kWp, einer je Dachart in der Reihenfolge von `CONS`                                                         |

## Einrichten

1. `pnpm db:ensure-indexes` einmal ausführen (neue Sammlungen: `Questionnaire`, `QuestionnaireVersion`, `QuestionnaireDay`, `PvConfigurator`).
2. Schalter einschalten, dann unter „Einstellungen“ → „Fragebögen“ die Datenschutzseite und die Websites eintragen. Ohne Datenschutzseite lässt sich nichts veröffentlichen.

## Tests

- `B/forms/__tests__/`, `B/pvConfigurator/__tests__/`: Regeln, Prüfung, Speicher zweier Firmen.
- `apps/frontend/src/lib/publicForms/__tests__/ownForms.test.ts`: vom Öffnen bis zur Anfrage auf den echten Routen, auch mit PV-Konfigurator.
- `ownFormViews.test.ts`: jede Frage, der Editor und der eigene Konfigurator als HTML.
- `apps/frontend/src/lib/address/__tests__/middleware.test.ts`: Kopfzeilen und `frame-ancestors`.
