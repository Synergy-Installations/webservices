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
  Content: lazy(() => import("../../builder/AutomationSettings")),
};
```

- Die geplanten Bereiche gibt es schon. Es fehlt nur `Content` (Standard-Export einer Komponente ohne Eigenschaften). Name und Satz stehen auf der Seite, `Content` beginnt darunter.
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
- `invoicePaid` ist angelegt, wird aber noch nirgends ausgelöst.

## Grenzen

`B/billing/limits.ts`: `companyLimits()` sagt, was eine Firma nach ihrem Paket darf, `requireRoom(room, amount)`, ob noch Platz ist. Unbegrenzt ist alles für den Betreiber, für Firmen ohne Paket und solange „Abos“ ausgeschaltet ist. In Routen, nach den Rechten und vor dem Speichern:

```ts
const full = await refuseWithoutRoom("projects");
if (full) return full;
```

| Grenze           | Wird gefragt                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `users`          | wenn jemand zum ersten Mal Rechte oder ein Team bekommt (`admin/users/[id]`, Antrag eines Montageteams) |
| `projects`       | „Neue Anfrage“ von Hand                                                                                 |
| `storage`        | beim Hochladen im Dashboard, `amount` in Bytes                                                          |
| `assistant`      | vor jedem Aufruf von Claude über `askClaude`                                                            |
| `questionnaires` | noch nirgends; wer eigene Fragebögen baut, zählt sie in `COUNTERS` (`B/billing/usage.ts`)               |

Wer nur zu einem Projekt eingeladen wird, ist Gast und zählt nicht. Was Kunden von außen schicken (Fragebögen der Website samt Dateien), wird nie abgelehnt, sonst ginge es der Firma verloren. `companyLimits()` sagt auch, ob eine eigene Domain (`ownDomain`) und Single Sign-on (`singleSignOn`) dabei sind und welche Funktionen das Paket erlaubt (`features`, `null` heißt alle).

Alles Weitere zu Paketen, Zahlungen und Stripe steht in `docs/abos.md`. Eine Seite mit Preisen fragt `useIsApp()` (`U/billing/inApp.ts`): In den Apps steht nichts vom Kaufen.
