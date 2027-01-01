# Das Dashboard erweitern: Schalter, Bereiche, Ereignisse, Grenzen

Für Entwickler. Wo eine neue Funktion sich einträgt, damit sie überall dazugehört. Jede Stelle ist eine kleine Datei für sich; so ändern zwei Aufträge nie dieselbe.

Die Pfade gelten ab `packages/frontend/backend/dashboard/src` (B), `packages/frontend/ui/src/dashboard` (U) und `apps/frontend/src/app/[locale]/api/dashboard` (API). Neue Themen haben ihren Ordner schon in den `exports` beider `package.json`: `companies`, `builder`, `billing`, `forms`, `portal`, `daily`. Tags für den Store (`api.ts`) und Arten im Änderungsprotokoll (`B/auth/audit.ts`, deutsche Namen in `U/audit/auditDisplay.ts`) sind ebenfalls angelegt.

## Schalter

Je Thema eine Datei in `B/platform/features/`. Alles startet mit `startsOn: false`. `inProgress: true` zeigt „Noch in Arbeit“; die Zeile kommt weg, wenn die Funktion fertig ist.

`operatorOnly: true` heißt: Es geht um die Plattform. Nur der Betreiber schaltet, und es gilt in jeder Firma. `isFeatureOn`, `requireFeature` und `useFeatures` berücksichtigen das von selbst.

## Bereich in den Einstellungen, Betreiber-Seite, persönliche Seite

Drei Listen mit derselben Bauart (`Section` in `U/shared/sections/section.ts`):

| Seite                                    | Ordner                 |
| ---------------------------------------- | ---------------------- |
| `/dashboard/einstellungen/<key>`         | `U/settings/sections/` |
| `/dashboard/betreiber/<key>`             | `U/operator/sections/` |
| `/dashboard/ich/<key>` (für jede Person) | `U/personal/sections/` |

```ts
export const regeln: Section = {
  key: "regeln",
  name: "Regeln",
  description:
    "Wenn etwas passiert, erledigt das Dashboard den nächsten Schritt.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "automations",
  Content: lazy(() => import("../../builder/RulesEditor")),
};
```

- Die geplanten Bereiche gibt es schon. Es fehlt nur `Content` (Standard-Export einer Komponente ohne Eigenschaften). Name und Satz stehen auf der Seite, `Content` beginnt darunter.
- Hat ein Bereich mehrere Teile mit eigenen Schaltern, steht statt `feature` die Liste `oneOf`: Er ist da, solange einer davon an ist.
- Ohne `Content` steht dort „Daran wird noch gearbeitet“, solange der Schalter an ist. Ohne `Content` und ohne `feature` ist der Bereich nicht da.
- Ein neuer Bereich kommt zusätzlich in die `index.ts` seines Ordners; dort steht die Reihenfolge.
- Seiten unter einem Bereich, zum Beispiel `/dashboard/betreiber/firmen/<id>`, sind normale Seiten: `betreiber/firmen/[id]/page.tsx`. Sie stehen neben der Liste, wo sonst `Content` steht.
- `allowed` entscheidet nur, was man sieht. Die Rechte prüfen die Routen. Routen des Betreibers liegen unter `API/operator/` und nehmen `operatorRoute`.
- Das Menü zeigt „Einstellungen“ und „Betreiber“, sobald jemand mindestens einen Bereich davon hat, das Personen-Menü ebenso „Persönliche Einstellungen“.

## Ereignisse

`B/platform/eventNames.ts` zählt auf, was passieren kann, mit deutschen Namen und den Kennungen, die mitkommen. Empfänger tragen sich in `B/platform/eventReceivers.ts` ein:

```ts
{
  name: "automations",
  events: "all", // oder ["offerAccepted", "taskDone"]
  feature: "automations",
  receive: async (event) =>
    (await import("../builder/runAutomations")).runAutomations(event),
}
```

- Empfänger laufen in der Firma, in der es passiert ist, nach dem Speichern. Alle zusammen haben 10 Sekunden.
- Scheitert einer, merkt die Person nichts davon; es steht im Fehlerbericht.
- Ein Ereignis enthält nur Kennungen. Den Rest liest der Empfänger selbst.
- Ein neues Ereignis: in `eventNames.ts` eintragen, nach dem Speichern `await emitEvent("name", { submitId, byUserId, … })` aufrufen, die Stelle in `events.test.ts` ergänzen. Nie innerhalb einer Transaktion.
- Rechnungen an andere Firmen (`Invoice.isForJob`) lösen keine Ereignisse aus: Ihr `submitId` ist ein Auftrag, kein Projekt der eigenen Firma.

## Rechnungen und Geld

- Eine freigegebene Rechnung ändert sich nie. Was danach kommt, steht daneben: Zahlungen in `payment`, Verschicktes in `invoiceLetter`. Gerechnet wird in `B/closing/payments.ts`, gelesen und geschrieben in `paymentStore.ts`.
- `Invoice.paidAt` setzt nur `paymentStore.ts`. Sobald alles da ist, kommt einmal `invoicePaid`.
- Der Kontoauszug (`B/closing/bankStatement.ts`) wird bei jedem Schritt neu mitgeschickt und nicht gespeichert. Gegen doppeltes Einlesen steht bei der Zahlung nur ein Abdruck der Zeile.
- Der QR-Code entsteht in `B/pdf/qrCode.ts` ohne Bibliothek, der Inhalt in `B/closing/transferCode.ts`.

