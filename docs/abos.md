# Abos: Pakete, Bezahlen und Grenzen

Für Entwickler und für die Einrichtung. Firmen, die mit dem Dashboard arbeiten, wählen ein Paket und bezahlen es. Verkäufer ist der Betreiber. Privatkunden und Gäste in Projekten zahlen nie, der Betreiber selbst hat keine Grenzen.

Die Pfade gelten ab `packages/frontend/backend/dashboard/src` (B), `packages/frontend/ui/src/dashboard` (U) und `apps/frontend/src/app/[locale]/api/dashboard` (API).

## Einrichten

Der Reihe nach. Jeder Schritt lässt sich später nachholen: Ohne Stripe geht „auf Rechnung“, ohne Schalter gibt es keine Grenzen.

1. **Schalter:** „Einstellungen“ → „Funktionen“ → „Abos und Abrechnung“ (`subscriptions`). Er braucht „Eigene Bereiche für Firmen“ und gilt für die ganze Plattform. Dort stehen auch Fristen, E-Mails, Steuersatz und Steuertexte. Vorher müssen unter „Betreiber“ → „Rechtliches“ AGB und der Vertrag zur Auftragsverarbeitung veröffentlicht sein (`legalDocuments`, siehe `docs/firmen.md`); sonst lässt er sich nicht einschalten. Mit einer Bestellung nimmt die Firma beides an.
2. **Pakete:** „Betreiber“ → „Abos“ → „Pakete“. Es gibt keine Preise im Code. Zuerst anlegen, dann „Zur Auswahl anbieten“.
3. **Variablen** (nächster Abschnitt) in der Umgebung der Website eintragen.
4. **Webhook** bei Stripe anlegen (weiter unten).
5. **Bei Stripe einstellen:**
   - SEPA-Lastschrift und Karten als Zahlungsarten freischalten.
   - Name, Adresse, UID und Logo für die Rechnungen, dazu der Nummernkreis.
   - „Billing“ → „Umsatzsicherung“ → „Wiederholungen“: nach dem letzten Versuch „Die Abonnementzahlung als überfällig belassen“, **nicht** „Abonnement kündigen“. Wann nur noch gelesen werden kann, entscheidet das Dashboard. Kündigt Stripe von selbst, muss die Firma neu bestellen. Wiederholungen für SEPA-Lastschriften schaltet man dort eigens ein.
   - E-Mails von Stripe zu fehlgeschlagenen Zahlungen und zum Ende der Probezeit ausschalten. Die schickt das Dashboard.
6. Auf „Betreiber“ → „Abos“ steht oben, was noch fehlt.

„Stripe Tax“ wird nicht verwendet, ebenso wenig die Kündigung und der Wechsel im Kundenportal. Das Portal richtet der Code selbst ein: nur Rechnungen und Zahlungsart.

### Variablen

Jede darf fehlen, nichts stürzt deshalb ab.

| Name                    | Wofür                                             | Wenn sie fehlt                                              |
| ----------------------- | ------------------------------------------------- | ----------------------------------------------------------- |
| `STRIPE_SECRET_KEY`     | Schlüssel von Stripe (`sk_…` oder `rk_…`)         | Online bezahlen geht nicht, „auf Rechnung“ schon            |
| `STRIPE_WEBHOOK_SECRET` | Prüft, ob eine Meldung wirklich von Stripe kommt  | Zahlungen werden erst beim Öffnen oder täglich bemerkt      |
| `CRON_SECRET`           | Nur damit darf der tägliche Lauf gestartet werden | Kein täglicher Lauf; „Jetzt alles abgleichen“ geht von Hand |
| `BILLING_SIMULATED`     | `1` spielt die Bezahlung nur, zum Entwickeln      | Es gilt der Schlüssel von Stripe                            |

