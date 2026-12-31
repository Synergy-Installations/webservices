# Die Apps „Synergie“

Für Windows, Mac, iPhone und Android. Die App zeigt das Dashboard von
`www.synergie.cc` in einem eigenen Fenster. Dazu kommt, was ein Browser nicht
kann: Mitteilungen, eine Zahl am Symbol, Dateien öffnen, sichern und teilen,
eine Seite für „Keine Verbindung“. Ändert sich das Dashboard, ist die Änderung
ohne neue App da.

## Wo was liegt

| Ordner                                                       | Inhalt                                              |
| ------------------------------------------------------------ | --------------------------------------------------- |
| `apps/app/start`                                             | Startseite in der App („Keine Verbindung“)          |
| `apps/app/icon`                                              | Vorlagen für die Symbole                            |
| `apps/app/src-tauri/src`                                     | Fenster, Adressen, Anmeldung, Dateien, Mitteilungen |
| `apps/app/src-tauri/plugins/device`                          | Eigener Teil in Swift und Kotlin für die Handys     |
| `apps/app/src-tauri/gen`                                     | Projekte für Xcode und Android Studio               |
| `packages/frontend/ui/src/app`                               | Was das Dashboard in der App anders macht           |
| `packages/frontend/backend/dashboard/src/app` und `src/push` | Anmeldung, Geräte, Versand der Mitteilungen         |

Die App zeigt nur das Dashboard und die Anmeldung. Alles andere öffnet der
normale Browser. Welche Adressen erlaubt sind, steht in `src/address.rs`.
Dateien, Mitteilungen und Anmeldung stehen nur diesen Seiten offen: Tauri
unterscheidet dabei nach der Domain, den Pfad prüft `src/lib.rs`.

Die Kennung ist `cc.synergie.app`. Sie steht in `tauri.conf.json` und noch
einmal in den Projekten für Android und iPhone; ein Test
(`app/__tests__/devices.test.ts`) prüft, dass alle Stellen zusammenpassen. Für
Handys und Computer ist jede Kennung ein eigenes Programm: Wer noch eine
Test-App mit der früheren Kennung hat, löscht sie. Anmelden kann sie sich nicht
mehr, weil der Browser jetzt an die neue zurückgibt.

**Sprache:** Das Dashboard und die Anmeldung in der App haben die Sprache der
Seite. Was vom Gerät kommt, richtet sich nach dem Gerät: die Seite „Keine
Verbindung“ (`start.js`), die Fragen nach Kamera, Mikrofon und Mediathek am
iPhone (`gen/apple/synergie-app_iOS/*.lproj/InfoPlist.strings`, der deutsche Text
steht auch in `Info.ios.plist`) und der Name der Mitteilungen in den
Einstellungen von Android (`values-en/strings.xml`). Deutsch bleibt das Menü am
Computer (`src/menu.rs`).

## Mehrere Firmen

Es gibt eine App für alle Firmen. Sie bleibt immer auf `www.synergie.cc`, weil
Rechte, Anmeldung und Speicher an dieser Adresse hängen.

- **Wechseln** geht wie im Browser oben in der Leiste.
- **Links unter `<firma>.synergie.cc`** öffnen die App. Aus der Adresse wird
  dieselbe Seite auf `www.synergie.cc` mit `?firma=<kürzel>` (`at_home` in
  `src/address.rs`, für Android zusätzlich `leadHome` in `MainActivity.kt`). Das
  Dashboard wählt damit die Firma (`LinkedCompany.tsx`) und nimmt den Zusatz
  wieder weg. Rechte gibt er keine: Wer nicht zur Firma gehört, bleibt, wo er
  ist, und Projekte, bei denen jemand nur mitarbeitet, gehen trotzdem auf.
- **Eigene Domains** wie `portal.firma.at` öffnen im Browser. Eine App muss ihre
  Domains beim Bauen kennen.
- **Mitteilungen** tragen die Firma auf demselben Weg.

## Was die App nicht zeigt

