# Firmen: strenge Trennung im Dashboard

Für Entwickler. Mehrere Firmen arbeiten im selben Dashboard auf derselben Datenbank. Keine sieht etwas von einer anderen. Dieses Dokument sagt, wie das sichergestellt ist und was beim Erweitern zu beachten ist.

**Wörter.** _Betreiber_ (`operator`) ist SYNERGIE selbst, _Firma_ (`company`) jede andere mit eigenem Bereich, _Gast_ (`guest`), wer nur an einem Projekt teilnimmt. In der Datenbank heißt das Feld `tenantId`. Der Betreiber hat dort `"synergie"`; Einträge ohne das Feld sind aus der Zeit davor und gehören ihm auch.

Wo sich neue Funktionen eintragen (Schalter, Bereiche der Einstellungen, Ereignisse, Grenzen), steht in `docs/dashboard-erweitern.md`.

Die Pfade unten gelten ab `packages/frontend/backend/dashboard/src` (B) und `apps/frontend/src/app/[locale]/api/dashboard` (API).

## Der Rahmen

Jeder Zugriff auf die Datenbank läuft in einem Rahmen, der die Firma nennt (`B/platform/companyContext.ts`):

- `runAsCompany(companyId, work)` führt `work` für eine Firma aus,
- `currentCompanyId()` sagt, welche es ist,
- `acrossCompanies(reason, work)` hebt den Filter auf, nur mit einem der festgelegten Gründe.

Die Modelle filtern selbst (`B/db/utils/companyPlugin.ts`): Lesen, Zählen, Ändern, Löschen, `aggregate` samt `$lookup`, `bulkWrite` und neue Einträge. Ohne Rahmen gibt es `NoCompanyError`, nie ungefilterte Daten. Wer eine andere Firma nennt, bekommt `ForeignCompanyError`. Die Firma eines Eintrags ändert sich nie.

Eine Abfrage mit `await` im Rahmen fertig machen: Ein Rückruf, der erst später läuft (Ereignisse, Timer), hat keinen Rahmen mehr.

## Ein neues Modell

```ts
export default defineModel<Thing>("Thing", "company", ThingSchema);
```

Der zweite Wert ist Pflicht. `"company"`: Das Feld `tenantId` kommt von selbst dazu. `"everyone"` gibt es nur für `User`, `Company` und für das, was dem Betreiber als Verkäufer gehört (`Plan`, `Coupon`, `BillingEvent`); wer sie liest, prüft die Rechte selbst.

- Eindeutige Indizes enthalten `tenantId`, außer der Schlüssel beginnt mit der Id eines Eintrags.
- Einstellungen und Zähler mit fester `_id`: `ownDocumentId("things")`. Was im Speicher bleibt: `new PerCompany<T>()` (beide `B/platform/perCompany.ts`).
- `.collection`, `estimatedDocumentCount`, `watch` und `mongoose.model` umgehen den Filter und sind verboten.
- Jede Sammlung einer Firma steht in `DATA_AREAS` (`B/companies/dataAreas.ts`): was davon bei „Daten mitnehmen“ dabei ist und was beim Schließen der Firma damit geschieht. Ein Test findet, was fehlt.

## Eine neue Route

Jede Methode wird genau einmal eingepackt (`API/_company.ts`):

```ts
export const GET = companyRoute(handleGet);
```

| Hülle            | Wofür                                   | Welche Firma                                                                                                      |
| ---------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `projectRoute`   | alles unter `submits/[id]`              | die des Projekts                                                                                                  |
| `companyRoute`   | der Rest des Dashboards                 | Adresse, dann Kopfzeile `x-company`, dann Cookie `firma`, dann die erste Zugehörigkeit, sonst Gast beim Betreiber |
| `publicRoute`    | ohne Anmeldung: Website                 | Adresse, sonst Betreiber                                                                                          |
| `formRoute`      | ohne Anmeldung: eigene Fragebögen       | die in der Adresse des Fragebogens (`/f/<firma>/…`), nie eine andere                                              |
| `operatorRoute`  | Verwaltung der Plattform                | Betreiber, nur seine Admins                                                                                       |
| `withoutCompany` | Webhooks, Kalender, Zeitplan, Festtexte | keine; die Route öffnet den Rahmen selbst                                                                         |

Kopfzeile und Cookie zählen nur, wenn die Person dazugehört. Eine Kopfzeile für eine Firma, zu der sie nicht (mehr) gehört, wird mit `COMPANY_NOT_MEMBER` abgelehnt, nie still gewechselt. Die Regel ist `chooseCompany` in `B/platform/companyRules.ts`.

Die Hülle sagt nur, _wo_ eine Anfrage ist. Ob die Person das darf, prüft weiter die Route: `getCurrentUser` liefert die Rechte in dieser Firma, dazu `ctx.company` und `ctx.isOperator`. Ein Admin der einen Firma ist in der anderen höchstens Gast. `isOperatorAdmin(ctx)` gilt für die Plattform und öffnet keine Inhalte anderer Firmen.

**Öffentlich, für andere Programme:** `POST /at-AT/api/ablauf/<geheime Adresse>` (`withoutCompany`) startet einen Ablauf. Die Adresse sagt, welche Firma und welcher Ablauf es ist; gespeichert ist nur ihr Abdruck. Dazu gehört ein eigener Schlüssel je Ablauf, entweder als Kopfzeile `x-ablauf-schluessel` oder, besser, als Unterschrift:

