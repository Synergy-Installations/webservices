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

Der zweite Wert ist Pflicht. `"company"`: Das Feld `tenantId` kommt von selbst dazu. `"everyone"` gibt es nur für `User` und `Company`; wer sie liest, prüft die Rechte selbst.

- Eindeutige Indizes enthalten `tenantId`, außer der Schlüssel beginnt mit der Id eines Eintrags.
- Einstellungen und Zähler mit fester `_id`: `ownDocumentId("things")`. Was im Speicher bleibt: `new PerCompany<T>()` (beide `B/platform/perCompany.ts`).
- `.collection`, `estimatedDocumentCount`, `watch` und `mongoose.model` umgehen den Filter und sind verboten.

## Eine neue Route

Jede Methode wird genau einmal eingepackt (`API/_company.ts`):

```ts
export const GET = companyRoute(handleGet);
```

| Hülle            | Wofür                                   | Welche Firma                                                                                                      |
| ---------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `projectRoute`   | alles unter `submits/[id]`              | die des Projekts                                                                                                  |
| `companyRoute`   | der Rest des Dashboards                 | Adresse, dann Kopfzeile `x-company`, dann Cookie `firma`, dann die erste Zugehörigkeit, sonst Gast beim Betreiber |
| `publicRoute`    | ohne Anmeldung: Website, Fragebögen     | Adresse, sonst Betreiber                                                                                          |
| `operatorRoute`  | Verwaltung der Plattform                | Betreiber, nur seine Admins                                                                                       |
| `withoutCompany` | Webhooks, Kalender-Adresse, feste Texte | keine; die Route öffnet den Rahmen selbst                                                                         |

Kopfzeile und Cookie zählen nur, wenn die Person dazugehört. Eine Kopfzeile für eine Firma, zu der sie nicht (mehr) gehört, wird mit `COMPANY_NOT_MEMBER` abgelehnt, nie still gewechselt. Die Regel ist `chooseCompany` in `B/platform/companyRules.ts`.

Die Hülle sagt nur, _wo_ eine Anfrage ist. Ob die Person das darf, prüft weiter die Route: `getCurrentUser` liefert die Rechte in dieser Firma, dazu `ctx.company` und `ctx.isOperator`. Ein Admin der einen Firma ist in der anderen höchstens Gast. `isOperatorAdmin(ctx)` gilt für die Plattform und öffnet keine Inhalte anderer Firmen.

Seiten, die beim Laden aus der Datenbank lesen, nehmen `publicPage` (`apps/frontend/src/lib/company.ts`).

**Zustand der Firma.** `active`: alles geht. `readOnly`: Lesen geht, Ändern wird abgelehnt (`COMPANY_READ_ONLY`). `closed`: nur Admins, nur die Routen für den Export (`COMPANY_CLOSED`). Ausnahmen stehen an der Route: `inReadOnly`, `inClosed`, `always`.

## Wer dazugehört

`B/platform/companyMembers.ts` ist die einzige Stelle, die weiß, wo Rechte stehen: beim Betreiber im `User`, sonst in `CompanyMember`. Nie `user.accessRights` direkt lesen, sondern `membershipHere`, `listMembers`, `membersWithRights`, `membersOfTeams`, `membersById`, `hasOtherAdmin`, `joinTeam`. Personen sucht man mit `ownPeopleFilter()` (`B/platform/people.ts`).

## Über Firmen hinweg

Nur mit einem dieser Gründe und nur an den Stellen, die `apps/frontend/src/lib/__tests__/companyFrame.test.ts` auflistet:

| Grund            | Wofür                                                             | Schreibt |
| ---------------- | ----------------------------------------------------------------- | -------- |
| `projectCompany` | Zu welcher Firma gehört das Projekt der Adresse?                  | nein     |
| `ownProjects`    | In welchen Firmen nimmt die Person an einem Projekt teil?         | nein     |
| `memberships`    | Zu welchen Firmen gehört die Person?                              | nein     |
| `peopleOfOthers` | Wer hat nur mit anderen Firmen zu tun (zum Weglassen)?            | nein     |
| `calendarFeed`   | Zu welchem Team gehört die geheime Kalender-Adresse?              | nein     |
| `accountLink`    | Ein neues Konto übernimmt die Einträge seiner bestätigten Adresse | ja       |
| `accountDeleted` | Ein gelöschtes Konto verliert seine Zugehörigkeiten               | ja       |

Eigene Listen („Alle Anfragen“, ungelesene Nachrichten, eigene Schritte, Zugriffsanfragen) zeigen auch Projekte anderer Firmen, an denen die Person teilnimmt: `inOtherCompanies` und `listFromOtherCompanies` (`API/_ownProjects.ts`). Dort läuft die Liste als Gast, ohne irgendein Recht aus der eigenen Firma. Jeder Eintrag trägt `company: { id, name }`.