Apple und Google erlauben keine Preise, keine Knöpfe zum Kaufen und keinen
Hinweis, wo man stattdessen kauft. In der App fehlen darum die Preisseite, das
Wählen und Ändern des Pakets, der Punkt „Paket wählen“ für neue Firmen, das
Hilfe-Thema zum Abo und der Bereich „Abo“ beim Assistenten. Unter
„Einstellungen“ → „Abo“ steht nur, welches Paket läuft und was verbraucht ist.
Wer etwas Neues baut, fragt `useIsApp()` (`dashboard/billing/inApp.ts`). Sätze
von der Schnittstelle, die auf das Abo verweisen, enden mit einem Satz aus
`billing/planHint.ts`; in der App wird er weggelassen.

## Bauen und ausprobieren

Einmal nötig: Rust (`rustup`), für iPhone Xcode mit `xcodegen` und
`libimobiledevice` (über Homebrew), für Android das SDK mit Plattform 37, den
Build-Tools 36.0.0 und dem NDK, dazu `JAVA_HOME`, `ANDROID_HOME` und `NDK_HOME`.
Die Ziele für die Handys fügt `rustup target add` hinzu. Fertige iPhone-Bauten
brauchen ab Xcode 27 einmal `rustup component add llvm-tools`, sonst fehlt beim
Zusammenbauen `_init_plugin_device`. Dann im Ordner `apps/app`:

```sh
pnpm install
pnpm tauri build --debug --bundles app              # Mac
pnpm tauri build --debug --bundles nsis             # Windows
pnpm tauri ios build --debug --target aarch64-sim   # iPhone-Simulator
pnpm tauri android build --debug --apk              # Android, direkt installierbar
cargo test --manifest-path src-tauri/Cargo.toml
```

- **Andere Adresse:** Debug-Bauten nehmen beim Bauen
  `TAURI_SYNERGIE_URL=http://localhost:3000/at-AT/dashboard`. Fertige Programme
  kennen nur `www.synergie.cc`. Im Android-Emulator leitet
  `adb reverse tcp:3000 tcp:3000` weiter.
- **Mac:** Der Rücksprung aus dem Browser geht erst, wenn die App in
  „Programme“ liegt. Mitteilungen gehen nur aus einer signierten App, für
  Versuche genügt `codesign --force --deep -s -`.
- **Symbole neu erzeugen:** `pnpm tauri icon icon/icon.json`. Der Mac hat eine
  eigene Vorlage mit Rand: `pnpm tauri icon icon/mac.svg -o /tmp/mac`, davon nur
  `icon.icns` nach `src-tauri/icons` legen. Der erste Befehl legt auch Größen
  an, die niemand braucht; nur die Dateien behalten, die es schon gibt.

## Einschalten

Im Dashboard unter „Verwaltung“ → „Einstellungen“ → „Funktionen“, Gruppe
„App“:

- **„App für Handy und Computer“** erlaubt das Anmelden in der App.
- **„Mitteilungen aufs Handy“** verschickt Mitteilungen. Ohne die Schlüssel
  unten bleibt es still.

Danach einmal `pnpm db:ensure-indexes` ausführen. Das legt die Regeln für zwei
Sammlungen an: `applogincodes` (Codes, nach zwei Minuten weg) und `appdevices`
(Handys).

### Umgebungsvariablen der Website

Alle dürfen fehlen. Dann gibt es die jeweilige Funktion nicht, sonst ändert
sich nichts.

| Name                  | Inhalt                                                        | Wofür                                        |
| --------------------- | ------------------------------------------------------------- | -------------------------------------------- |
| `APPLE_TEAM_ID`       | Team-ID, 10 Zeichen                                           | Links öffnen in der iPhone-App; Mitteilungen |
| `APNS_KEY`            | Inhalt der `.p8`-Datei für „Apple Push Notifications service“ | Mitteilungen aufs iPhone                     |
| `APNS_KEY_ID`         | Key-ID dazu                                                   | Mitteilungen aufs iPhone                     |
| `FCM_SERVICE_ACCOUNT` | Inhalt der JSON-Datei des Dienstkontos aus Firebase           | Mitteilungen auf Android                     |
| `ANDROID_CERT_SHA256` | SHA-256 des Zertifikats, mehrere mit Komma                    | Links öffnen in der Android-App              |