```
x-ablauf-signatur: t=<Sekunden seit 1970>,v1=<HMAC-SHA-256 von „<t>.<Inhalt>“ als Hex>
x-ablauf-kennung: <eigene Kennung der Nachricht; dieselbe noch einmal zählt nicht doppelt>
```

Eine Unterschrift gilt fünf Minuten. Der Inhalt ist JSON, höchstens 64 KB. Gilt der Ablauf einem Projekt, steht dessen Kennung in `projekt`; sie zählt nur, wenn das Projekt dieser Firma gehört. Antworten: 202 angenommen, 200 Bedingungen passen nicht, 401 Schlüssel falsch, 404 Adresse falsch oder Funktion aus, 409 ausgeschaltet oder angehalten, 422 Projekt fehlt, 429 zu viele. Was mitkommt, steht nie in einem Text an Kunden.

Hinaus gehen Nachrichten mit denselben Kopfzeilen und einem Schlüssel je Firma, nur mit `https` und nie an eine Adresse im eigenen oder in einem internen Netz (`B/platform/publicAddress.ts`, geprüft nach dem Auflösen des Namens). Mit gehen Kennungen und die angekreuzten Felder. Alle Schlüssel hängen an `UPLOAD_TOKEN_SECRET`: Wird es geändert, sind Adressen und Schlüssel neu zu erstellen.

Seiten, die beim Laden aus der Datenbank lesen, nehmen `publicPage` (`apps/frontend/src/lib/company.ts`), Fragebögen `formPage`.

**Zustand der Firma.** `active`: alles geht. `readOnly`: Lesen geht, Ändern wird abgelehnt (`COMPANY_READ_ONLY`). `closed`: nur Admins, nur die Routen für den Export (`COMPANY_CLOSED`). Ausnahmen stehen an der Route: `inReadOnly`, `inClosed`, `always`. Auch ein Abo stellt auf `readOnly`, wenn eine Zahlung lange offen oder das Paket zu Ende ist, und nach dem Bezahlen wieder auf `active` (`docs/abos.md`).

## Wer dazugehört

`B/platform/companyMembers.ts` ist die einzige Stelle, die weiß, wo Rechte stehen: beim Betreiber im `User`, sonst in `CompanyMember`. Nie `user.accessRights` direkt lesen, sondern `membershipHere`, `listMembers`, `membersWithRights`, `membersOfTeams`, `membersById`, `hasOtherAdmin`, `joinTeam`. Personen sucht man mit `ownPeopleFilter()` (`B/platform/people.ts`).

## Über Firmen hinweg

Nur mit einem dieser Gründe und nur an den Stellen, die `apps/frontend/src/lib/__tests__/companyFrame.test.ts` auflistet:

| Grund              | Wofür                                                             | Schreibt |
| ------------------ | ----------------------------------------------------------------- | -------- |
| `projectCompany`   | Zu welcher Firma gehört das Projekt der Adresse?                  | nein     |
| `ownProjects`      | In welchen Firmen nimmt die Person an einem Projekt teil?         | nein     |
| `memberships`      | Zu welchen Firmen gehört die Person?                              | nein     |
| `peopleOfOthers`   | Wer hat nur mit anderen Firmen zu tun (zum Weglassen)?            | nein     |
| `calendarFeed`     | Zu welchem Team gehört die geheime Kalender-Adresse?              | nein     |
| `supportAccess`    | Welche Firmen lassen den Betreiber gerade für Hilfe hinein?       | nein     |
| `companyNumbers`   | Zahlen für die Liste des Betreibers, nie Inhalte                  | nein     |
| `accountLink`      | Ein neues Konto übernimmt die Einträge seiner bestätigten Adresse | ja       |
| `accountDeleted`   | Ein gelöschtes Konto verliert seine Zugehörigkeiten               | ja       |
| `subscriptions`    | Was haben und zahlen die Firmen (für den Betreiber)?              | nein     |
| `guestAssignments` | Welche Aufträge haben andere Firmen dieser gegeben?               | nein     |
| `legalConsents`    | Welche Firma hat welcher Fassung der Bedingungen zugestimmt?      | nein     |
| `dataExports`      | Welche Firma wartet auf ihre Daten (für den Hintergrund)?         | nein     |
| `helpRequests`     | Was fragen die Firmen den Betreiber?                              | nein     |

**Mitarbeiter ohne Team.** Kleine Firmen haben oft keine Montageteams. Wer zu einer Firma gehört und kein Team hat, gilt dort als Monteur (`AccessContext.worksHere`): Er sieht nur Projekte, zu denen er eingeladen ist, dort aber Schritte, Material und Unterlagen für die Baustelle, nie Preise. Beim Betreiber bleibt es dabei, dass ein Monteur ein Team hat.

Eigene Listen („Alle Anfragen“, ungelesene Nachrichten, eigene Schritte, Zugriffsanfragen) zeigen auch Projekte anderer Firmen, an denen die Person teilnimmt: `inOtherCompanies` und `listFromOtherCompanies` (`API/_ownProjects.ts`). Dort läuft die Liste als Gast, ohne irgendein Recht aus der eigenen Firma. Jeder Eintrag trägt `company: { id, name }`. Unter der Adresse einer Firma (`isAtOwnAddress()`) stehen dort nur ihre eigenen Projekte; `me.elsewhere` nennt die Zahl der übrigen und den Weg zu synergie.cc, ohne Namen.

## Dateien, E-Mails, Links

