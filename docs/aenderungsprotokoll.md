# Änderungsprotokoll

Wer hat wann was geändert, mit Wert vorher und nachher.
Stand: 09.12.2026, Branch `feat/audit-log`.

## Was protokolliert wird

| Bereich                                               | Felder                                                                                                | Route                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Anfrage                                               | Status, Sichtbarkeit, Mitglieder und ihre Rechte, E-Mail-Adresse des Kunden                           | `PUT /api/dashboard/submits/[id]`                                |
| Schritt, Chat, Ablage                                 | Sichtbarkeit, Mitglieder und ihre Rechte                                                              | `PUT …/steps/[stepId]`, `…/chats/[chatId]`, `…/vaults/[vaultId]` |
| Neuer Schritt, Chat, Ablage                           | Startwerte von Sichtbarkeit und Mitgliedern (`action: "create"`)                                      | `POST …/steps`, `…/chats`, `…/vaults`                            |
| Benutzer                                              | Rechte (`accessRights`), Montageteam (`montageTeamId`)                                                | `PATCH /api/dashboard/admin/users/[id]`                          |
| Einstellungen                                         | jede geänderte Einstellung mit ihrem Namen (`field: "setting"`)                                       | `PUT /api/dashboard/settings/features`, `…/montage`, `…/company` |
| Neue Firma                                            | Art, Kürzel und erster Admin (`field: "value"`, `entityType: "company"`), im Protokoll des Betreibers | `POST /api/dashboard/operator/companies`                         |
| Partner, Artikel, Angebot, Unterlage, Rechnung, Gerät | was sich geändert hat, mit deutschem Namen (`field: "value"`), und die Freigabe (`field: "release"`)  | Hilfsfunktion `recordChanges` in `_audit.ts`                     |

- Bei `setting`, `value` und `release` ist `key` der Name, der angezeigt wird. Neue Bereiche brauchen deshalb kein eigenes Feld in `audit.ts`.
- Die Rolle (Admin, Monteur, Kunde) folgt aus Rechten und Team. Sie wird deshalb nicht extra gespeichert.
- Ein Eintrag entsteht nur, wenn sich ein Wert wirklich ändert. Speichern ohne Änderung erzeugt keinen Eintrag.
- Mitglieder: ein Eintrag pro Person (`key` = Benutzer-ID). `null` heißt „kein Mitglied".
- Jeder Eintrag: `actor` (Clerk-ID und Mongo-ID), `entityType`, `entityId`, `submitId` (zugehörige Anfrage), `action`, `changes` (`field`, `key`, `before`, `after`), `createdAt`, `expiresAt`. `via: "assistant"` steht dabei, wenn die Person eine Karte des Assistenten bestätigt hat (in der Liste „über den Assistenten“). Das meldet der Browser; es ist nur ein Hinweis und entscheidet nichts.
- Jede Firma hat ihr eigenes Protokoll (siehe `firmen.md`).
- Code: Regeln in `packages/frontend/backend/dashboard/src/auth/audit.ts` (mit Tests), Modell in `src/db/models/auditLog.ts`, Anbindung an die Routen in `apps/frontend/src/app/[locale]/api/dashboard/_audit.ts`.

## Auch gelesen wird protokolliert

- Öffnet ein Administrator das Gespräch einer anderen Person mit dem Assistenten (`assistantOfficeReads`), steht das jedes Mal im Protokoll: „Gespräch mit dem Assistenten gelesen“, mit dem Namen der Person und der Anfrage.
- Wie lange Gespräche behalten werden, steht dort wie jede Einstellung.

## Was (noch) nicht protokolliert wird

- Freischalten über den Montageteam-Antrag (`montage/applications/[id]/approve`). Das setzt auch `montageTeamId`. Die Route wird in einem eigenen Branch umgebaut und ist hier bewusst nicht angefasst.
- Teams anlegen, ändern, löschen (`montage/teams`) und Buchungen.
- Die einmalige Übernahme der Rechte aus Clerk beim ersten Login (`_auth.ts`, `syncUserFromClerk`). Dabei handelt keine Person.
- Neue Anfragen aus dem Fragebogen und ihr Startstatus. Das kommt mit dem Statusmodell (Pos. 2).
- Löschen von Anfragen, Schritten, Chats und Ablagen.
- Inhalte: Titel, Texte, Antworten, Dateien, Nachrichten.

## Nur Anhängen