Ob die Links bereit sind, zeigen `/.well-known/apple-app-site-association` und
`/.well-known/assetlinks.json`: ohne Wert kommt 404. In `ANDROID_CERT_SHA256`
gehört auch das Zertifikat, mit dem Google Play die App selbst signiert (Play
Console → „App-Signatur“).

**Für die Adressen der Firmen** (`*.synergie.cc`) lesen Apple und Google diese
beiden Dateien unter `https://synergie.cc`, ohne `www`, und folgen dort keiner
Weiterleitung. Leitet Vercel `synergie.cc` als Ganzes auf `www.synergie.cc` um,
gehen die Links der Firmen nur im Browser auf. Auf Android 11 und älter gilt das
dann auch für die Links von `www.synergie.cc`, weil dort alle Adressen auf
einmal geprüft werden. Prüfen:

```sh
curl -sI https://synergie.cc/.well-known/assetlinks.json
curl -sI https://synergie.cc/.well-known/apple-app-site-association
```

Beide müssen mit `200` antworten, nicht mit `307` oder `308`. Sonst in Vercel
bei der Domain `synergie.cc` die Weiterleitung entfernen und stattdessen alles
außer `/.well-known/` weiterleiten.

## Mit GitHub bauen

„Actions“ → „App bauen“ → „Run workflow“. Die Programme liegen danach beim Lauf
unter „Artifacts“. Veröffentlicht wird dabei nichts. Ohne Secrets sind sie
unsigniert: Windows und Mac warnen beim Öffnen, Android und iPhone lassen sich
so nicht installieren.

Die Secrets gehören in die Umgebung `app` („Settings“ → „Environments“). Dort
lässt sich auch festlegen, wer einen Lauf freigeben muss.

| Secret                                                                     | Inhalt                                                                                               |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `APPLE_TEAM_ID`                                                            | Team-ID                                                                                              |
| `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`                    | Schlüssel aus App Store Connect: Inhalt der `.p8`-Datei, Key-ID, Issuer-ID                           |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`                          | Mac: Zertifikat „Developer ID Application“ als `.p12`, mit `base64` umgewandelt, und sein Passwort   |
| `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`       | Upload-Schlüssel: Keystore mit `base64` umgewandelt, Passwort (für Datei und Schlüssel gleich), Name |
| `GOOGLE_SERVICES_JSON`                                                     | Inhalt von `google-services.json` aus Firebase für `cc.synergie.app`                                 |
| `AZURE_SIGNING_ENDPOINT`, `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE` | Windows: Azure Artifact Signing                                                                      |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`                | Zugang dazu                                                                                          |

Schlüssel, Zertifikate, `google-services.json` und `keystore.properties` kommen
nie ins Repository, `apps/app/.gitignore` hält sie ab. Den Android-Schlüssel
und Apples `.p8`-Dateien gut aufheben: Apple gibt sie nur einmal heraus.

## Veröffentlichen

Vor jeder neuen Fassung `version` in `apps/app/src-tauri/tauri.conf.json`
erhöhen, die Stores nehmen keine Nummer zweimal.

- **Windows und Mac:** zum Herunterladen anbieten, nicht über einen Store. Die
  Anmeldung läuft im normalen Browser.
- **Android:** die `.aab`-Datei in der Play Console hochladen. Für einen kleinen
  Kreis reicht der interne Test.
- **iPhone:** die `.ipa`-Datei mit „Transporter“ hochladen, zuerst über
  TestFlight verteilen.

### iPhone: nicht gelistete App

Eine nicht gelistete App liegt im App Store, ist aber nur über ihren Link zu
finden. Das passt für Programme, die sich an Kunden und Partner einer Firma
richten. Ablauf: App wie üblich zur Prüfung einreichen, in den Hinweisen
schreiben, dass sie nicht gelistet sein soll, und den Antrag bei Apple stellen
(„Unlisted App Distribution“). Apple prüft sie wie jede andere:

- **Anmeldung (4.0):** läuft in der App in Apples eigenem Anmeldefenster
  (`ASWebAuthenticationSession`).
