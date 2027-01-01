# Betrieb: läuft alles, was dauert lange, was dürfen Seiten laden

Für Entwickler. Der Schalter „Betrieb“ (`operations`, nur beim Betreiber, zu Beginn aus) sammelt Zahlen und zeigt sie unter „Betreiber“ → „Betrieb“.

## Läuft die Plattform?

`GET /at-AT/api/health` antwortet `200 {"ok":true}`, wenn die Website läuft und die Datenbank antwortet, sonst `503 {"ok":false}`. Mehr steht dort nicht. Die Adresse ist für einen Dienst gedacht, der jede Minute nachsieht und eine Nachricht schickt.

## Fehler und langsame Abfragen

Je Tag, Firma und Name ein Zähler (`B/db/models/operationNote.ts`), nach 30 Tagen weg. Gespeichert werden nur Namen von Routen und Modellen, nie Kennungen, Texte oder Namen aus den Firmen.

- **Fehler einer Route:** zählen die Wrapper in `_company.ts` selbst mit (`B/operations/watch.ts`), wenn eine Route abbricht oder mit 5xx antwortet. Eine neue Route muss dafür nichts tun.
- **Im Hintergrund:** `noteFailure` und `forEachCompany` zählen ebenfalls mit.
- **Langsame Abfragen:** `defineModel` misst jede Abfrage (`B/operations/slowQueries.ts`). Ab 500 ms steht sie als `SLOW_QUERY` im Log und unter „Betrieb“.

## Grenzen für teure Routen

Was lange rechnet oder Geld kostet, nennt das in seinem Wrapper. Gezählt wird je Person und Stunde und je Firma und Tag, die Werte stehen in `COSTLY_LIMITS` (`B/rateLimit/limits.ts`). Darüber antwortet die Route mit 429 und einem Satz, den die Oberfläche zeigt.

```ts
export const GET = companyRoute(handleGet, { costs: "export" });
```

Neue Suche, neues PDF, neuer Export oder Import, neuer Aufruf von Claude: bitte `costs` dazuschreiben.

## Abläufe im Hintergrund

Die stündliche Aufgabe `automations` führt auch Abläufe weiter, deren Wartezeit vorbei ist. Bausteine, die länger dauern (Assistent, andere Programme), laufen in der Aufgabe `process-work`. Sie hat keinen eigenen Zeitplan und wird vom Ablauf selbst gestartet; ohne sie geht es mit der stündlichen Aufgabe weiter, nur später. Beide brauchen bei Trigger.dev `MONGODB_URI` und `SMTP_*`, für den Assistenten `ANTHROPIC_API_KEY`, für Dateien und andere Programme `UPLOAD_TOKEN_SECRET` und `BUNNY_PRIVATE_*`.

Steht etwas still: „Einstellungen“ → „Abläufe“ → „Protokoll“, dort „Hängt“. Im Notfall hält „Alle Abläufe anhalten“ alles in der Firma an.

## Importe

Der Job `data-import` öffnet Dateien, übernimmt und nimmt zurück. Die Website startet ihn, sobald es etwas zu tun gibt; einen Zeitplan hat er nicht. Er braucht `MONGODB_URI`, `BUNNY_PRIVATE_HOSTNAME` und `BUNNY_PRIVATE_TOKEN_KEY`, und `ANTHROPIC_API_KEY` nur, wenn Claude lesen oder zuordnen soll. Gestartet wird er nur, wenn auf der Website `TRIGGER_SECRET_KEY` steht.

Fehlt der Job, arbeitet die offene Seite, und der stündliche Job `automations` macht liegen Gebliebenes fertig. Er räumt auch Importe weg, deren Tage vorbei sind. Bleibt ein Import fünfmal an derselben Stelle stehen, hört er auf und zeigt „Stehen geblieben“; ein Administrator kann weitermachen oder alles zurücknehmen. Neue Umgebungsvariablen gibt es nicht.

## Was Seiten laden dürfen

`apps/frontend/src/lib/contentPolicy.ts` ist die Liste der Adressen, von denen Seiten Skripte, Dateien und Daten holen dürfen (Content Security Policy). Sie blockiert zu Beginn nichts: Browser melden nur, was nicht auf der Liste steht. Die Meldungen landen unter „Betreiber“ → „Betrieb“ → „Fremde Inhalte auf den Seiten“, nur mit Regel und Adresse des fremden Servers.

1. „Betrieb“ einschalten und ein paar Tage warten.
2. Steht dort etwas, das zur Plattform gehört, kommt es in die Liste.
3. Bleibt die Liste leer, in Vercel `CSP_ENFORCE=true` setzen und neu veröffentlichen. Ab dann wird blockiert. Zurück geht es, indem man die Variable löscht.

Wer eine Seite in seine eigene einbauen darf (`frame-ancestors`), gilt unabhängig davon immer: niemand, außer bei Fragebögen die eingetragenen Websites. Ein neuer Dienst, den der Browser direkt anspricht, muss in die Liste, sonst fehlt er nach dem Scharfstellen.

Feste Kopfzeilen für alle Antworten stehen in `next.config.mjs`.

## Umgebungsvariablen

Beide dürfen fehlen.

| Name            | Wirkung                                                         |
| --------------- | --------------------------------------------------------------- |
| `CSP_ENFORCE`   | `true`: Seiten laden nur noch, was auf der Liste steht          |
| `SLOW_QUERY_MS` | ab wie vielen Millisekunden eine Abfrage langsam ist, sonst 500 |

## Indizes

Neue Listen brauchen einen Index am Modell. `pnpm db:ensure-indexes` legt alle an; neue Modelle kommen in die Liste in `scripts/ensure-montage-indexes.ts`.

## Lasttest

`scripts/load-test.ts` füllt die Datenbank `dashboard-dev` mit erfundenen Projekten und misst die wichtigsten Routen gegen localhost. Mit jeder anderen Datenbank oder Adresse bricht es ab, spätestens nach einer Minute hört es auf. Alles gehört zu einer erfundenen Firma „Lasttest“.

```bash
pnpm db:load-test --fill 2000 --person name@example.com
LOAD_TEST_TOKEN=… pnpm db:load-test
pnpm db:load-test --clean
```

Die Person muss sich in `dashboard-dev` schon einmal angemeldet haben. Den Token gibt auf localhost die Konsole des Browsers: `copy(await Clerk.session.getToken())`. Er gilt eine Minute. Für ehrliche Zahlen vorher bauen und `next start` nehmen, `pnpm dev` ist beim ersten Aufruf jeder Route langsam.