- Ein Schlüssel für echtes Geld (`sk_live_`, `rk_live_`) wird nur auf der echten Website verwendet (`VERCEL_ENV=production`). Überall sonst wird er nicht einmal zum Lesen benutzt; die Seite des Betreibers sagt das.
- Mit einem Testschlüssel und mit gespielter Bezahlung steht „Testmodus“ auf allen Seiten mit Geld.
- `BILLING_SIMULATED` wirkt nie in Production oder in einer Vorschau, auch wenn die Variable dort steht. Beim Entwickeln hat sie Vorrang vor dem Schlüssel.
- Schlüssel stehen in keinem Protokoll und in keiner Fehlermeldung.

### Webhook

Adresse, mit der Sprache darin (Stripe folgt keiner Weiterleitung):

```
https://<adresse der website>/at-AT/api/dashboard/billing/webhook
```

API-Version: die des Pakets `stripe` (`2026-12-16.endive`). Ereignisse (`STRIPE_EVENTS` in `B/billing/stripeGateway.ts`):

```
checkout.session.completed
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
customer.subscription.paused
customer.subscription.resumed
customer.subscription.pending_update_applied
customer.subscription.pending_update_expired
customer.updated
invoice.finalized
invoice.finalization_failed
invoice.paid
invoice.payment_action_required
invoice.payment_failed
invoice.voided
invoice.marked_uncollectible
```

Eine Meldung sagt nur, _dass_ bei einer Firma etwas war. Den Stand holt das Dashboard danach selbst bei Stripe. Deshalb ist die Reihenfolge egal, und eine verlorene Meldung schadet nicht. Jede wird einmal verarbeitet (`BillingEvent`). Antwort 400: falsche Unterschrift, 503: kein Schlüssel, 500: Stripe soll es noch einmal schicken.

### Täglicher Lauf

`apps/frontend/vercel.json` startet jeden Tag um 5 Uhr (Wien) `GET /at-AT/api/dashboard/billing/daily` mit `CRON_SECRET`. Der Lauf gleicht jede Firma ab, prüft offene UIDs noch einmal, stellt neue Preise und Steuersätze um, verschickt fällige E-Mails und stellt auf „nur lesen“. In Vorschauen ist er aus. Schafft er nicht alle Firmen, kommen die übrigen am nächsten Tag zuerst dran.

Er läuft auf der Website und nicht bei Trigger.dev, weil der Schlüssel für echtes Geld nur dort gilt.

## So läuft ein Abo

| Zustand   | Bedeutung                                         | Firma                    |
| --------- | ------------------------------------------------- | ------------------------ |
| `none`    | noch kein Paket                                   | geht, meist befristet    |
| `trial`   | Probezeit                                         | alles geht               |
| `active`  | bezahlt                                           | alles geht               |
| `pastDue` | Zahlung offen, E-Mails nach den gewählten Tagen   | nach der Frist nur lesen |
| `ended`   | gekündigt und ausgelaufen, oder vom Betreiber aus | nur lesen, Export geht   |