- **Eigener Nutzen (4.2):** eine App darf nicht nur eine Website sein. In den
  Hinweisen aufzählen, was sie kann: Mitteilungen, Zahl am Symbol, Fotos mit der
  Kamera, Dateien ansehen, sichern und teilen, Seite ohne Verbindung.
- **Anmelden mit anderen Konten (4.8):** bietet die Anmeldung zum Beispiel
  Google an, verlangt Apple daneben eine gleichwertige Möglichkeit, die wenig
  Daten verlangt, etwa „Mit Apple anmelden“. Einstellbar in Clerk.
- **Konto löschen (5.1.1(v)):** wer in der App ein Konto anlegen kann, muss es
  dort auch löschen können. In Clerk das Löschen durch die Nutzer erlauben,
  dann steht es im Profil. Gibt es Gründe, etwas aufzubewahren, gehört das in
  die Datenschutzerklärung.
- **Testkonto:** eigenes Konto mit einem erfundenen Projekt, Zugangsdaten nur in
  App Store Connect unter „App Review“ eintragen. Es darf keine Bestätigung per
  E-Mail oder SMS verlangen.
- **Angaben zum Datenschutz:** Name, E-Mail, Fotos, Nachrichten und
  Gerätekennung für Mitteilungen, alles nur für die Funktion der App.
- **Verschlüsselung:** die App nutzt nur übliche Verschlüsselung (HTTPS).
- **Käufe (3.1.1, 3.1.3):** in der App gibt es nichts zu kaufen und keinen
  Hinweis darauf, siehe „Was die App nicht zeigt“. Das Testkonto soll zu einer
  Firma mit laufendem Paket gehören.

Vorlage für die Hinweise:

> The app is for installation companies, their staff, partners and customers. It
> is published by Synergie Montagen Riegler GmbH and shows installation projects:
> messages, appointments, documents and photos from the site. Native features:
> push notifications, badge, camera upload, file preview, saving and sharing,
> offline screen. Nothing can be bought in the app. Please sign in with the test
> account; tap “Im Browser anmelden”, then “In der App weiter”. We would like to
> distribute the app unlisted.

## So funktioniert die Anmeldung

1. Die App erzeugt ein Geheimnis und öffnet `/app-anmeldung` mit dessen
   Prüfwert: am iPhone in Apples Anmeldefenster, auf Android in einem Tab über
   der App, am Computer im Browser.
2. Die Person meldet sich an, wie sie es im Browser gewohnt ist: mit Passwort,
   mit Google oder Microsoft oder mit dem Konto ihrer Firma, je nachdem, was in
   Clerk eingerichtet ist (`docs/anmeldung.md`). In der App selbst ginge das
   nicht, Google sperrt eingebettete Fenster. Dann bestätigt sie mit „In der App weiter“. Der Server
   legt einen Code an: gespeichert nur als Prüfwert, zwei Minuten gültig, einmal
   verwendbar.
3. Der Code kommt über `cc.synergie.app://` zurück. Die App tauscht Code
   und Geheimnis gegen ein Ticket, das 60 Sekunden gilt, und meldet damit an.

## So funktionieren die Mitteilungen

- **Anlässe:** dieselben wie bei „Mitteilungen“ im Dashboard (`daily/notify.ts`),
  dazu genau, was mit einem Termin passiert ist. Die App ist dort ein Weg neben
  E-Mail und Liste (`daily/appChannel.ts`).
- **Empfänger:** nur, wer es im Dashboard lesen darf, und nie, wer es selbst
  ausgelöst hat.
- **Einstellungen:** Jede Person wählt unter „Persönliche Einstellungen“ →
  „Mitteilungen“, was aufs Handy kommt. Ruhezeiten und stumme Projekte gelten
  auch hier.
- **Text:** ohne Namen und Inhalt, weil er am gesperrten Bildschirm steht. In
  der Sprache der Person, wie eine E-Mail.
- **Handys** bekommen sie über Apple und Google. Beim Abmelden wird das Gerät
  gelöscht, ebenso, wenn die App nicht mehr installiert ist.
- **Computer** zeigen neue Nachrichten, solange die App läuft, auch mit
  geschlossenem Fenster am Mac. Dafür muss „Ungelesene Nachrichten“
  eingeschaltet sein.