- **Dateien:** Die Pfade des Betreibers bleiben. Andere Firmen liegen unter `user-upload/firma/<id>/…` und `funnel-uploads/firma/<id>/…` (`B/storage/companyFolder.ts`). `signedFileUrl` und `fetchStoredFile` lehnen Dateien einer anderen Firma ab.
- **Gespräche und Fristen:** Wie lange Gespräche mit dem Assistenten bleiben (`B/assistant/keepingStore.ts`), ob das Büro sie lesen darf (`assistantOfficeReads`) und ob Dateien aus dem Fragebogen bleiben (`keepQuestionnaireFiles`), stellt jede Firma für sich ein.
- **E-Mails:** Name, Büro-Adresse, Absender und Antwort-Adresse kommen aus `companyIdentity()` (`B/platform/companyIdentity.ts`). Alle gehen über dasselbe Postfach hinaus; Antworten gehen an die Firma. Hat eine Firma keine Adresse, bekommt nie der Betreiber ihre Post.
- **Links:** `linkOrigin(origin)`, `siteOrigin()` und in Hintergrundaufgaben `backgroundOrigin()`: die eigene Adresse der Firma, sonst wie bisher.

## Hintergrundaufgaben

`forEachCompany(name, work)` (`B/platform/eachCompany.ts`) führt eine Aufgabe je aktiver Firma aus. Scheitert sie bei einer, kommen die anderen trotzdem dran; am Ende gilt die Aufgabe als gescheitert. `work` muss also eine Wiederholung vertragen. Aufgaben, die eine Route startet, bekommen `companyId` mit.

## Im Browser

Der Tab merkt sich seine Firma (`B/platform/chosenCompany.ts`) und schickt sie als Kopfzeile mit. `fetch` außerhalb des Stores braucht `companyHeaders()`. Einfache Links und Downloads kennen nur das Cookie; dort steht die Firma des Tabs, der zuletzt vorne war. Seiten eines Projekts fragen `submits/[id]/me`, wer die Person dort ist.

Ein Link kann mit `?firma=<Kennung oder Kürzel>` sagen, um welche Firma es geht (`B/platform/companyLink.ts`). `LinkedCompany.tsx` wählt sie, wenn die Person dazugehört, und nimmt den Zusatz aus der Adresse. Das brauchen die Apps: Sie zeigen immer `www.synergie.cc`, auch wenn ein Link zu `<firma>.synergie.cc` sie öffnet (`docs/apps.md`).

Der Assistent gehört immer zur Firma des Tabs: Gespräche, Dateien, Verbrauch und Grenze (`docs/dashboard-erweitern.md`, „Assistent“).

`companyContext.ts` darf nie im Browser landen; ein Test prüft das.

## Schalter

Alle sind am Anfang aus und gehören zur Plattform (`operatorOnly`): Der Betreiber schaltet, und es gilt in jeder Firma.

| Schalter                  | Was damit geht                                                        | Braucht vorher                                     |
| ------------------------- | --------------------------------------------------------------------- | -------------------------------------------------- |
| `companies`               | Firmen anlegen und wechseln, Seite „Firmen“, „Personen“, Logo, Farben | nichts                                             |
| `companyAddresses`        | `<slug>.synergie.cc` und eigene Domains                               | DNS für `*.synergie.cc`, für eigene Domains Vercel |
| `companyDashboardDomains` | das Dashboard auch unter einer eigenen Domain                         | Clerk mit Satelliten-Domains                       |
| `supportAccess`           | „Zugang für Hilfe“                                                    | nichts                                             |
| `legalDocuments`          | AGB, Auftragsverarbeitung, Datenschutz und Dienste, mit Zustimmung    | die Texte selbst, geprüft                          |

Diese schaltet jede Firma selbst, am Anfang sind auch sie aus: `guestCompanies`, `settlements`, `customerView`, `customerProgress`, `customerRequests`, `requestPhotoCheck`, `businessCustomers`, `personalProfile`, `personalCalendar`, `singleSignOn`, `processes`, `processAssistant`, `processWebhooks`. `companySignUp` gehört dem Betreiber.

## Firmen verwalten (Betreiber)

Seite `/dashboard/betreiber/firmen`, Routen `API/operator/companies`, Zahlen aus `B/companies/forOperator.ts`.

- **Liste:** Name, Art, Zustand, Abo, Personen, Projekte, Speicher, zuletzt aktiv. Nur Zahlen. Es gibt keine Route, über die der Betreiber Projekte, Nachrichten, Kunden oder Preise einer anderen Firma öffnet.
- **Anlegen:** `{ name, kind, slug, adminEmail }`; `kind` ist `subcontractor` oder `business`. Die Person mit dieser Adresse wird der erste Admin und bekommt eine Einladung, die sich wiederholen lässt.
- **Zustand ändern:** immer mit Grund; er steht im Protokoll des Betreibers.
- **Abo:** Paket und Frist kommen aus `companyPlans(companyIds)` (`B/billing/operatorBilling.ts`). Ohne „Abos und Abrechnung“ antwortet sie leer.

**Womit sie beginnt.** Die Schalter kommen aus den „Standards“ des Betreibers. Hat er für diese Art ein Startpaket hinterlegt, übernimmt die neue Firma daraus Menü, Felder, Rollen, Texte, Vorlagen und Regeln (`applyStarter` in `B/builder/packages.ts`). Danach gehört das der Firma: Ein neues Startpaket ändert bestehende Firmen nicht. Passt etwas nicht, wird es übersprungen, die Firma entsteht trotzdem.

