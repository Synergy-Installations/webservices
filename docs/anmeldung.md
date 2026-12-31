# Anmelden: Google, Microsoft und das Firmenkonto

Für Entwickler und für die Person, die Clerk einrichtet. Clerk sagt, _wer_ jemand ist. Was die Person darf, steht immer in unserer Datenbank (`docs/firmen.md`).

Gelesen am 31.12.2026: Clerk-Dokumentation zu Social Connections, Organizations, Enterprise Connections, Self-serve SSO, SSO bypass, Directory Sync und Account Linking. **Nichts davon ist mit einem echten Konto geprüft;** die Tests stellen Clerk nach.

## Google und Microsoft

Im Code ist nichts zu tun: `/sign-in` und `/sign-up` sind die fertigen Seiten von Clerk und zeigen jede Anmeldung, die dort eingeschaltet ist.

1. Clerk Dashboard → „SSO connections“ → Verbindung für alle Nutzer hinzufügen: Google, Microsoft.
2. In der Live-Umgebung braucht jede eigene Zugangsdaten: Google Cloud Console (OAuth-Client) und Microsoft Entra (App-Registrierung). Die Rücksprung-Adresse zeigt Clerk dabei an. In der Entwicklung gehen die geteilten Zugangsdaten von Clerk.
3. Unter „User & authentication“ → „Email“ muss „Verify at sign-up“ eingeschaltet bleiben.

**Gleiche E-Mail-Adresse, ein Konto.** Clerk führt Konten zusammen, wenn die Adresse auf beiden Seiten bestätigt ist. Ein neues Konto übernimmt bei uns alles, was für seine bestätigte Adresse schon da ist: Einladungen, Firma, Projekte (`linkMemberEntries`). Eine unbestätigte Adresse öffnet nie etwas.

**Einladungen** gelten für die Adresse, an die sie gingen. Wer sich mit einem Google-Konto anmeldet, das eine andere Adresse hat, findet die Einladung nicht. Dann entweder an diese Adresse einladen oder sie im Profil unter „Anmeldung und Sicherheit“ ergänzen und bestätigen.

**Apps:** Google lässt die Anmeldung in eingebetteten Fenstern nicht zu. In den Apps muss sie im Browser des Geräts aufgehen.

## Anmelden mit dem Firmenkonto (`singleSignOn`)

Eine Firma verbindet ihren eigenen Anbieter (Microsoft Entra, Google Workspace, Okta oder einen anderen mit SAML 2.0). Ihr Admin macht das selbst: Einstellungen → „Anmeldung“.

1. Domain der E-Mail-Adressen eintragen.
2. Mit einem TXT-Eintrag beweisen, dass sie der Firma gehört. Ohne Beweis entsteht bei Clerk nichts, und eine bewiesene Domain gehört genau einer Firma.
3. Anbieter wählen. Jetzt entstehen bei Clerk eine Organisation und eine Verbindung.
4. Zwei Werte beim Anbieter eintragen, dessen Metadaten zurückgeben (Adresse oder Datei).
5. Einschalten. Ab dann meldet Clerk alle mit dieser Domain nur mehr über den Anbieter an.

Eigene Oberfläche statt der von Clerk, weil dessen Karte „Security“ in `<OrganizationProfile />` zu `@clerk/ui` gehört und in der hier eingebauten Fassung (`@clerk/nextjs` 6) nicht bestätigt ist.

### Was Elias in Clerk einschaltet

| Wo                             | Was                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tarif                          | Pro oder Business für die Live-Umgebung; Verbindungen werden einzeln verrechnet                                                                      |
| Organizations                  | einschalten mit **„Membership optional“**. Bei „Membership required“ müsste jeder Kunde zuerst eine Organisation anlegen                             |
| Organizations → Größe          | Standard sind 5 Mitglieder je Organisation, ohne Zusatzpaket höchstens 20. Hinaufsetzen, sonst kommen weitere Leute nicht hinein                     |
| Organizations → selbst anlegen | für Nutzer ausschalten                                                                                                                               |
| Webhook (derselbe wie bisher)  | zusätzlich `organizationMembership.created`, `organizationMembership.updated`, `organizationMembership.deleted`, `organization.deleted`              |
| Je Verbindung, wenn gewünscht  | Directory Sync (siehe unten)                                                                                                                         |
| Je Verbindung, für den Notfall | „SSO bypass“ für die Personen mit Notzugang, die eine Adresse der Firma haben; dafür muss „Email verification code“ als Anmeldung eingeschaltet sein |

