# Pflanzenliste

Web-App, mit der du für ein Bepflanzungsprojekt eine vollständige, druckbare Pflanzenliste erstellst:
Pflanzen aus dem iGarten-Katalog suchen, Fläche oder Stückzahl erfassen, Qualität, Lieferant und Preis eintragen,
und die Liste als Excel-Datei mit echten Formeln und farbigem Blütenkalender exportieren.

Gedacht für Lernende Zeichner/innen EFZ Landschaftsarchitektur und Landschaftsgärtner/innen.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer.

```bash
npm install
npm run dev
```

Dann im Browser <http://localhost:5173> öffnen. Beim ersten Start lädt der lokale Server die iGarten-Daten
(ca. 13 MB) und speichert sie im Ordner `.cache/` auf deinem Computer. Danach wird höchstens einmal pro Woche neu geladen.

## Was die App kann

- **Projekte** anlegen (Name, Ort, Bearbeiter/in, Datum), lokal im Browser speichern, als `.json` sichern und importieren
- **Suche** über botanische und deutsche Namen und Synonyme (z. B. «Sorbus aria» findet *Aria edulis*), mit Tippfehler-Toleranz
- **Filter**: Stauden, Gehölze, Gräser, Zwiebeln, Wasserpflanzen, Licht, Feuchtigkeit, Lebensbereich, Blütezeit, Farbe, max. Höhe,
  einheimisch, ohne giftige; invasive Neophyten sind standardmässig ausgeblendet
- **Liste** mit Gruppen (Bäume, Sträucher/Hecke, Leitstauden, Begleitstauden, Bodendecker, Gräser, Zwiebeln, Wasser-/Uferpflanzen, Wiese)
  und Bereich/Beet; Menge als «Fläche × Stk/m²» (Stk/m² aus dem iGarten-Pflanzabstand) oder als Stückzahl
- **Preise** mit Qualität und Lieferant, Rabatt global und pro Lieferant, MwSt. (Standard 8.1 %)
- **Roth Pflanzen AG**: Preis wird bei Wahl von Lieferant und Qualität automatisch abgefragt (einzeln, gecacht 30 Tage, mit Stand).
- **Preislisten anderer Baumschulen** (Knopf «Preislisten»): Webseite eingeben, die App sucht dort die Preisliste (PDF, Excel .xlsx oder CSV), liest sie ein (Spalten automatisch erkannt, von Hand änderbar) und speichert sie lokal in `.cache/kataloge`. Danach kommen die Preise für diesen Lieferanten automatisch. Für unordentliche Listen gibt es eine KI-Hilfe (Prompt kopieren, Antwort einfügen, ohne Schlüssel). robots.txt wird beachtet; gesperrte Seiten: Datei von Hand herunterladen und mit «Datei wählen» einlesen.
  «Lieferant für alle Pflanzen» setzt den Lieferanten überall; Pflanzen oder Qualitäten, die es nicht gibt, werden gelb markiert
- **Stk/m²** automatisch: iGarten-Pflanzabstand, sonst Angabe von Roth, sonst Schätzung nach Wuchshöhe (Herkunft wird angezeigt)
- **Standort-Assistent**: Licht, Bodenfeuchte, max. Höhe, Winterhärtezone, Lebensbereich, pH, Nährstoffe, Streusalz, ohne giftige,
  nur einheimisch, Winteraspekt; Vorschläge mit Begründung pro Gruppe (Leitstauden, Begleitstauden, Bodendecker …)
- **Farbkonzept**: Vorlagen (Ton in Ton, Komplementär, Weisser Garten …), Farbwirkung pro Monat, Blühlücken, unpassende Pflanzen
- **Bilder** aus iGarten (Vorschaubilder): Bildtyp für alle wählen (Habitus, Blüte, Blatt …), pro Pflanze änderbar, im Excel als Spalte «Bild»
- **Dunkelmodus** (Knopf oben rechts)
- **Pflanzplan (CAD)**: Beete als Polygon oder Rechteck zeichnen (Längen tippen, 45°-Fang, Raster), Pflanzen einzeln, in Reihen
  oder flächig im Dreiecksverband setzen, Planunterlage laden und einpassen, Rückgängig; Export als DXF (Vectorworks), CSV, SVG