`GET /api/dashboard/me` liefert die Rechte in der jetzigen Firma, `company`, `companies`, `guestOf`, `look`, `support` und `mayChooseCompany`.

## Personen

Einstellungen → „Personen“ (`API/settings/people`), für jede Firma gleich: einladen, Vorlage oder einzelne Rechte, Montageteam, entfernen. Ein Admin bleibt immer übrig (`hasOtherAdmin`). Wer entfernt wird, verliert mit der nächsten Anfrage jeden Zugriff in dieser Firma; seine anderen Firmen bleiben.

Einladen allein öffnet noch nichts, wenn die Firma „Nur noch mit dem Firmenkonto“ eingestellt hat (`docs/anmeldung.md`).

## Selbst anlegen (`companySignUp`)

Wer ein Konto hat, legt unter `/dashboard/firma-anlegen` seine Firma an und ist dort Admin (`B/portal/signUp.ts`, `API/company-sign-up`). Am Schalter stehen, wie viele eine Person anlegen darf und ob der Betreiber jede freigibt; bis dahin ist sie nur zum Lesen (`awaitsRelease`). Mit eingeschalteten Abos geht es ohne Paket nur eine Zeit lang (`withoutPlanDays`, siehe `docs/abos.md`). Die Firma beginnt wie eine vom Betreiber angelegte, dazu mit einem Beispielprojekt, das keine E-Mails verschickt und sich löschen lässt (`isSample`). Die Kachel „So geht’s los“ zeigt die ersten Schritte.

## Eine Firma im Projekt einer anderen (`guestCompanies`)

Die Auftraggeberin bietet einer Firma in einem Projekt einen Auftrag an. Gespeichert ist er bei ihr (`GuestAssignment`, `kind: "job"`), Regeln in `B/portal/guestRules.ts`, Ablauf in `assignmentStore.ts` und `guestJobs.ts`.

- **Zugang** entsteht erst, wenn die andere Firma annimmt. Sie teilt dann ihre eigenen Leute ein; jede Person wird Teilnehmer genau dieses Projekts mit den vereinbarten Rechten. Nie sieht jemand mehr, als im Auftrag steht.
- **Ende:** von jeder der beiden Seiten. Verlässt jemand seine Firma, endet der Zugang dieser Person. Rechte, Schritte, Ordner und Gespräche sind im selben Moment weg.
- **Preise** der Auftraggeberin gehen nie hinaus. Den vereinbarten Betrag sehen bei ihr nur Leute mit dem Recht auf Preise, drüben nur die Admins.
- Route für die beauftragte Firma: `openGuestSide(req)`, dann `findJob(jobId, …)`. Beides fragt nie nach einer Firma, die von außen kommt. `atOwner(job, work)` arbeitet danach drüben, immer mit dem Filter dieses Auftrags.
- `takesPartAs(submitId, userId)` sagt, ob jemand über eine andere Firma im Projekt ist.
- **Verfügbarkeit und Nachweise** (`companyAvailability`, `qualifications`) pflegt die beauftragte Firma selbst; die Auftraggeberin sieht sie nur zu laufenden oder angebotenen Aufträgen. Die Hintergrundaufgabe `guest-companies` läuft täglich um 6:15 und erinnert an Offenes und Ablaufendes.

## Abrechnung mit Subfirmen (`settlements`)

- **Bei der Subfirma:** Unter „Aufträge“ → „Abrechnung“ entsteht aus eigenen Stunden, geprüften Zusatzleistungen und dem vereinbarten Betrag ein Entwurf (`B/portal/settlement.ts`). Es ist eine gewöhnliche Rechnung ihrer Firma (`Invoice` mit `isForJob`, `submitId` ist der Auftrag), mit eigenem Nummernkreis, Reverse Charge als Auswahl und Storno. Abrechnen geht auch nach dem Ende des Auftrags.
- **Was davon offen ist**, liest `B/portal/jobMoneyStore.ts` für „Zahlungen“ und „Auswertung“: die Rechnungen aus der eigenen Firma, dazu nur den Stand aus der Eingangsrechnung der anderen (`arrivedOfAll`), festgehalten an der eigenen Kennung. Unter einer eigenen Domain bleibt der Abschnitt leer, wie „Aufträge“ auch.
- **Bei der Auftraggeberin:** Mit dem Senden entsteht eine Kopie (`IncomingInvoice`), die sich nie mehr ändert. Seite „Eingangsrechnungen“: prüfen, rückfragen, freigeben, als bezahlt eintragen. Sehen darf sie, wer Preise sieht; freigeben, wer freigeben darf. Überwiesen wird nichts.
- Ein Projekt mit einer Eingangsrechnung lässt sich nicht löschen.

## Kunden

- **Startseite je Projekt (`customerView`):** Stand, nächster Schritt, was der Kunde tun muss, Termin, Ansprechperson, Unterlagen (`B/portal/customerView.ts`). Was gezeigt wird, steht am Schalter. Das Büro sieht sie mit „Ansicht des Kunden“.
- **Neu geordnet (`customerProgress`):** statt dieser Startseite das Fehlende zuerst, die Stufen mit Datum, „Was zuletzt passiert ist“ (`B/portal/customerProgress.ts`, `API/submits/[id]/progress`). Sie kennt nur, was für Kunden bestimmt ist; ein Schritt zählt dort nur mit seiner Stufe, nie mit seinem Namen. Wie oft sich die Firma meldet, steht am Schalter, und jeder Kunde wählt selbst (`updates` in den Mitteilungen, siehe `updatesFor`).
- **Fehlendes anfordern (`customerRequests`):** siehe `docs/dashboard-erweitern.md`, „Anforderungen“.
- **Firmen als Kunde (`businessCustomers`):** Eine Firma verbindet ein Projekt, bei dem ihre bestätigte Adresse als Kunde steht (`GuestAssignment`, `kind: "customer"`), und lässt eigene Leute dazu. Ab einem Betrag, der am Schalter steht, müssen zwei Personen ein Angebot annehmen.
- Die Adresse, die im Projekt steht, behält immer Zugang. Ändert das Büro sie, endet die Verbindung.