## Auswertung

- Gezählt wird in `B/closing/evaluation.ts` (nur rechnen), gelesen in `evaluationData.ts`. Eine neue Frage ist ein weiterer Abschnitt mit Zeilen aus `evaluationRow({ key, label, amount, unit, … })`.
- Vergleich und CSV kommen von selbst dazu. Dafür braucht jede Zeile einen festen `key` und eine Zahl in `amount`.
- `evaluate` bekommt nur die Anfragen, die die Person lesen darf. Alles andere, etwa Rechnungen und Stunden, zählt nur, wenn seine Anfrage dabei ist.

## Mitteilungen

Alles, was Personen erfahren sollen, geht durch `B/daily/notify.ts`. Dort entscheidet sich für jede Person, ob es hinter der Glocke steht, ob eine E-Mail sofort oder gesammelt kommt und ob gerade Ruhezeit ist.

- **Ohne eigene E-Mail:** `await announce({ to, notices: [{ occasion, text, path, submitId, key }] })`. Wer eine E-Mail möchte, bekommt den Satz mit einem Link.
- **Mit eigener E-Mail:** `const mailNow = await tell({ to, notices })` und die E-Mail dann nur an diese Personen schicken. Ist „Mitteilungen“ aus, sind das alle: Es bleibt wie früher (`noticeRoutes.test.ts` vergleicht das).
- **Aus einem Ereignis:** ein Eintrag in `NEWS` (`B/daily/noticeReceiver.ts`) und der Name in `eventReceivers.ts`.
- Anlässe mit Namen und Standard stehen in `OCCASIONS` (`B/daily/notices.ts`). Derselbe `key` ersetzt den älteren Eintrag, damit zehn Nachrichten eine Zeile sind. Im Text steht nie, was jemand geschrieben hat.
- E-Mails an eine Adresse statt an eine Person (Büro, Händler, Kunden zu Angebot und Termin) gehen weiter direkt über `sendDashboardMail`.
- **App:** `deliver(channel, delivery)` (`B/daily/deliver.ts`) kennt `"email"` und `"app"`. Für die App verschickt `B/daily/appChannel.ts`: höchstens eine Mitteilung auf einmal, mit einem festen Satz je Anlass ohne Namen (`B/push/notice.ts`) und einem Link, der die Firma nennt. Will ein Anlass am Handy mehr sagen, trägt er `phone` (`"bookingMoved"` …). In der Ruhezeit und bei stummen Projekten wird sie nicht aufgerufen. Direkt an `sendPush` geht nichts, sonst gelten die Einstellungen der Person nicht.
- Gesammelte E-Mails verschickt der Hintergrundjob `notices` (`B/trigger/notices.ts`) jede Stunde. Ohne ihn bleiben sie liegen.

## Unterschreiben

`documents/signatures.ts`: Was unterschrieben wird, steht als `SignedContent` noch einmal vollständig im `SignedDocument`, samt Prüfsumme. Die Seite zeigt genau das, das PDF entsteht nur daraus. Danach lässt das Modell keine Änderung mehr zu, außer das PDF einmal einzutragen. Eine weitere Art kommt in `SIGNED_KINDS`, `SIDES_OF` und `openSignable` (`signatures/_signatures.ts`), in der Oberfläche genügt `<SignPanel kind=… itemId=… />`. PDF, Mappe, Aufgaben und E-Mail macht `finishSigned.ts`. Es läuft nach dem Speichern der Unterschrift und darf scheitern.

## Dateien löschen

- Der Speicher-Schlüssel ist nur im Hintergrundjob, nie im Dashboard. Soll eine Datei weg, dann `await askForRemoval([filePath])` (`B/storage/fileRemoval.ts`), bevor der letzte Eintrag dazu verschwindet.
- Jede Nacht löscht der Job `remove-files` (`B/trigger/removeFiles.ts`), was nirgends mehr vorkommt. Er braucht `MONGODB_URI`, `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_REGION` und `BUNNY_STORAGE_ACCESS_KEY`. Fehlen sie, warten die Dateien.
- Wer eine Anfrage löscht, braucht nichts dazuzutun: `B/storage/submitDeletion.ts` merkt ihren ganzen Ordner vor, auch was hochgeladen und nie gespeichert wurde. In der Nacht darauf sieht der Job nach, ob die Anfrage wirklich weg ist, und lässt stehen, was woanders noch verwendet wird. Er fasst nur Ordner von Anfragen der eigenen Firma an und die Dateien, die der Kunde mit dem Fragebogen geschickt hat, nie die Bilder der Website.
- Merkt sich etwas Neues den Pfad einer Datei, gehört es in die Liste `HOLDERS` derselben Datei. Sonst geht die Datei mit einer Nachricht verloren, an der sie auch hing. `fileHolders.test.ts` findet Felder, die fehlen: entweder in `HOLDERS` eintragen oder dort mit dem Grund, warum keine Datei drinsteht.
- **Dateien, die Claude im Fragebogen der Website liest** (`funnel-uploads/…`), löscht der Job `funnel-upload-cleanup` nach höchstens 30 Tagen. Ausgenommen ist, was in `keptUploads` einer Anfrage steht. Der Schalter `keepQuestionnaireFiles` entscheidet über drei Dinge zugleich, alle über `uploadNoticeNow` (`B/storage/uploadNoticeStore.ts`): den Hinweis beim Hochladen, den Satz auf der Datenschutzseite und ob eine neue Anfrage ihre Dateien behält.
  - Die drei Seiten entstehen bei jedem Aufruf neu (`force-dynamic`) und geben dem Fragebogen den Hinweis samt Unterschrift mit. Mit der Einwilligung kommt beides zurück. `uploadsToKeep` behält nur, was unter dem neuen Hinweis hochgeladen wurde, wenn die Unterschrift stimmt und der Schalter beim Absenden noch an ist.
  - Später ändert sich daran nichts: Ausschalten gilt nur für neue Dateien, Einschalten nicht für alte.
  - Der Job liest zuerst für alle Firmen, was bleiben muss. Geht das nicht, löscht er in dieser Nacht nichts und schlägt fehl. Er braucht deshalb auch `MONGODB_URI`. Mit `FUNNEL_UPLOAD_CLEANUP=dry-run` zählt er nur: `files` und `directories` würden gehen, `kept` bleibt.
  - Ändert sich der Wortlaut, dann an beiden Stellen: `UPLOAD_HINTS` (`UI/shared/funnel/DefaultFunnel.tsx`) und 8.7 samt `variants.uploadsKept` in beiden Sprachdateien der Website. Das Datum „Stand“ auf der Datenschutzseite ändert sich nicht von selbst.