- **Jahresaspekt**: pro Monat Bilder der Pflanzen, die blühen, fruchten, sich färben oder im Winter Struktur geben
- **Pflegeplan** aus den iGarten-Pflegehinweisen (Rückschnitt, Teilen, Auslichten, Düngen …), auch als Excel-Blatt
- **Kostenvergleich** mehrerer Lieferanten mit günstigster Kombination
- **Ökowert**: einheimisch, Nahrung für Insekten (geschätzt), Blühangebot, Früchte, Wildformen, Neophyten
- **Vorlagen**: Pflanzenkombinationen speichern und mit neuer Fläche in andere Projekte einfügen
- **Kürzel** automatisch und eindeutig («Ac ca», auf Wunsch «Ac»)
- **Blütenkalender** in Blütenfarbe, Laubzeit hellgrün; Farbe pro Pflanze anpassbar
- **Excel-Export** nach Vorlage: Formeln für Stück, Rabatt, Netto, Total, Summe und MwSt., Eingabezellen (gelb) für Rabatt und MwSt.,
  Blatt «Legende» mit Qualitätskürzeln und Farben, A3 quer, Titelzeile wiederholt, Kopf- und Fusszeile
- **CSV-Export** mit Kürzel, Name, Pflanzabstand und Stückzahl für Vectorworks/CAD
- **KI-Vorschlag aus Plan** (Knopf «KI aus Plan»): Die App erzeugt einen Prompt (mit deinen Zusatzinfos und dem Standort), den du
  zusammen mit dem Plan-Screenshot in eine beliebige KI mit Bildverständnis gibst (Claude, ChatGPT, Gemini, Copilot …). Die Antwort
  (JSON-Codeblock) fügst du wieder in die App ein. Die Vorschläge werden iGarten-Pflanzen zugeordnet (Sorte, Synonym, Art, deutscher
  Name) und lassen sich einzeln oder alle auf einmal übernehmen. Kostenlos, kein Schlüssel nötig. Optional geht es auch direkt über
  die Claude API mit eigenem Schlüssel (siehe unten).

## Start ohne Terminal (Windows)

Einmal `Desktop-Verknuepfung erstellen.bat` doppelklicken. Danach startet die Verknüpfung «Pflanzenliste» auf dem Desktop
die App: Sie holt Aktualisierungen von GitHub, installiert bei Bedarf Pakete, baut die App und öffnet http://localhost:5174.

## KI-Vorschlag direkt per API (optional)

Nur nötig, wenn du den Weg über Kopieren und Einfügen nicht willst.