## Persönliche Einstellungen

`personalProfile`: Name, Telefon, Bild, Sprache. `me.language` nennt die Sprache, die für die Person gilt: ihre eigene Wahl, sonst die ihrer Firma („Firmendaten“ → „Sprache“, ohne Angabe Deutsch). Bei Gästen und Kunden ohne eigene Wahl steht dort nichts, dann zählt die Adresse, mit der sie kommen. Wer eine andere Adresse öffnet, kommt einmal je Tab in seine Sprache (`U/shared/language/ownLanguage.ts`). Mehr in `docs/dashboard-erweitern.md`, „Zwei Sprachen“. `personalCalendar`: eine geheime Kalender-Adresse je Person, `api/personal-calendar/<token>`.

## Zugang für Hilfe

Ein Admin der Firma lässt den Betreiber für 1, 3 oder 7 Tage hinein, „nur ansehen“ oder „auch ändern“ (`B/companies/supportRules.ts`, `supportStore.ts`).

- Hinein kommen nur Admins des Betreibers. Sie sind dort keine Mitglieder; `ctx.support` sagt, dass sie zur Hilfe da sind.
- Es endet von selbst: Gezählt wird bei jeder Anfrage, ob `until` noch in der Zukunft liegt. Es gibt keine Hintergrundaufgabe.
- „Nur ansehen“ lehnt jede Änderung in der Hülle ab. Personen, Adressen und den Zugang selbst ändert auch mit „auch ändern“ nur die Firma.
- Jeder Besuch steht im Protokoll der Firma: je Bereich und Projekt einmal in 30 Minuten, Änderungen immer.
- Solange es läuft, steht oben auf jeder Seite ein gelber Balken (`U/companies/SupportBanner.tsx`).

## Rechtliches (`legalDocuments`)

Der Betreiber veröffentlicht unter „Betreiber“ → „Rechtliches“ Fassungen von vier Texten: AGB, Vertrag zur Auftragsverarbeitung, Datenschutz und die Liste der Dienste. Im Code steht keiner davon. Regeln in `B/companies/legal.ts`, Datenbank in `legalStore.ts`.

- Eine Fassung ändert sich nie. Zurückziehen geht, solange niemand zugestimmt hat und kein eingeschaltetes Abo sie braucht.
- AGB und Vertrag muss jede Firma annehmen: beim Anlegen, beim Bestellen oder unter „Einstellungen“ → „Rechtliches“. Bis dahin sehen ihre Administratoren unten einen Hinweis; gesperrt wird nichts. `LegalConsent` hält Fassung, Person und Zeitpunkt fest. Zustimmen kann nur die Firma selbst, auch wenn sie nur lesen darf.
- Die Administratoren bekommen je Fassung eine E-Mail (`tellCompanies`), gleich nach dem Veröffentlichen; wer dabei nicht drankam, mit dem täglichen Lauf.
- Zu lesen sind die Texte für alle unter `/bedingungen/agb`, `/auftragsverarbeitung`, `/datenschutz` und `/dienste`, eine ältere Fassung mit `?fassung=<id>`.
- `legalProblems` hält Abos und Rechtliches zusammen: Ohne beide Texte lässt sich `subscriptions` nicht einschalten, und solange es läuft, `legalDocuments` nicht ausschalten.

## Daten mitnehmen (`dataExport`)

„Einstellungen“ → „Daten“: Ein Administrator fordert alle Daten seiner Firma an, auch wenn sie nur lesen darf oder geschlossen ist. Er bekommt ZIP-Pakete: „Daten 1“ … mit einer Tabelle (CSV) und einer vollständigen Datei (JSON) je Bereich und einer Erklärung, „Dateien 1“ … mit den Dateien in einem Ordner je Projekt. Dateien über 25 MB stehen einzeln da.

- `B/companies/dataAreas.ts` sagt je Sammlung, was dabei ist. Neue Felder sind von selbst in der JSON-Datei. Schlüssel, geheime Adressen und Ids anderer Dienste gehören in `without`; ein Test sucht nach verdächtigen Namen.
- Namen zu Personen gibt es nur für Mitglieder der Firma und für Leute in ihren Projekten (`dataPeople.ts`).
- Gearbeitet wird in Stücken (`dataPieces.ts`), die in eine Anfrage passen. `DataExport` merkt sich, wo es weitergeht, und wer gerade dran ist. Es arbeiten: der Job `data-export` bei Trigger.dev, die offene Seite und zur Not der tägliche Lauf der Website. Der Job braucht `MONGODB_URI`, `SMTP_*`, `UPLOAD_TOKEN_SECRET`, `BUNNY_UPLOAD_ENDPOINT`, `BUNNY_PRIVATE_HOSTNAME` und `BUNNY_PRIVATE_TOKEN_KEY`; gestartet wird er nur, wenn auf der Website `TRIGGER_SECRET_KEY` steht.
- Der Link in der E-Mail führt auf die Seite. Geholt wird nur angemeldet und als Administrator dieser Firma, nie von jemandem, der zum Helfen da ist. Nach den Tagen am Schalter löscht der Betreiber die Pakete.