- `pnpm db:count-leftovers` zählt je Firma, was früher gelöschte Anfragen zurückgelassen haben. Es ändert nichts.

## Suche

`B/daily/searchIndex.ts` hält je Anfrage, Kontakt und Datei einen Eintrag mit den Wörtern darin. `projectRoute` merkt nach jeder Änderung vor, dass eine Anfrage neu gelesen werden muss (`markForSearch`); wer außerhalb einer solchen Route etwas an einer Anfrage ändert, ruft das selbst auf. Neue Inhalte: in `searchIndex.ts` lesen und in `searchStore.ts` sagen, wer sie finden darf. Jede Suche prüft die Rechte beim Finden, nicht beim Speichern.

## Hilfe

Neue Seite oder neue Funktion? Dann auch ein Thema oder einen Absatz in `U/daily/help/topics.ts`: höflich, kurz, mit den Wörtern vom Bildschirm und mit der Funktion, die eingeschaltet sein muss. Das Englische kommt dazu (siehe „Zwei Sprachen“). Das „?“ neben der Überschrift bringt `PageShell` mit; Seiten ohne `PageShell` setzen `<HelpLink />` selbst. Mehr in `docs/firmen.md`, „Hilfe und Neuigkeiten“.

## Rundgang

Der Rundgang (`tour`) besteht nur aus Einträgen in `B/tour/chapters.ts`. Die Oberfläche (`U/tour/`) weiß nicht, was ein Kapitel zeigt.

- **Ein neues Kapitel:** ein Eintrag mit Titel, den Versionen (`kinds`), der nötigen Funktion und den Schritten. Jeder Schritt hat eine Seite, eine Stelle und ein Ziel: eine Seite ist offen, etwas wurde gedrückt, etwas wurde gespeichert (Name der Mutation) oder der Assistent hat geantwortet. Erst dann geht es weiter; auslassen lässt es sich immer.
- **Die Stelle** ist `data-tour="name"` am Element. Fehlt sie auf allen Seiten, schlägt `places.test.ts` an. Ist sie nur gerade nicht zu sehen, sagt es der Rundgang und lässt einen weitergehen.
- **Die gespeicherte Antwort** steht in `B/tour/answers.ts`, das Englische in `en/pages/tour.json`. Claude wird nur im Gespräch des Beispielprojekts gefragt und nur so oft, wie es der Schalter erlaubt.
- **Karten sind Übungen:** Im Gespräch des Beispielprojekts führt `assistant/decision` nur aus, was im Beispielprojekt bleibt (`staysInSample`, `B/portal/sampleRules.ts`). Alles andere bekommt den Zustand `practised`.
- **Das Beispielprojekt** sendet nichts (`mayTryInSample`) und zählt nirgends (`NOT_SAMPLE`). Wer eine neue Auswertung, einen neuen Lauf oder einen neuen Versand baut, lässt es aus und prüft das in einem Test.
- **Der Stand** gehört der Person (`PersonalSetup.tour`). `tour/people` gibt Administratoren nur fertig oder nicht.

## Importieren

„Einstellungen“ → „Importieren“ (`dataImport`, `B/dataImport/`). Ein Import (`ImportRun`) geht durch diese Schritte: Dateien da → öffnen → ansehen → übernehmen → fertig, und auf Wunsch zurück. Die Zeilen stehen in Stücken daneben (`ImportPiece`), was angelegt oder geändert wurde in `ImportEntry`.