- **Gelöscht wird nie etwas.** Nach der Zahlung geht sofort alles wieder.
- Das Abo sperrt über `Company.state` und öffnet nur, was es selbst gesperrt hat (`lockedAt`). Hat der Betreiber eine Firma von Hand gesperrt oder geschlossen, bleibt das so.
- „Mehr Zeit bis“ beim Betreiber verschiebt die Sperre.
- **Mehr oder länger** gilt sofort, bezahlt wird nur der Rest der Zeit; den Betrag sieht die Firma vorher. **Weniger oder kürzer** gilt am Ende der bezahlten Zeit, mit dem Hinweis, was dann zu viel ist.
- **Ohne Paket:** Für Firmen, die der Betreiber anlegt, gilt „Firmen ohne Paket: nur lesen nach“ (am Anfang: nie) und keine Grenze. Wer sich selbst angelegt hat (`Company.signedUp`), hat die Tage bei „Firma selbst anlegen“ → „So lange geht es ohne Paket“ (am Anfang 14) und so lange die Grenzen des günstigsten sichtbaren Pakets für seine Art. Die Tage zählen erst, wenn die Firma freigegeben ist und es so ein Paket gibt. Danach nur lesen, `me.needsPlan` sagt dem Dashboard den Grund. Aufträge anderer Firmen gehen weiter. Regeln: `B/billing/withoutPlan.ts`; mehr Zeit gibt der Betreiber bei „Firmen“ oder „Abos“.
- **Neuer Preis:** Wer ein Paket hat, zahlt weiter den vereinbarten Preis. Erst mit „Neuen Preis ankündigen“ bekommen diese Firmen eine E-Mail und wechseln nach der eingestellten Frist.
- **Auf Rechnung:** Der Betreiber erlaubt es je Firma oder startet das Paket selbst, auch zu einem anderen Preis. Für jeden fälligen Betrag bekommt er die E-Mail „Bitte Rechnung schreiben“ und trägt die Zahlung ein. Stripe ist daran nicht beteiligt.
- **Schalter aus:** keine Seiten, keine Grenzen, niemand bleibt wegen Geld gesperrt. Laufende Abos bei Stripe laufen dort weiter und müssen dort beendet werden.
- **In der App** (`window.__SYNERGIE_APP__`) stehen nur Paket und Verbrauch, keine Preise, keine Knöpfe und kein Hinweis aufs Kaufen. Das verlangen die Regeln der App-Shops.
- **Preisseite** (`pricingPage`): `synergie.cc/at-AT/preise` und `/en/preise`, aus den sichtbaren Paketen (`B/billing/pricing.ts`, `pricingStore.ts`, `U/billing/PricingPage.tsx`). Ohne sichtbares Paket mit einem Preis über 0 gibt es sie nicht, auch nicht in der Sitemap. Namen, Beschreibung und Punkte stehen so da, wie sie beim Paket eingetragen sind; alles andere in `LandingPage.Pricing` in beiden Sprachen. Die Punkte zu den Funktionen im Vergleich kommen aus „Funktionen“ beim Paket. Ändern sich Zahlungsarten oder Kündigung, gehören die häufigen Fragen dort geprüft. Der einzige Link im Dashboard ist `PricingLink`; er fehlt in der App.

## Was mit dem Steuerberater zu prüfen ist

Der Code nimmt an, was hier steht. Er ersetzt keine Beratung.

- Inland: 20 % (einstellbar). EU-Firma mit gültiger UID: 0 % mit Text zur Umkehr der Steuerschuld. EU ohne gültige UID: 20 %. Außerhalb der EU: 0 % mit eigenem Text.
- Stimmen die beiden Texte auf der Rechnung? Bei Umkehr der Steuerschuld druckt Stripe zusätzlich einen eigenen Hinweis.
- Die UID wird bei VIES abgefragt. Ergebnis, Zeitpunkt und, wenn es eine gibt, die Nummer der Abfrage werden gespeichert. Die Nummer gibt es nur, wenn in den Firmendaten eine eigene UID steht. Antwortet VIES nicht, gilt bis zur nächsten Abfrage die Umsatzsteuer. Reicht das als Nachweis? Wie oft soll neu geprüft werden?
- Erfüllt die Rechnung von Stripe alle Angaben (eigene UID, UID des Kunden, Leistungszeitraum, fortlaufende Nummer)?
- Braucht es eine elektronische Rechnung in einem bestimmten Format, zum Beispiel für öffentliche Auftraggeber?
- Wie werden Gutscheine, anteilige Beträge und Gutschriften verbucht? Passen zwei Nummernkreise (Stripe und „auf Rechnung“) in die Buchhaltung?
- Zusammenfassende Meldung für Leistungen in andere EU-Länder.

## Für andere Teile des Dashboards