## Daten mitbringen (`dataImport`)

„Einstellungen“ → „Importieren“, nur für Administratoren der Firma, nicht für jemanden, der zum Helfen da ist. Auf der Startliste neuer Firmen steht es als „Vorhandene Listen mitbringen“.

- Gesucht und angelegt wird immer nur in der eigenen Firma. Was in einer Datei als Kennung steht, ist nur ein Name.
- Die Dateien liegen privat im Ordner der Firma. Nach den Tagen am Schalter (90) gehen Dateien, Zeilen und die Möglichkeit zurückzunehmen; die Zahlen bleiben in der Liste.
- Hat eine Firma ein Paket mit ausgewählten Funktionen, muss dort „Daten importieren“ angehakt sein, für PDF und Fotos auch das Lesen durch Claude. Die Grenze für Projekte gilt auch beim Import.
- Kunden bekommen kein Konto und keine E-Mail. Meldet sich jemand später mit der Adresse aus der Liste an, sieht er sein Projekt.
- Gearbeitet wird in Stücken. Es arbeiten: der Job `data-import` bei Trigger.dev, die offene Seite und zur Not der stündliche Lauf `automations` (`docs/betrieb.md`).

## Firma schließen (`companyClosing`)

1. Ein Administrator beantragt es bei „Einstellungen“ → „Daten“. Er sieht vorher, was gelöscht wird und was bleibt. Ein laufendes Abo muss gekündigt sein. Alle Administratoren und der Betreiber bekommen eine E-Mail.
2. Die Bedenkzeit steht am Schalter (30 Tage). So lange arbeitet die Firma normal weiter, unten steht ein Hinweis, und jeder Administrator kann es zurücknehmen (`closingStore.ts`).
3. Danach löscht der Betreiber auf der Seite der Firma: Liste ansehen, Namen der Firma eintippen. Nie von selbst. Die Seite ruft `deletion` so lange auf, bis alles weg ist (`B/companies/deletion.ts`); unterbrochen geht es beim nächsten Klick weiter.

- Was geht und was bleibt, steht je Sammlung in `DATA_AREAS` (`end`). Freigegebene Rechnungen, Zahlungen, Mahnungen und Eingangsrechnungen bleiben bis zum Ende des siebten Jahres; danach lässt sich der Rest löschen. Abo, Rechnungen für das Abo und Zustimmungen gehören zur Buchhaltung des Betreibers.
- Von der Firma bleiben Name und Adresse, damit niemand die Adresse übernimmt. Ihre Anmeldung bei Clerk und eigene Domains werden dort gelöscht, ihre Aufträge für andere enden.
- Die Dateien löscht der nächtliche Job `remove-files` in den Ordnern der Firma (`companyFiles.ts`), außer den PDFs der aufbewahrten Rechnungen. Auch was aus dem Fragebogen behalten wurde, geht dabei.
- Das Änderungsprotokoll lässt sich sonst nie löschen. Nur im Rahmen `isBeingDeleted` von `runAsCompany` geht es mit seiner Firma.

## Eigenes Konto löschen (`accountDeletion`)

„Persönliche Einstellungen“ → „Konto löschen“. Der einzige Administrator einer Firma muss vorher übergeben oder das Schließen beantragen. Zuerst wird das Konto bei Clerk gelöscht, dann räumt `forgetAccount` (`API/_accountDeletion.ts`) auf: Zugehörigkeiten, Teilnahme an Projekten, Aufträge, Mitteilungen, Einladungen. Dasselbe macht der Webhook `user.deleted`, falls etwas dazwischenkommt oder das Konto bei Clerk gelöscht wurde. Beiträge gehören der Firma und bleiben; statt des Namens steht `DELETED_ACCOUNT`.

## Hilfe und Neuigkeiten

Drei Schalter, alle beim Betreiber:

- **`helpPages`:** `/dashboard/hilfe` und `/dashboard/hilfe/<thema>`. Die Texte stehen in `U/daily/help/topics.ts`, kurz und nach `docs/anleitung-auftragsabwicklung.md`. Jedes Thema nennt, wer es sieht, welche Funktion eingeschaltet sein muss und zu welchen Seiten es gehört. Danach richten sich die Liste, die Suche (auch die mit der Lupe) und das „?“ neben der Überschrift (`HelpLink`, in `PageShell` schon eingebaut). `topics.test.ts` verlangt für jede Seite im Menü und jeden Reiter im Projekt ein Thema. Heißt ein Knopf anders, ändert sich der Satz dort mit.
- **`helpRequests`:** `/dashboard/hilfe/frage` für Leute aus anderen Firmen, nicht für Kunden und nicht beim Betreiber. Mit geht nur, was im Formular steht: Text, Seite und Code des letzten Fehlers (`B/platform/lastProblem.ts`: Status, Adresse ohne Kennungen, nie Inhalte). Administratoren können gleich „Zugang für Hilfe“ geben, drei Tage zum Ansehen. Die Frage (`HelpRequest`) gehört der Firma, die fragt; der Betreiber liest und beantwortet sie unter „Betreiber“ → „Hilfe“ (`B/companies/helpStore.ts`). Beide Seiten bekommen E-Mails. Fragen geht auch, wenn die Firma nur lesen darf, und für Administratoren, wenn sie geschlossen ist.
- **`news`:** „Was ist neu“ unter `/dashboard/hilfe/neues`, geschrieben unter „Betreiber“ → „Neuigkeiten“ (`NewsItem`, gehört dem Betreiber, `B/companies/newsStore.ts`). Alle außer Kunden lesen sie. Was jemand schon gesehen hat, merkt sich der Browser.