- **Ein neues Feld:** eine Zeile in `OWN_FIELDS` (`targets.ts`) mit Namen, Art, Wörtern für die Überschrift und einem erfundenen Beispiel. Damit gibt es das Feld in Vorschau, Vorlage und beim Assistenten. Was daraus wird, steht in `plan.ts` (prüfen, rein) und `applyRows.ts` (speichern).
- **Ein neues Ziel:** dazu `IMPORT_TARGETS`, das Suchen nach Vorhandenem in `known.ts` und das Zurücknehmen in `undoImport.ts`. Dort steht je Ziel, was jemand inzwischen damit gemacht haben kann; solange etwas davon da ist, bleibt der Eintrag.
- **Zweimal derselbe Schritt:** Jede Zeile hat eine feste Id (`ids.ts`). Bricht der Server mitten in einem Stück ab, legt der nächste Versuch nichts doppelt an. Wer hier etwas speichert, nimmt diese Id.
- **Nichts geht hinaus:** Alles läuft in `duringImport` (`B/platform/viaImport.ts`). Ereignisse daraus tragen `viaImport: true`, und kein Empfänger bekommt sie. Nur wer bei `eventReceivers.ts` `alsoImported` angibt, bekommt sie doch. Auch später nicht: `B/builder/pastEvents.ts` findet nichts, was ein Import angelegt hat, und „für jedes offene Projekt“ (Regeln und Abläufe) lässt Projekte mit `importId` aus. Was jemand danach im Dashboard in so einem Projekt tut, zählt wie überall.
- **Zurücknehmen** löscht nur, was in `ImportEntry` dieses Imports als angelegt steht, und stellt Ergänztes zurück. Womit schon gearbeitet wird, das bleibt immer. Was seither nur geändert wurde, geht nur mit, wenn die Person das ankreuzt (`undoChanged`).
- **Was Claude bekommt:** beim Zuordnen nur Überschriften und höchstens fünf Beispiele je Spalte, ohne Telefon, E-Mail, IBAN und UID. Beim Lesen von PDF und Fotos den ganzen Inhalt; das sagt die Seite vorher. Jeder gelesene Wert aus einem Text muss dort wirklich stehen, sonst bleibt er leer.
- **Rechnungen aus einem Import** haben `importId` und `ONLY_AN_ENTRY` (`B/closing/invoice.ts`): kein PDF, kein Verschicken, kein Storno. Sie zählen nicht als Umsatz, und der eigene Nummernkreis überspringt ihre Nummern.
- **Grenzen:** `limits.ts` (25 MB je Datei, 60 MB zusammen, 25.000 Zeilen). Formeln und Makros werden nie ausgeführt, gelesen wird nur der gespeicherte Wert.

## Zwei Sprachen

Das Dashboard gibt es auf Deutsch (`/at-AT/…`) und Englisch (`/en/…`). Der deutsche Text steht im Code und ist zugleich der Schlüssel; das Englische dazu steht in `B/language/en/`. Auf deutschen Seiten wird nichts nachgeschlagen und nichts geladen.

```tsx
const t = useT(); // U/shared/language/useT.ts, nur in "use client"
<h1>{t("Meine Firma")}</h1>
<p>{t(`Noch ${days} Tage`)}</p>
```

**Neuer Text, drei Schritte:**

1. In `t(…)` setzen, dort wo er angezeigt wird. Namen in Listen (`OFFER_STATUS`) und Sätze aus reinen Funktionen bleiben deutsch und kommen erst in der Seite durch `t` (`t(OFFER_STATUS[status])`, `t.all(OFFER_STATUS)` für eine Auswahl). Was Routen als `error` oder `fields` antworten, übersetzt der Wrapper, auch den Satz aus einem eigenen Fehler (`new OfferError("…")`).
2. Eine Zeile in `en/pages/<Bereich>.json`, oder in `en/server/<Bereich>.json`, wenn ihn nur der Server sagt. Die Wörter dafür stehen in `docs/begriffe.md`.
3. `pnpm exec vitest run apps/frontend/src/lib/__tests__/language.test.ts`. Der Test nennt jeden Text ohne `t`, ohne Englisch oder ohne Verwendung, mit Datei und Zeile.

**Nie durch `t`:** was jemand geschrieben hat (Projekte, Schritte, eigene Felder, Rollen, Nachrichten, Fragebögen, Pakete), und nichts, was gespeichert wird. Kann man einen Namen von uns überschreiben, hilft `ourWords(text, unsere, t)`: Übersetzt wird nur, solange er noch unverändert ist.

**Sätze mit Werten** passen als Muster auf den fertigen Satz. Ein Name bleibt, wie er ist.

| Im Katalog                          | Heißt                                                            |
| ----------------------------------- | ---------------------------------------------------------------- |
| `"Noch {} Tage": "{} days left"`    | der Reihe nach                                                   |
| `"Von {} an {}": "To {2} from {1}"` | nach Nummer; nicht mit `{}` mischen                              |
| `"Status: {}": "Status: {1t}"`      | der Wert ist selbst ein Text von uns                             |
| `"Es fehlt: {}": "Missing: {1l}"`   | eine Liste von uns, mit Beistrich getrennt                       |
| `"Fällig am {}": "Due on {1d}"`     | ein Tag oder Monat in Worten                                     |
| `"Anlage#Datei": "Attachment"`      | zweite Bedeutung: `t("Anlage", "Datei")`, im Muster `{1t#Datei}` |

- Immer ganze Sätze. `${count} ${count === 1 ? "Tag" : "Tage"} offen` ist einer, der Test macht daraus zwei Muster. Aus Stücken zusammengesetzte Sätze lassen sich nicht übersetzen.
- Ein Link mitten im Satz: `inParts(t("Mehr in der <1>Hilfe</1>."), (words) => <Link …>{words}</Link>)`.
- Mischt eine reine Funktion unsere Wörter mit denen von Leuten, bekommt sie `t: Translate = asWritten` als letztes Argument. Auf dem Server gibt es dafür `say(…)` (`B/language/serverLanguage.ts`).
- Adressen der API im Browser außerhalb von RTK Query: `apiPath("/api/…")`, sonst antwortet der Server deutsch.
- Zahlen und Tage in Ziffern bleiben gleich (31.12.2026, 1.234,50 €).