## Dateien, E-Mails, Links

- **Dateien:** Die Pfade des Betreibers bleiben. Andere Firmen liegen unter `user-upload/firma/<id>/…` und `funnel-uploads/firma/<id>/…` (`B/storage/companyFolder.ts`). `signedFileUrl` und `fetchStoredFile` lehnen Dateien einer anderen Firma ab.
- **E-Mails:** Name, Büro-Adresse, Absender und Antwort-Adresse kommen aus `companyIdentity()` (`B/platform/companyIdentity.ts`). Alle gehen über dasselbe Postfach hinaus; Antworten gehen an die Firma. Hat eine Firma keine Adresse, bekommt nie der Betreiber ihre Post.
- **Links:** `linkOrigin(origin)`, `siteOrigin()` und in Hintergrundaufgaben `backgroundOrigin()`: die eigene Adresse der Firma, sonst wie bisher.

## Hintergrundaufgaben

`forEachCompany(name, work)` (`B/platform/eachCompany.ts`) führt eine Aufgabe je aktiver Firma aus. Scheitert sie bei einer, kommen die anderen trotzdem dran; am Ende gilt die Aufgabe als gescheitert. `work` muss also eine Wiederholung vertragen. Aufgaben, die eine Route startet, bekommen `companyId` mit.

## Im Browser

Der Tab merkt sich seine Firma (`B/platform/chosenCompany.ts`) und schickt sie als Kopfzeile mit. `fetch` außerhalb des Stores braucht `companyHeaders()`. Einfache Links und Downloads kennen nur das Cookie; dort steht die Firma des Tabs, der zuletzt vorne war. Seiten eines Projekts fragen `submits/[id]/me`, wer die Person dort ist.

`companyContext.ts` darf nie im Browser landen; ein Test prüft das.

## Firmen anlegen

Der Schalter „Eigene Bereiche für Firmen“ (`companies`) ist am Anfang aus. Dann kann niemand Firmen anlegen oder wechseln. Er gehört wie alles mit `operatorOnly` zur Plattform: Der Betreiber schaltet, und es gilt in jeder Firma.

- `GET /api/dashboard/operator/companies`: alle Firmen mit Zustand, ohne Inhalte.
- `POST /api/dashboard/operator/companies` mit `{ name, kind, slug, adminEmail }`; `kind` ist `subcontractor` oder `business`. Die Person mit dieser Adresse wird der erste Admin und bekommt eine Einladung.
- `GET /api/dashboard/me`: Rechte in der jetzigen Firma, `company`, `companies` und `mayChooseCompany`.

**Womit sie beginnt.** Die Schalter kommen aus den „Standards“ des Betreibers. Hat er für diese Art ein Startpaket hinterlegt, übernimmt die neue Firma daraus Menü, Felder, Rollen, Texte, Vorlagen und Regeln (`applyStarter` in `B/builder/packages.ts`). Danach gehört das der Firma: Ein neues Startpaket ändert bestehende Firmen nicht. Passt etwas nicht, wird es übersprungen, die Firma entsteht trotzdem.

**Adressen.** `<slug>.synergie.cc` und eingetragene eigene Domains führen zur Firma. Dafür müssen DNS, Hosting und Anmeldung die Adresse kennen; das ist je Umgebung einzurichten. Ohne das funktioniert alles über die gemeinsame Adresse.

## Skripte

- `pnpm db:assign-company` zählt Einträge ohne Firma, mit `--apply` bekommen sie `"synergie"`. Nichts hängt davon ab, dass es gelaufen ist; danach nutzen die Abfragen ihre Indizes besser.
- `pnpm db:ensure-indexes` tauscht auch zwei eindeutige Indizes aus der Zeit mit nur einer Firma (Anträge für Montageteams, Erinnerungen an Schritte). Vor der ersten zusätzlichen Firma einmal ausführen.
- Ein neues Skript braucht einen Rahmen: `runAsCompany(OPERATOR_ID, main)`.

## Tests

- `companyFrame.test.ts`: Stellen über Firmen hinweg, Wege am Filter vorbei, Browser.
- `routeWrappers.test.ts`: jede Route in der richtigen Hülle. Eine neue öffentliche Route gehört dort in die Liste.
- `companyRoutes.test.ts`: Betreiber und zwei Firmen auf den echten Routen, mit einer Datenbank im Speicher.
- `ownership.test.ts`, `companyPlugin.test.ts`, `companyRules.test.ts`, `companyStores.test.ts`, `companyFolder.test.ts`.
- Tests einzelner Routen ersetzen `_company` durch `operatorRoutes()`.