## Aussehen

Einstellungen → „Firmendaten“ → „Logo und Farben“ (`B/companies/look.ts`, `logo.ts`, `svg.ts`, `lookStore.ts`).

- **Logo:** PNG, JPG oder SVG bis 300 KB. Der Inhalt entscheidet, nicht die Endung. Ein SVG wird neu geschrieben, nur mit erlaubten Teilen; Skripte und Verweise nach außen fallen weg. Öffentlich unter `/api/company-logo/<firma>/<datei>`.
- **Farben:** Hauptfarbe und Akzentfarbe. Schlecht lesbare Farben werden mit einer Erklärung abgelehnt. Das Dashboard bekommt sie als CSS-Variablen; Tailwind nennt sie wie bisher (`cyan-700`, `synergy-light-blue` …).
- **E-Mails:** `sendDashboardMail` setzt Logo und Farbe ein (`B/helper/api/email/mailLook.ts`). Ein SVG zeigen viele Mail-Programme nicht; dann steht der Name da.
- **PDFs:** Logo eingebettet, Linien in der Akzentfarbe (`B/pdf/companyPdf.ts`).
- Wer nichts wählt, sieht alles wie bisher.

## Name der Firma in Texten

Wo „SYNERGIE“ für „unsere Firma“ steht, steht bei jeder Firma ihr eigener Name. Wo der Anbieter der Software gemeint ist, bleibt „SYNERGIE“.

- Server: `companyIdentity()` mit `name` und `shortName`. Beim Betreiber ist `shortName` „Synergie“, sonst gleich dem Namen.
- Oberfläche: `useCompanyName()`, `useIsAtOperator()` und `<TeamName />` (`U/companies/`). In einem Projekt ist es die Firma des Projekts.
- Claude: `officeOf(…)` (`B/ai/company.ts`).
- `operatorTexts.test.ts` hält den Wortlaut des Betreibers fest. Ändert sich dort etwas ohne Absicht, ist der Text falsch umgestellt.

## Adressen

Eine Firma kann drei Arten haben (Einstellungen → „Adressen“):

1. `<slug>.synergie.cc`. Nach einem Wechsel führt die alte Adresse 90 Tage zur neuen und bleibt so lange gesperrt. Gesperrte Wörter stehen in `B/platform/companyRules.ts`.
2. Eigene Domain für **Fragebögen**, ohne Anmeldung.
3. Eigene Domain für das **Dashboard**.

Die Middleware (`apps/frontend/src/middleware.ts`, Regeln in `apps/frontend/src/lib/address/companyPages.ts`) fragt zu einer fremden Adresse zuerst `/api/company-address` und entscheidet dann:

- Unter der Adresse einer Firma gibt es nur Anmeldung, Dashboard und Fragebögen (`/f/…`), nie die Website von SYNERGIE. `/` führt zum Dashboard.
- Suchmaschinen bleiben draußen (`X-Robots-Tag`, `robots` in der Seite).
- Unbekannte Adressen bekommen eine eigene Fehlerseite.
- Keine Seite lässt sich in eine fremde Website einbauen (`frame-ancestors 'self'`), nur Fragebögen auf den eingetragenen Websites (`docs/frageboegen.md`).
- Die Seiten erfahren die Firma mit `companyOfPage()` (`apps/frontend/src/lib/address/page.ts`). Die Kopfzeile dafür setzt nur die Middleware; was von außen kommt, wird gelöscht.
- Die Adresse gibt nie Zugriff. Sie sagt nur, welche Firma gemeint ist; die Rechte prüfen die Routen.

**Eigene Domain, Schritt für Schritt** (`B/companies/domainStore.ts`): Die Firma trägt zum Beispiel `portal.firma.at` ein und bekommt die nötigen DNS-Einträge angezeigt. „Prüfen“ geht so weit, wie es kommt: TXT-Beweis, dann Vercel, dann beim Dashboard Clerk, dann „Aktiv“. Hauptdomains (`firma.at`, `www.firma.at`) werden abgelehnt, weil dort meist schon eine Website steht.

- Eine Domain gehört genau einer Firma. Ohne den TXT-Eintrag ist sie nur ein Wunsch, der niemand anderen sperrt. Jede Firma bekommt ihren eigenen Beweis.
- Was einmal aktiv ist, bleibt es, auch wenn ein Eintrag kurz fehlt oder ein Dienst nicht antwortet.
- „Entfernen“ gibt die Domain sofort frei. Der Betreiber kann das auf der Seite der Firma ebenfalls.

**Lokal testen:** `http://<slug>.localhost:3000` öffnet die Firma mit diesem Kürzel, sobald `companyAddresses` an ist. Eigene Domains lassen sich lokal nicht testen.

## Einrichten

Jede Umgebungsvariable darf fehlen. Dann sagt die Seite „Firmen“ dem Betreiber, was fehlt; alles andere läuft.