**Mails und Mitteilungen** gehen in der Sprache hinaus, die für den Empfänger gilt: eigene Wahl, sonst die seiner Firma (`inTheirLanguage`, `B/helper/api/email/mailLanguage.ts`). Wer kein Konto hat, bekommt Deutsch. Auf dem Handy gilt dasselbe (`B/daily/appChannel.ts`). Eine neue Mail baut ihren Inhalt deshalb mit `inTheirWords(({ t, link }) => …)` (`mailLayout.ts`): Sätze mit `t`, Adressen mit `link`, Worte von Leuten mit `typed`.

**Der Assistent:** Was auf einer Karte steht, geht durch `say`, wo die Karte entsteht: Titel, Knopf, Bezeichnungen, Bedeutung und Werte, die von uns sind. Listen von Änderungen bekommen `say` als letztes Argument (`definition.changes(before, value, roles, say)`). Eine Karte behält die Sprache, in der sie gemacht wurde. Beschreibungen der Werkzeuge und Anweisungen an Claude bleiben deutsch. Der Test kann beides nicht unterscheiden und prüft in diesen Dateien nur, was durch `say` geht, und den `status` eines Werkzeugs. Ein vergessenes `say` finden dafür `assistantCards.test.ts` und `assistantAreas.test.ts`: Sie machen jede Karte auch auf Englisch. Claude antwortet in der Sprache der Person, im Zweifel in der Sprache der Seite; die steht bei jeder Frage dabei, nicht in den festen Anweisungen (sonst gäbe es zwei Zwischenspeicher).

**Auf Deutsch bleiben** in dieser Runde: PDFs und Briefe, Tabellen für Excel, Kalender-Dateien, Anweisungen an Claude, fertige Vorlagen (Schritte, Fragebögen, Mails an Kunden) und der Text von Seiten der Website. Jede Ausnahme steht mit ihrem Grund in `apps/frontend/src/lib/__tests__/germanOnly.ts`. Eine neue Ausnahme nur, wenn der Text wirklich nie auf einer englischen Seite steht.

## Assistent

Der Assistent benutzt dieselben Routen wie die Seiten, mit der Anmeldung der Person. Er kann darum nie mehr als sie. `assistantRoute` legt die Firma fest; Gespräch, Dateien, Verbrauch und Grenze gehören dieser Firma. Ein Projekt einer anderen Firma beantwortet er als Gast (`API/assistant/_elsewhere.ts`).

**Gespräche.** Das laufende liegt in `assistantChats` (eines je Person und Anfrage), frühere in `assistantPastChats`; „Weiterführen“ tauscht die beiden (`B/assistant/pastChats.ts`). Der Verlauf bleibt dabei Zeichen für Zeichen gleich. Wie lange beides bleibt, steht in `keeping.ts` und `keepingStore.ts`: je Firma, mit einer Ausnahme je Anfrage (`assistantKeep`), gezählt ab der letzten Nachricht. `expiresAt` leer heißt: kein Ablauf. Wird eine Frist kürzer, antwortet die Route mit 409 und der Zahl, die sofort wegfiele; erst mit derselben Zahl als `confirmed` wird gespeichert. Was ein Administrator bei `assistantOfficeReads` lesen darf, schneidet `officeReads.ts` zu: nur Fragen, über denen der Hinweis stand (`noticed`), und nur, was die Person selbst sieht.

**Werkzeuge kosten bei jeder Frage.** Darum sind nur die häufigsten immer dabei. Die übrigen stehen in Bereichen (`ASSISTANT_AREAS`, `B/assistant/dashboard/areas.ts`). Claude sieht davon einen Satz und holt sich die Werkzeuge eines Bereichs mit `bereich_oeffnen`, wenn eine Frage sie braucht.

Neue Seite oder neue Route? Dann:

1. **Lesen:** eine Zeile in einem `readingTool` (`API/assistant/_areas/…`): Name, Satz für Claude, Route, und mit `pick` nur, was für eine Antwort nötig ist. Telefonnummern, E-Mail-Adressen, IBAN und UID nimmt `readable` heraus. Die Zeile kommt in `assistantReadings.test.ts`, mit allen, die sie lesen dürfen.
2. **Ändern:** ein Eintrag in `PROPOSAL_ROUTES` (`B/assistant/proposalRoutes.ts`) mit Route, Methode und den Feldern, die mitgehen dürfen, und ein `proposeTool`, das die Karte füllt. Es ändert selbst nichts; erst der Klick ruft die Route auf, und die prüft noch einmal.
3. **Gewicht:** Was freigibt, verschickt oder Einstellungen ändert, bekommt `weight: "one"`: eine eigene Karte mit einem Satz, was geschieht, wen es betrifft und ob es sich zurücknehmen lässt. Löschen, Rechte und was sich nicht zurücknehmen lässt bekommt `"two"` und fragt nach dem Klick noch einmal. Mehrere solche Karten auf einmal gibt es nicht. Die Karte kommt in `assistantAreas.test.ts`, mit jemandem, der es nicht darf, und jemandem aus einer anderen Firma.
4. **Neuer Bereich:** ein Schlüssel in `ASSISTANT_AREAS` und die Werkzeuge mit `inArea` in `API/assistant/_tools/index.ts`.