- Es gibt keine Route, die Einträge ändert oder löscht.
- Das Modell lehnt jedes Ändern und Löschen ab (Hooks, getestet in `src/db/models/__tests__/auditLog.test.ts`).
- Wer direkt auf die Datenbank zugreift (Atlas), kann Einträge trotzdem ändern. Für den Anfang ist das in Ordnung.
- Protokoll und Änderung laufen nicht in einer Transaktion. Scheitert der Eintrag, bleibt die Änderung gespeichert. Der Eintrag steht dann vollständig im Server-Log von Vercel (`AUDIT_LOG_WRITE_FAILED`).

## Aufbewahrung

- Einstellung: Umgebungsvariable `AUDIT_LOG_RETENTION_DAYS` (Vercel).
  - Nicht gesetzt oder `keep`: alles bleibt. **Das ist der Standard.**
  - Ganze Zahl, z. B. `90`: Neue Einträge bekommen ein Ablaufdatum (`expiresAt`). MongoDB löscht sie danach selbst (TTL-Index, prüft etwa jede Minute).
  - Alles andere (Tippfehler) zählt als `keep`. So wird nie versehentlich gelöscht.
- Der Statusverlauf einer Anfrage bleibt immer. Einträge mit einer Statusänderung bekommen nie ein Ablaufdatum. Dasselbe gilt für Freigaben (`release`).
- Die Einstellung gilt nur für neue Einträge. Für ältere Einträge braucht es einmalig ein Update direkt in der Datenbank (das Modell blockiert es absichtlich).
- Die Indizes, auch der TTL-Index, legt Mongoose beim ersten Zugriff selbst an.

## Offene Entscheidungen

1. **Aufbewahrungsfrist.** Wie lange bleiben die Einträge? Der Statusverlauf soll auf jeden Fall bleiben.
   - Vorschlag: 90 Tage für alles außer dem Statusverlauf (`AUDIT_LOG_RETENTION_DAYS=90`). Der Statusverlauf gehört zur Anfrage und folgt deren Aufbewahrung.
   - Die Entscheidung trifft der Verantwortliche für die Daten.
   - Bis dahin bleibt alles (`keep`).
2. **Gelöschte Anfrage.** Ihre Einträge bleiben stehen. Sie enthalten IDs, Status und bei E-Mail-Änderungen die E-Mail-Adressen des Kunden. Mitlöschen hieße, „nur Anhängen" bewusst zu durchbrechen.
3. **Transaktion.** Soll eine Änderung scheitern, wenn ihr Eintrag nicht geschrieben werden kann? Atlas kann Transaktionen. Heute: Änderung bleibt, Eintrag geht ins Server-Log.
4. **Schutz gegen direkten Datenbankzugriff.** Möglich wäre ein eigener Datenbank-Benutzer, der in `auditlogs` nur einfügen und lesen darf. Vorerst nicht nötig.

## Ansicht für Administratoren

- Seite `/dashboard/protokoll`, im Menü unter „Verwaltung" → „Änderungsprotokoll" (nur für volle Admins sichtbar).
- Filter nach Bereich und Feld, „Ältere Einträge laden", Link zur Anfrage.
- `/dashboard/protokoll?submitId=<id>` zeigt nur eine Anfrage. Ein Link aus der Anfrage dorthin fehlt noch (gehört zur Detailansicht, Pos. 3).
- Texte in `packages/frontend/ui/src/dashboard/audit/auditDisplay.ts` (mit Tests).

## Abfrage für Administratoren

`GET /api/dashboard/admin/auditLog`, nur für volle Admins (`all:*`). Neueste zuerst.

| Parameter    | Bedeutung                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `entityType` | `submit`, `step`, `chat`, `vault`, `user`, `settings`, `partner`, `article`, `offer`, `document`, `invoice` oder `equipment` |
| `entityId`   | ein bestimmtes Objekt                                                                                                        |
| `submitId`   | alles zu einer Anfrage, auch ihre Schritte, Chats und Ablagen                                                                |
| `actorId`    | alles, was eine Person geändert hat (Mongo-ID)                                                                               |
| `field`      | z. B. `status` für den Statusverlauf                                                                                         |
| `cursor`     | `nextCursor` der vorigen Seite                                                                                               |
| `limit`      | Einträge pro Seite, Standard 50, höchstens 200                                                                               |

Antwort: `data` (Einträge), `hasMore`, `nextCursor`, dazu `users` und `teams` (Namen zu den IDs in den Einträgen).

Beispiel Statusverlauf einer Anfrage: `?submitId=<id>&field=status`.