| Variable            | Wofür                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `VERCEL_API_TOKEN`  | trägt eigene Domains bei Vercel ein. Vercel → Account Settings → Tokens, nur für dieses Team |
| `VERCEL_PROJECT_ID` | das Projekt der Website. Project → Settings → General                                        |
| `VERCEL_TEAM_ID`    | nur, wenn das Projekt einem Team gehört. Team → Settings → General                           |
| `CLERK_SECRET_KEY`  | gibt es schon; trägt beim Dashboard unter eigener Domain auch die Domain bei Clerk ein       |

**`*.synergie.cc`.** Einmal einrichten, dann hat jede Firma ihre Adresse.

1. Im Vercel-Projekt die Domain `*.synergie.cc` hinzufügen.
2. Liegen die Nameserver von synergie.cc bei Vercel, ist das alles.
3. Sonst braucht Vercel das Recht, das Zertifikat selbst zu erneuern: im Vercel-Team bei der Domain die DNS-Verwaltung einrichten, die Nameserver aber lassen. Dann beim Anbieter von synergie.cc eintragen:

| Typ   | Name              | Wert                       |
| ----- | ----------------- | -------------------------- |
| NS    | `_acme-challenge` | `ns1.vercel-dns.com`       |
| NS    | `_acme-challenge` | `ns2.vercel-dns.com`       |
| CNAME | `*`               | den Wert, den Vercel nennt |

Bestehende Einträge wie `www`, `mail` oder `clerk` gehen vor `*` und bleiben, wie sie sind. Ein `_acme-challenge` für einen anderen Dienst darf nicht verloren gehen: vorher nachsehen. Es kann bis zu zwei Tage dauern.

**Clerk.** Für `<slug>.synergie.cc` ist nichts zu tun: Eine Anmeldung auf synergie.cc gilt auch auf den Adressen darunter. Ist in Clerk bei „Domains“ die Liste „Allowed subdomains“ eingeschaltet, müssen die Adressen der Firmen hinein.

Das Dashboard unter einer eigenen Domain braucht „Satellite Domains“ in einem bezahlten Tarif von Clerk; Clerk verrechnet sie je Domain. Danach `companyDashboardDomains` einschalten. Angemeldet wird immer auf synergie.cc, das die Person danach zurückschickt. Zurück geht es nur zu Domains, die aktiv für ein Dashboard eingetragen sind.

**Was man dabei wissen muss:**

- Wer das DNS einer eigenen Domain verwaltet, kann sie umleiten und so an die Anmeldungen kommen, die dort passieren. Eine Anmeldung von dort wird deshalb auf synergie.cc und den Adressen darunter abgelehnt (`isForeignLogin`). In der Firma selbst wirkt sie. `companyDashboardDomains` nur einschalten, wenn man den Firmen vertraut.
- Admins des Betreibers melden sich nicht unter fremden Domains an, sondern auf synergie.cc.
- Vercel begrenzt die Zahl der Domains je Projekt nach Tarif.

## Für weitere Aufgaben

- **Abos:** `companyLimits().ownDomain` sagt, ob eine Firma eigene Domains haben darf. Den Zustand ändert `Company.state`.
- **Fragebögen:** `/f/<firma>/<kürzel>` ist auf allen Adressen offen, die für Fragebögen gedacht sind. Dort gibt es kein Clerk: Die Seite darf keine Hooks von Clerk verwenden. Alles Weitere steht in `docs/frageboegen.md`.
- **Anmelden und Einrichten neuer Firmen:** `suggestSlug(name)` schlägt ein Kürzel vor. `LogoField`, `ColorFields` und `LookPreview` (`U/companies/look/`) und `InviteForm` (`U/settings/people/`) laufen auch einzeln.

## Skripte

- `pnpm db:assign-company` zählt Einträge ohne Firma, mit `--apply` bekommen sie `"synergie"`. Nichts hängt davon ab, dass es gelaufen ist; danach nutzen die Abfragen ihre Indizes besser.
- `pnpm db:ensure-indexes` tauscht auch zwei eindeutige Indizes aus der Zeit mit nur einer Firma (Anträge für Montageteams, Erinnerungen an Schritte). Vor der ersten zusätzlichen Firma einmal ausführen.
- Ein neues Skript braucht einen Rahmen: `runAsCompany(OPERATOR_ID, main)`.

## Tests

- `apps/frontend/src/lib/portal/__tests__/`: mehrere Firmen auf den echten Routen (`world.ts` baut sie auf): Anlegen, Aufträge, Kunden, Abrechnung, persönliche Einstellungen, Firmenkonto. Mit fremden Kennungen, falscher Firma in der Kopfzeile und beendeten Aufträgen.

- `companyFrame.test.ts`: Stellen über Firmen hinweg, Wege am Filter vorbei, Browser.
- `routeWrappers.test.ts`: jede Route in der richtigen Hülle. Eine neue öffentliche Route gehört dort in die Liste.
- `apps/frontend/src/lib/address/__tests__/middleware.test.ts`: was unter welcher Adresse aufgeht.
- `B/companies/__tests__/`: Aussehen, Logo, Domains, Zugang für Hilfe; Vercel, Clerk und DNS sind nachgestellt.
- `companyRoutes.test.ts`: Betreiber und zwei Firmen auf den echten Routen, mit einer Datenbank im Speicher.
- `ownership.test.ts`, `companyPlugin.test.ts`, `companyRules.test.ts`, `companyStores.test.ts`, `companyFolder.test.ts`.
- Tests einzelner Routen ersetzen `_company` durch `operatorRoutes()`.