**Nie auf der Liste:** Zahlungsmittel und Bankdaten, Bestellen und Kündigen eines Abos, Zugang für Hilfe, einen Schutz ausschalten, eine Firma schließen, für jemand anderen annehmen oder unterschreiben, Konten löschen. Dafür verlinkt er auf die Seite. `proposals.test.ts` hält das fest.

Was in Nachrichten, Dateien, Fragebögen und Texten anderer Firmen steht, geht als `<material>` an Claude und ist nie eine Anweisung. Jede Änderung über eine Karte steht im Änderungsprotokoll mit `via: "assistant"` (`B/platform/viaAssistant.ts`).

Ob Claude mit den Werkzeugen gut antwortet, zeigen nur echte Fragen (`B/assistant/__tests__/fragen/dashboard.ts`). Sie kosten Geld und laufen darum nur auf Wunsch:

```sh
ASSISTANT_REAL=1 ANTHROPIC_API_KEY=… pnpm exec vitest run apps/frontend/src/lib/dashboard/__tests__/assistantQuestions.test.ts
```

## Tests mit echten Routen

`apps/frontend/src/lib/dashboard/__tests__/dailyWorld.ts` baut zwei Firmen mit Personen und Projekten im Speicher auf. `world.call("mario", route, params, { body })` ruft eine echte Route als diese Person auf. So lässt sich zeigen, dass niemand sieht, was er nicht sehen darf.

## Grenzen

`B/billing/limits.ts`: `companyLimits()` sagt, was eine Firma nach ihrem Paket darf, `requireRoom(room, amount)`, ob noch Platz ist. Unbegrenzt ist alles für den Betreiber, für Firmen ohne Paket (außer sie haben sich selbst angelegt, siehe `docs/abos.md`) und solange „Abos“ ausgeschaltet ist. In Routen, nach den Rechten und vor dem Speichern:

```ts
const full = await refuseWithoutRoom("projects");
if (full) return full;
```

| Grenze           | Wird gefragt                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `users`          | wenn jemand zum ersten Mal Rechte oder ein Team bekommt (`admin/users/[id]`, Antrag eines Montageteams) |
| `projects`       | „Neue Anfrage“ von Hand, Import (vorher und bei jedem Stück)                                            |
| `storage`        | beim Hochladen im Dashboard, `amount` in Bytes                                                          |
| `assistant`      | vor jedem Aufruf von Claude über `askClaude`                                                            |
| `questionnaires` | beim Anlegen, Kopieren und Zurückholen eines Fragebogens (`docs/frageboegen.md`)                        |

Wer nur zu einem Projekt eingeladen wird, ist Gast und zählt nicht. Was Kunden von außen schicken (Fragebögen der Website samt Dateien), wird nie abgelehnt, sonst ginge es der Firma verloren. `companyLimits()` sagt auch, ob eine eigene Domain (`ownDomain`) und Single Sign-on (`singleSignOn`) dabei sind und welche Funktionen das Paket erlaubt (`features`, `null` heißt alle).

Etwas anderes sind die Grenzen gegen Missbrauch: Routen, die lange rechnen oder Geld kosten, sagen das im Wrapper mit `costs` (`docs/betrieb.md`).

Alles Weitere zu Paketen, Zahlungen und Stripe steht in `docs/abos.md`. Eine Seite mit Preisen fragt `useIsApp()` (`U/billing/inApp.ts`): In den Apps steht nichts vom Kaufen. Zur Preisseite verlinkt nur `PricingLink`. Lehnt eine Route etwas wegen des Pakets ab, endet der Satz mit `PLAN_HINT` (`B/billing/planHint.ts`); in den Apps fällt er weg, auch auf Englisch (`ENGLISH_PLAN_HINTS`, gleich wie im Katalog).

## Baukasten: was eine Firma selbst einstellt

Alles, was eine Firma selbst einrichtet, hat dieselbe Bauart. Ein **Teil** ist ein Eintrag in `SETUP_PARTS` (`B/builder/setupParts.ts`) mit einem toleranten Leser (`read`), einer Prüfung (`parse`) und den Änderungen in Worten (`changes`). Dazu je eine Zeile in `TAGS` (`B/store/slices/api/builder.ts`) und in `API/_settingIds.ts` (die Kennung im Änderungsprotokoll, nie eine zweimal). Danach kann der Teil alles, was die anderen können: speichern mit Schutz vor gleichzeitigem Ändern, Änderungsprotokoll, Verlauf mit Zurückholen, und mit `inPackage: true` geht er in der Datei für andere Firmen mit.

- **Lesen am Server:** `await loadSetup("menu")` (`B/builder/setupStore.ts`), eine halbe Minute im Speicher. Fehlt die Datenbank, gilt der Standard.
- **Seite:** `useSetupDraft("menu")` liefert `value`, `change`, `errors` und `row` für `<SaveRow {...draft.row} />`. Links ändern, rechts ansehen: `<WithPreview preview={…}>`.
- **Prüfen gegen die Datenbank, Folgen eines Speicherns:** `FOLLOWS` in `B/builder/saveSetup.ts`.
- **Was in der Datei nicht mitgeht oder beim Übernehmen nichts überschreibt:** `B/builder/exchange.ts`. Personen, Schlüssel, Kunden, Firmendaten und Preise gehen nie mit.