1. Auf [console.anthropic.com](https://console.anthropic.com) ein Konto erstellen, unter «Billing» Guthaben laden
   (die API wird separat vom Claude-Abo nach Verbrauch abgerechnet) und unter «API Keys» einen Schlüssel erstellen.
2. Im App-Ordner `.env.beispiel` kopieren, die Kopie `.env` nennen und den Schlüssel nach `ANTHROPIC_API_KEY=` einfügen.
3. App neu starten. `.env` ist in `.gitignore` und wird nie hochgeladen. Den Schlüssel niemandem schicken.

Kosten: Modell Claude Opus 5.5 (USD 4 pro Million Eingabe-Token, USD 20 pro Million Ausgabe-Token). Ein Plan-Screenshot
kostet meist etwa USD 0.03 bis 0.15; die App zeigt nach jeder Auswertung die ungefähren Kosten an. In der Console kann
ein monatliches Ausgabenlimit gesetzt werden. Das Bild wird zur Auswertung an Anthropic geschickt.

Geplant: Import von Preislisten und Whitelist, Plausibilitätsprüfung, PDF.

## Vectorworks

Reiter **Vectorworks** im Projekt:

- **In Vectorworks einfügen**: legt im aktiven Dokument pro Pflanze ein Symbol «Pfl_Kürzel» an (Kreis in Blütenfarbe mit Kürzel; bestehende Symbole bleiben unverändert), zeichnet eine Legende (Ebene «Legende (App)») und erstellt das Arbeitsblatt «Pflanzenliste (App)». Dessen Spalte «Anzahl Plan» zählt mit `=COUNT((S='Pfl_…'))` live, wie viele Symbole im Plan stehen. Beete und Pflanzen aus dem Pflanzplan der App kommen beim ersten Mal auf die Ebenen «Beete (App)» und «Pflanzen (App)».
- **Mengen aus Vectorworks aktualisieren**: zählt die Symbole pro Kürzel und zeigt alte und neue Mengen; «Übernehmen» setzt sie als Stückzahl.

Die direkte Verbindung nutzt die Brücke eines lokal installierten Vectorworks-MCP (Palette «VWX Bridge», Ordner `%APPDATA%\Nemetschek\Vectorworks\<Jahr>\Plug-ins\VW-MCP\ipc`). Die App legt dort nur Aufträge ab, wie der MCP-Server selbst, und ändert am MCP nichts. Ohne Brücke: «Scripts im App-Ordner speichern» schreibt `vectorworks\<Projekt>\einfuegen.py` und `mengen_zaehlen.py`; die App zeigt einen Text, den man Claude (mit Vectorworks-MCP) gibt, oder man führt das Script im Script-Editor von Vectorworks aus.

## Daten und Rechtliches

- Pflanzendaten: [iGarten](https://www.igarten.ch). Die Daten werden nur zur Laufzeit geladen und lokal zwischengespeichert,
  nicht weitergegeben und nicht in dieses Repository übernommen (`.cache/` ist in `.gitignore`). Bilder werden nur verlinkt.
- Das Projekt ist für den privaten und schulischen Gebrauch gedacht.

## Entwicklung

```bash
npm test          # Einheitstests (Berechnung, iGarten-Decodierung, Excel-Formeln)
npm run typecheck
npm start         # gebaute Version auf http://localhost:5174
```

Aufbau: `src/lib` enthält die Logik (Decodierung, Berechnung, Kürzel, Excel, CSV), `src/components` die Oberfläche,
`server/index.ts` den kleinen lokalen Server (Proxy und Cache für iGarten).

## Online-Version (Vercel, kostenlos)

Die App kann zusätzlich auf [Vercel](https://vercel.com) laufen (Hobby-Plan, kostenlos). Vercel baut nach jedem Merge auf `main`
automatisch neu. Der Server läuft dort als Funktion (`api/index.ts`, Einstellungen in `vercel.json`).

- **Passwort**: `middleware.ts` fragt vor jeder Seite nach einem Passwort (Benutzername egal). Das Passwort steht auf Vercel unter
  Projekt → Settings → Environment Variables als `APP_PASSWORT`. Ohne diese Variable bleibt die App gesperrt.
- **Projekte und Preislisten-Kataloge** werden online im Browser gespeichert (nicht auf dem Server). Lokal gespeicherte Projekte
  und Kataloge sind online also nicht automatisch da: Projekte als `.json` exportieren und online importieren.
- **iGarten-Daten, Bilder und Roth-Preise** werden online nur vorübergehend zwischengespeichert und deshalb öfter neu geladen.
- **Grenzen**: Hochgeladene Dateien (Preisliste, Plan-Screenshot für die Claude API) dürfen online höchstens etwa 4 MB gross sein.
  Die Claude API funktioniert online nur, wenn `ANTHROPIC_API_KEY` auf Vercel eingetragen ist; Copy & Paste geht immer.