- `companyLimits()`, `requireRoom(room, amount)` und in Routen `refuseWithoutRoom(room)`: siehe „Grenzen“ in `docs/dashboard-erweitern.md`.
- Eigene Domain und Single Sign-on: `(await companyLimits()).ownDomain` und `.singleSignOn`.
- Erlaubte Funktionen des Pakets: `(await companyLimits()).features`, `null` heißt alle.
- Paket oder Frist ohne Paket für Listen von Firmen: `companyPlans(companies)` in `B/billing/operatorBilling.ts`.
- Neuer Zähler: `COUNTERS` in `B/billing/usage.ts`.

Wo was steht:

| Datei                                                    | Inhalt                                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| `B/billing/plans.ts`, `coupons.ts`, `vat.ts`, `rooms.ts` | Regeln ohne Datenbank, auch im Browser                                 |
| `B/billing/subscriptionRules.ts`                         | Zustände, Fristen, anteilige Beträge                                   |
| `B/billing/gateway.ts`                                   | Was ein Zahlungsdienst können muss                                     |
| `B/billing/stripeGateway.ts`, `simulatedGateway.ts`      | Stripe und gespielt; welcher gilt: `stripeAccess.ts`                   |
| `B/billing/subscriptionSync.ts`                          | `settleSubscription()`: der eine Weg zum richtigen Stand               |
| `B/billing/subscriptionActions.ts`, `operatorBilling.ts` | Was Firma und Betreiber tun können                                     |
| `B/billing/billingRuns.ts`                               | Meldungen von Stripe und täglicher Lauf                                |
| `API/subscription/`, `API/operator/{plans,coupons,…}`    | Routen                                                                 |
| `U/billing/`                                             | „Abo“ der Firma, „Abos“ und „Umsatz“ des Betreibers, gespielte Zahlung |

## Ausprobieren ohne Stripe

`BILLING_SIMULATED=1 pnpm dev`. Beim Bestellen kommt statt Stripe die Seite `/dashboard/testzahlung`: „Zahlung gelingt“, „Zahlung schlägt fehl“ und „1 Monat weiter“. Die Zeit läuft nur für dieses eine Abo weiter.

## Durchlauf mit einer Sandbox von Stripe

Voraussetzung: Testschlüssel (`sk_test_…`), Datenbank zum Entwickeln, beide Schalter an, ein Paket mit Preis für Monat und Jahr und zwei weiteren Preisen für Personen, eine Testfirma mit eigenem Admin. Alle Namen erfunden.

**Karten:** `4242 4242 4242 4242` gelingt, `4000 0025 0000 3155` fragt nach einer Bestätigung, `4000 0000 0000 9995` wird abgelehnt. Datum in der Zukunft, Prüfziffer beliebig. **SEPA:** `AT321904300235473204` gelingt nach einigen Minuten, `AT861904300235473202` scheitert.