| Teil            | Wo                                  | So hängt man sich an                                                                                                                                  |
| --------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Startseite      | `U/builder/homeTiles.ts`            | eine Kachel in `HOME_TILES`, ihr Name in `B/builder/listNames.ts`                                                                                     |
| Menü, Reiter    | `B/builder/listNames.ts`            | neue Punkte dort benennen, dann lassen sie sich umbenennen und ausblenden                                                                             |
| Eigene Felder   | `B/builder/customFields.ts`         | Werte nur über `customValueStore.ts` und `readValue`/`parseValues`; Eingabe `U/builder/fields/FieldInput.tsx`. `"contact"` ist als Ziel schon da      |
| Rollen          | `B/builder/roles.ts`                | Rollen geben Rechte und ordnen die Ansicht; geprüft werden immer die Rechte, nie die Rolle                                                            |
| Texte           | `B/builder/texts.ts`                | Eintrag mit Standard und Platzhaltern; `await ownText("key")` als letztes Argument der E-Mail                                                         |
| Regeln          | `B/builder/rules.ts`                | siehe unten                                                                                                                                           |
| Abläufe         | `B/processes/`                      | siehe unten                                                                                                                                           |
| Vorlagen        | `B/templates/templateDefinition.ts` | Bedingungen fragen nach eigenen Feldern und nach Antworten: `answersByKey` (`B/builder/answerValues.ts`) gibt sie nach dem Schlüssel der Frage zurück |
| Verlauf         | `B/builder/history.ts`              | ältere Einstellungen: `OTHER_AREAS`, beim Speichern `withHistory(…)`                                                                                  |
| Startpaket      | `B/builder/packages.ts`             | `applyStarter(company)` läuft nach dem Anlegen einer Firma                                                                                            |
| Text für Claude | `B/builder/assistantText.ts`        | `(await loadSetup("assistant")).text`; nur Wissen, nie eine Anweisung mit Rechten                                                                     |

Rollen und ausgeblendete Funktionen ändern nur, was man sieht. Wer etwas darf, entscheiden weiter die Rechte in den Routen.

**Vorgaben des Betreibers.** Funktionen gelten in Ebenen: Standard im Programm, Vorgabe des Betreibers je Art der Firma, Abo, Wahl der Firma (`resolveFeatures`). `state.blocked` sagt, warum eine Firma etwas nicht ändern kann. Das Abo kommt aus `companyLimits().features` (`null` heißt alles). `companyLimits()` darf deshalb selbst nie `loadFeatures()` aufrufen.

**Leistungen.** Was eine Firma anbietet, ist der Teil `services` (`B/services/definition.ts`), die mitgelieferten stehen in `B/services/shipped.ts`. Ein Projekt merkt sich `services: [{ key, name }]`; ohne Angabe ist alles wie ohne die Funktion, und gezählt wird es als Photovoltaik (`serviceKeysOf`).

- **Was gehört zu diesem Projekt?** `chosenServices`, `stepsForProject`, `projectStepText`, `measuresOfProject` (`B/services/serviceStore.ts`). Rein: `requirementsFor`, `measureOf`, `durationOf`, `textForServices` (`B/services/ofProject.ts`).
- **Schritte zusammenführen:** `buildServiceSteps` (`B/services/steps.ts`), gleiche Namen nur einmal. `Step.serviceKeys` sagt, wozu ein Schritt gehört.
- **Fragebogen für mehrere:** `combineForms`. Die Fragen tragen den Schlüssel der Leistung vorne; `valuesForService` findet die Antworten wieder.
- **Weitere Fähigkeiten für Teams:** `TRADES` in `B/services/capabilities.ts`.

**Anforderungen.** Was in einem Projekt von Kunde, Team oder einer Person verlangt wird, ist ein `ProjectRequest` (Schalter `customerRequests`). Die Regeln sind rein in `B/requests/request.ts`, gespeichert wird nur über `requestStore.ts`; jeder Schritt setzt den Stand voraus, den er gesehen hat, deshalb zählt ein zweiter Klick nie doppelt.

- **Anfordern von woanders:** `createRequests`, mit `origin` und `originKey`, danach `tellAsked` (`requestNotices.ts`). Aus Regeln geht es mit der Aktion `request`.
- **Wer sieht was:** nur über `askedView` und `officeView` (`requestView.ts`). Wer gefragt ist, sieht nie, wer gefragt hat oder wie oft erinnert wurde.
- **Dateien** bleiben beim Hochladen an der Anforderung (`drafts`) und kommen beim Abgeben in den Ordner (`requestFolder.ts`). Wer sie tauscht, lässt die alten löschen.
- **Ereignisse:** `requestCreated`, `requestAnswered`, `requestAccepted`, `requestOverdue`, `requestsComplete`.
- **Erinnert** wird in der stündlichen Aufgabe (`reminderRun.ts`), wann steht in `reminders.ts`.
- **Eine neue Art** von Antwort: `REQUEST_KINDS` und `parseAnswer`, dazu das Feld in `U/requests/AnswerForm.tsx`.

## Regeln