Neue Umgebungsvariablen gibt es keine. Danach den Schalter „Anmelden mit dem Firmenkonto“ einschalten; mit Abos muss auch das Paket es enthalten (`companyLimits().singleSignOn`).

### Wer kommt und geht

`API/_companySignIn.ts`, gespeichert in `Company.clerkOrganizationId`, `Company.signIn` und `CompanyMember`.

- **Neu:** Wer sich über die Verbindung anmeldet, wird Mitglied der Firma, mit der Rolle, die der Admin gewählt hat: „Monteur“ oder „Büro“, nie Administrator. Hat das Paket keinen Platz mehr, bleibt die Person draußen; das steht im Änderungsprotokoll.
- **Schon da:** Rechte bleiben, wie sie sind.
- **Beim Anbieter entfernt:** Verliert mit der Nachricht von Clerk Firma, Aufträge und Projekte. Kommt sie zurück, wird sie wieder Mitglied. Der letzte Administrator bleibt, sonst könnte niemand mehr die Firma führen.
- **Von einem Admin bei uns entfernt:** Bleibt draußen, auch wenn der Anbieter sie noch kennt. Zurück geht es nur mit einer Einladung.
- **Nachrichten von Clerk** sind nur ein Anstoß: `settleAccount` fragt Clerk, wie es jetzt ist. Darum schadet es nicht, wenn eine doppelt, zu spät oder in falscher Reihenfolge kommt. Antwortet Clerk nicht, wird die Nachricht abgelehnt und kommt wieder.
- Eine Mitgliedschaft in der Organisation allein genügt nicht. Es zählt nur ein Konto der eigenen Verbindung.

**Ohne Directory Sync** erfährt Clerk nichts, wenn der Anbieter jemanden entfernt. Die Person kann sich nicht mehr neu anmelden, eine offene Sitzung läuft aber weiter, bis sie endet. Wer sofort draußen sein soll, wird unter „Personen“ entfernt. Mit Directory Sync muss „Create users during sign-in“ bei der Verbindung aus sein; die Übertragung dauert einige Minuten.

### „Nur noch mit dem Firmenkonto“

- Geht erst, wenn sich jemand damit angemeldet hat.
- Mitglieder, die das noch nie getan haben, kommen in dieser Firma an nichts mehr heran, auch nicht als Teilnehmer eines Projekts (`COMPANY_SIGN_IN` in der Hülle, `CompanyMember.isShutOut`). Kunden und Gäste betrifft es nicht.
- Mindestens ein Admin behält einen Notzugang. Fällt der letzte weg, rückt der dienstälteste Admin nach (`settleSignIn`).
- Für Adressen der Domain verlangt Clerk immer den Anbieter. Ein Notzugang mit so einer Adresse hilft nur mit „SSO bypass“; besser ist eine Person mit einer anderen Adresse.
- Die Regel bleibt, auch wenn jemand den Schalter der Funktion ausschaltet. Vorher unter „Anmeldung“ ausschalten.

### Grenzen

- Beim Betreiber selbst gibt es das nicht.
- Im Fragebogen der Website bestätigt man die E-Mail-Adresse mit einem Code. Für Adressen einer verbundenen Domain erlaubt Clerk diesen Weg nicht; wer schon ein Konto hat, meldet sich vorher an.
- Richtet SYNERGIE eine Verbindung direkt im Clerk Dashboard ein, zählt sie, wenn dieselbe Organisation gewählt und die Domain bei uns bewiesen ist.

## Prüfen, bevor es live geht

1. In der Entwicklungs-Umgebung von Clerk mit einer Test-Firma alle fünf Schritte machen.
2. Mit einer neuen Person anmelden: Ist sie Mitglied, mit der gewählten Rolle?
3. In Clerk aus der Organisation nehmen: Ist sie draußen?
4. „Alles entfernen“: Sind alle Leute noch da?