1. **Schlüssel:** „Betreiber“ → „Abos“ zeigt „Testmodus“ und nur noch den fehlenden Webhook.
2. **Bestellen mit Karte:** als Admin der Firma Rechnungsdaten speichern, Paket wählen, bestellen, mit `4242…` bezahlen. Zurück auf „Abo“ steht das Paket als „Aktiv“ oder „Probezeit“, die Rechnung ist da. Bei Stripe: Preis netto, Steuersatz 20 %, Kunde mit Adresse.
3. **Abbrechen und wiederkommen:** bei Stripe auf „Zurück“. Kein Abo; ein zweites Bestellen ergibt nur ein Abo.
4. **Bestätigung und Ablehnung:** mit `…3155` und `…9995`.
5. **SEPA** mit dem ersten Konto: läuft sofort, die Zahlung kommt später an.
6. **Gutschein:** Betrag in der Vorschau, bei Stripe und auf der Rechnung ist derselbe.
7. **Mehr Personen und größeres Paket:** Die Vorschau stimmt auf den Cent mit der neuen Rechnung bei Stripe überein. Mit einer abgelehnten Karte bleibt das alte Paket, bis bezahlt ist.
8. **Kleineres Paket:** vorgemerkt, bei Stripe steht ein Zeitplan; „Doch nicht wechseln“ entfernt ihn.
9. **Kündigen, zurücknehmen, kündigen:** Grund steht beim Betreiber.
10. **Portal:** nur Rechnungen und Zahlungsart. Eine neue Karte dort zählt für die nächste Rechnung.
11. **Steuer:** Firma in Deutschland mit gültiger UID: 0 % und Hinweis auf der PDF-Rechnung. Mit ungültiger UID: 20 %. Schweiz: 0 % mit dem anderen Text.
12. **Zeit vorspulen:** bei Stripe das Abo öffnen, „Simulation ausführen“, Datum wählen, „Zeit vorwärts“. Höchstens zwei Zeiträume je Schritt. Die Rechnung für den neuen Zeitraum ist zuerst eine Stunde lang ein Entwurf, also danach noch etwas weiter vorspulen. Das Dashboard rechnet dann mit der Uhr dieses Kunden. Zu prüfen: Ende der Probezeit, zweiter Monat, geplanter Wechsel, Ende nach Kündigung. „Simulation beenden“ löscht Kunde und Abo in der Sandbox; danach mit einer neuen Testfirma weitermachen.
13. **Zahlung scheitert:** im Portal die Karte `4000 0000 0000 0341` hinterlegen und vorspulen. „Zahlung offen“ mit Link zum Bezahlen, nach der Frist und „Jetzt alles abgleichen“ nur lesen. Nach dem Bezahlen geht sofort alles wieder.
14. **Neuer Preis:** Preis des Pakets ändern, ankündigen, vorspulen. Der alte gilt bis zur Frist.
15. **Umsatz** und Excel-Datei stimmen mit Stripe überein.

### Meldungen ohne Stripe-CLI prüfen

Auf dem eigenen Rechner erreicht Stripe das Dashboard nicht. Drei Wege, vom einfachsten an:

- **Abholen:** „Betreiber“ → „Abos“ → „Meldungen der letzten 2 Tage holen“ fragt Stripe nach den Ereignissen und schickt sie denselben Weg wie der Webhook. Beim zweiten Mal muss „Neu verarbeitet: 0“ stehen.
- **Abgleichen:** „Jetzt alles abgleichen“ macht, was der tägliche Lauf macht. Beides zusammen zeigt, dass eine verlorene Meldung nicht schadet.
- **Unterschrift prüfen:** lokal `STRIPE_WEBHOOK_SECRET=nur-lokal` setzen und selbst eine Meldung schicken. `cus_…` ist der Kunde aus der Sandbox.

  ```bash
  GEHEIMNIS=nur-lokal
  ZEIT=$(date +%s)
  TEXT='{"id":"evt_eigene_1","object":"event","type":"invoice.paid","data":{"object":{"object":"invoice","customer":"cus_…"}}}'
  UNTERSCHRIFT=$(printf '%s.%s' "$ZEIT" "$TEXT" | openssl dgst -sha256 -hmac "$GEHEIMNIS" | sed 's/^.* //')
  curl -i http://localhost:3000/at-AT/api/dashboard/billing/webhook \
    -H "stripe-signature: t=$ZEIT,v1=$UNTERSCHRIFT" \
    -H "content-type: application/json" --data-binary "$TEXT"
  ```

  Erwartet: 200 mit `"result":"done"`, beim zweiten Mal `"known"`. Ein geänderter Text oder eine Unterschrift, die älter als fünf Minuten ist, ergibt 400.

Eine Vorschau bei Vercel erreicht Stripe nur, wenn sie nicht geschützt ist. Der echte Webhook wird deshalb zuletzt auf der Website geprüft: Stripe zeigt bei der Adresse, ob die Meldungen mit 200 beantwortet wurden.

Den täglichen Lauf prüfen: `curl -H "authorization: Bearer <CRON_SECRET>" http://localhost:3000/at-AT/api/dashboard/billing/daily`. Ohne oder mit falschem Wert kommt 401.
