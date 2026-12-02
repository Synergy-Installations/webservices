# W-08 Google-Bewertungen automatisch – Anleitung

**Ursache, warum bisher nichts passiert ist:** Der Abruf (Variante A, Google Places API, Aktualisierung einmal täglich, ohne Datum) ist in der Website bereits eingebaut. Es fehlen nur zwei Schlüssel in Vercel. Ohne sie zeigt die Seite weiter die festen Bewertungen.

## Schritte für Michael (ca. 15 Minuten)
1. https://console.cloud.google.com öffnen, mit dem Google-Konto anmelden, das das Unternehmensprofil verwaltet.
2. Oben „Projekt auswählen“ → „Neues Projekt“ → Name `synergie-website` → Erstellen.
3. Menü „APIs & Dienste“ → „Bibliothek“ → **„Places API (New)“** suchen → Aktivieren (Rechnungskonto hinterlegen; bei dieser Nutzung fallen in der Regel keine Kosten an, bitte Google-Preise prüfen).
4. „APIs & Dienste“ → „Anmeldedaten“ → „Anmeldedaten erstellen“ → „API-Schlüssel“. Danach „Schlüssel einschränken“: API-Einschränkung = nur „Places API (New)“.
5. Place-ID finden: https://developers.google.com/maps/documentation/places/web-service/place-id → „Synergie Montagen Riegler“ suchen → ID kopieren (beginnt meist mit `ChIJ…`).
6. **Beide Werte nicht per Mail schicken.** Elias trägt sie in Vercel ein (oder Michael selbst: Vercel → Projekt → Settings → Environment Variables):
   - `GOOGLE_PLACES_API_KEY` = API-Schlüssel
   - `GOOGLE_PLACE_ID` = Place-ID
7. Neu veröffentlichen lassen. Neue Bewertungen erscheinen danach spätestens nach 24 Stunden.