`B/builder/rules.ts` beschreibt sie (rein, auch im Browser), `runAutomations.ts` führt sie aus, `ruleActions.ts` ist die vollständige Liste dessen, was sie tun können. Eine Regel gibt nichts frei, löscht nichts und ändert keine Rechte; so soll es bleiben.

- **Sofort:** Empfänger von `emitEvent`. **Später:** die Aufgabe `automations` läuft stündlich je Firma und findet mit `pastEvents.ts` heraus, was vor so vielen Tagen passiert ist. Ein neues Ereignis braucht dort eine Zeile.
- **Einmal je Anlass:** Vor dem Ausführen kommt ein Eintrag in `AutomationRun`, eindeutig je Regel und Anlass.
- **Bremsen:** höchstens drei Regeln hintereinander, keine löst sich selbst aus, Obergrenze je Stunde (Einstellung der Funktion). Was gebremst wird, steht bei der Regel unter „Bisher ausgelöst“.
- **Neue Aktion:** Typ, Leser, Prüfung und Worte in `rules.ts`, Ausführung in `ruleActions.ts`, Eingabe in `U/builder/rules/ActionsEditor.tsx`.
- **Mitteilungen** gehen über `notifyPeople` (`B/builder/notifyPeople.ts`), heute als E-Mail. Andere Wege kommen dort dazu.
- Im Änderungsprotokoll steht als Person „Automatische Regel“ (`RULE_ACTOR_ID`). Code außerhalb der Routen schreibt über `B/platform/auditStore.ts` hinein.

## Abläufe

Ein Ablauf ist der Teil `processes` des Baukastens (`B/processes/process.ts`), sein Lauf ein `ProcessRun`. Was er tun kann, sind die Aktionen der Regeln und dazu die aus `processActions.ts` und `officeTasks.ts`. Auch hier gilt: nichts freigeben, nichts löschen, keine Rechte.

| Datei in `B/processes/`                                        | Was dort steht                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `blocks.ts`, `tree.ts`, `process.ts`                           | Bausteine, Leser, Prüfung und Worte; rein, auch im Browser. Ein Baum, kein Graph: Im Kreis geht es nie |
| `engine.ts`, `runStore.ts`, `time.ts`                          | führt einen Lauf weiter, hält ihn fest, rechnet Fristen in Wiener Zeit                                 |
| `receive.ts`, `hourly.ts`, `work.ts`, `trigger/processWork.ts` | wodurch es weitergeht: ein Ereignis, die stündliche Aufgabe, der Hintergrund                           |
| `rights.ts`, `assistantBlock.ts`, `assistantTools.ts`          | was der Assistent darf, seine Werkzeuge und sein Auftrag                                               |
| `performAct.ts`, `undo.ts`                                     | führt eine Handlung aus, gleich oder nach dem Ja des Büros, und nimmt sie zurück                       |
| `webhookOut.ts`, `receiveHook.ts`, `hookSecret.ts`             | andere Programme, hinaus und herein (`docs/firmen.md`)                                                 |
| `tryProcess.ts`                                                | der Probelauf; er hat keinen Zugang zu etwas, das speichert oder sendet                                |
| `fromAssistant.ts`, `diagram.ts`                               | der Entwurf aus dem Gespräch und seine Zeichnung auf der Karte                                         |

- **Genau einmal:** Ein Anlass beginnt einen Ablauf in einem Projekt nur einmal (eindeutiger Schlüssel am `ProcessRun`). Vor jedem Baustein kommt ein Eintrag in `ProcessStep`, eindeutig je Lauf und Baustein. Stürzt etwas mittendrin ab, wird nur wiederholt, was sich ohne Schaden wiederholen lässt; eine E-Mail nicht, dann „hängt“ der Lauf und das Büro sieht nach.
- **Fassungen:** Der Lauf trägt seine Bausteine bei sich. Eine Änderung gilt für alles, was danach beginnt.
- **Wiederholt** wird nach 15 Minuten und nach 3 Stunden, danach „hängt“ er.
- **Kette:** Regeln und Abläufe zählen zusammen (`B/builder/chain.ts`), höchstens `RULE_LIMITS.chain` hintereinander, auch über den Umweg eines anderen Programms.
- **Ereignisse aus einem Import** tragen `viaImport: true` und beginnen keinen Ablauf.
- **Langsame Bausteine** (Assistent, andere Programme) laufen in `process-work` bei Trigger.dev. Ohne Trigger.dev stößt die offene Projektseite sie an (`submits/[id]/processes/work`), sonst die stündliche Aufgabe.
- **Neue Aktion:** Typ, Leser, Prüfung und Worte in `blocks.ts`, Ausführung in `processActions.ts`, was der Probelauf dazu sagt in `tryProcess.ts`, Eingabe in `U/processes/forms/ActionForm.tsx`. Braucht sie eine Funktion, eine Zeile in `needs.ts`.
- **Neues Recht für den Assistenten:** `PROCESS_RIGHTS` in `rights.ts`. `judge` entscheidet am Server bei jedem Aufruf: angekreuzt und für dieses Projekt erlaubt, sonst wird es ein Vorschlag an das Büro. Was unter `FORBIDDEN` steht, wird auch kein Vorschlag.
- **Mitgelieferte** stehen in `shipped.ts`, je Leistung einer und drei kleine. Sie erscheinen als Vorlagen und gehören erst nach dem Speichern der Firma.
