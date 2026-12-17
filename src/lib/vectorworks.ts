// Austausch mit Vectorworks.
//
// Hinweg: Die App erzeugt ein Python-Script für Vectorworks («einfuegen.py»). Es legt pro
// Pflanze ein Symbol «Pfl_<Kürzel>» an (Kreis in Blütenfarbe mit Kürzel), zeichnet eine
// Legende, erstellt das Arbeitsblatt «Pflanzenliste (App)» mit einer Zählformel pro Kürzel
// und setzt – falls in der App gezeichnet – Beete und Pflanzen auf eigene Ebenen.
//
// Rückweg: «mengen_zaehlen.py» zählt in Vectorworks die Symbole pro Kürzel und schreibt das
// Ergebnis als JSON (VwMengen) in den App-Ordner. Die App liest die Datei und übernimmt die Mengen.
//
// Die Scripts brauchen nur vs.* und die Python-Standardbibliothek. Man kann sie in Vectorworks
// im Script-Editor ausführen oder über ein Vectorworks-MCP (Werkzeug execute_script).
import { stueck } from './berechnung'
import type { Plan, Position, Projekt } from './model'
import { flaeche } from './plan'

export const VW_EBENE_PFLANZEN = 'Pflanzen (App)'
export const VW_EBENE_BEETE = 'Beete (App)'
export const VW_EBENE_LEGENDE = 'Legende (App)'
export const VW_ARBEITSBLATT = 'Pflanzenliste (App)'

export interface VwZeile {
  posId: string
  kuerzel: string
  symbol: string // Symbolname in Vectorworks
  botanisch: string
  deutsch: string
  gruppe: string
  qualitaet: string
  mengeApp: number
  d: number // Symboldurchmesser in m
  farbe: string // Hex ohne #
}

export interface VwPaket {
  format: 'pflanzenliste-vectorworks'
  version: 1
  projekt: { id: string; name: string; ort: string }
  erstellt: string
  zeilen: VwZeile[]
  beete: { name: string; flaecheM2: number; punkte: [number, number][] }[]
  pflanzen: { symbol: string; x: number; y: number }[]
  /** Wohin mengen_zaehlen.py das Ergebnis schreibt (nur bei lokaler App bekannt). */
  mengenDatei?: string
}

/** Ergebnis von mengen_zaehlen.py. */
export interface VwMengen {
  format: 'pflanzenliste-vectorworks-mengen'
  projektId: string
  dokument?: string
  gezaehlt: string
  mengen: { kuerzel: string; symbol: string; anzahl: number }[]
}

/** Symbolname aus dem Kürzel. Nur Zeichen, die in Vectorworks-Kriterien keine Probleme machen. */
export function vwSymbolName(kuerzel: string): string {
  const k = kuerzel.normalize('NFC').replace(/[^\p{L}\p{N}_.-]+/gu, '_').replace(/^_+|_+$/g, '')
  return `Pfl_${k || 'ohne'}`
}

export interface VwPositionInfo {
  botanisch: string
  deutsch: string
  d: number
  farbe?: string
}

export function erzeugeVwPaket(projekt: Projekt, info: (pos: Position) => VwPositionInfo, mengenDatei?: string): VwPaket {
  const plan: Plan | undefined = projekt.plan
  const gesehen = new Map<string, number>()
  const symbolVon = new Map<string, string>()
  const zeilen: VwZeile[] = projekt.positionen.map((pos) => {
    let symbol = vwSymbolName(pos.kuerzel)
    // doppelte Kürzel: zweites Symbol bekommt eine Nummer, damit die Zählung eindeutig bleibt
    const n = gesehen.get(symbol) ?? 0
    gesehen.set(symbol, n + 1)
    if (n) symbol = `${symbol}_${n + 1}`
    symbolVon.set(pos.id, symbol)
    const i = info(pos)
    return {
      posId: pos.id,
      kuerzel: pos.kuerzel,
      symbol,
      botanisch: i.botanisch,
      deutsch: i.deutsch,
      gruppe: pos.gruppe,
      qualitaet: pos.angebot.qualitaet?.trim() ?? '',
      mengeApp: stueck(pos),
      d: Math.round(i.d * 1000) / 1000,
      farbe: (i.farbe ?? 'B9C98F').replace('#', '').toUpperCase(),
    }
  })
  return {
    format: 'pflanzenliste-vectorworks',
    version: 1,
    projekt: { id: projekt.id, name: projekt.name, ort: projekt.ort },
    erstellt: new Date().toISOString(),
    zeilen,
    beete: (plan?.beete ?? []).map((b) => ({ name: b.name, flaecheM2: Math.round(flaeche(b.punkte) * 10) / 10, punkte: b.punkte })),
    pflanzen: (plan?.pflanzen ?? []).flatMap((p) => {
      const symbol = symbolVon.get(p.posId)
      return symbol ? [{ symbol, x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }] : []
    }),
    mengenDatei,
  }
}

/** Python-Stringliteral (JSON-Strings sind gültige Python-Strings). */
function py(s: string): string {
  return JSON.stringify(s)
}

/** Gemeinsamer Kopf beider Scripts: Daten und Hilfsfunktionen. */
function kopf(paket: VwPaket, titel: string): string {
  return `# -*- coding: utf-8 -*-
# ${titel}
# Erstellt von der Pflanzenlisten-App für das Projekt «${paket.projekt.name.replace(/[\r\n]+/g, ' ')}».
# Ausführen: in Vectorworks als Python-Script (Script-Editor) oder über ein
# Vectorworks-MCP mit execute_script. Verändert nur das aktive Dokument.
import json
import vs

DATEN = json.loads(${py(JSON.stringify(paket))})

def _leer(h):
    if h is None:
        return True
    try:
        return vs.GetTypeN(h) == 0
    except Exception:
        return True

def _zaehle(symbol):
    return int(vs.Count("(S='" + symbol + "')"))
`
}

/** Script für den Hinweg: Symbole, Legende, Arbeitsblatt, Beete und Pflanzen. */
export function vwScriptEinfuegen(paket: VwPaket): string {
  return (
    kopf(paket, 'Pflanzenliste in Vectorworks einfügen') +
    `
EBENE_PFLANZEN = ${py(VW_EBENE_PFLANZEN)}
EBENE_BEETE = ${py(VW_EBENE_BEETE)}
EBENE_LEGENDE = ${py(VW_EBENE_LEGENDE)}
ARBEITSBLATT = ${py(VW_ARBEITSBLATT)}

# Plan-Koordinaten der App sind Meter. Umrechnung in die Einheit des Dokuments.
_einheit = vs.GetUnits()
_upi = _einheit[3]  # Einheiten pro Zoll (mm: 25.4, m: 0.0254)
M = _upi / 0.0254

def _farbe(hexwert):
    r = int(hexwert[0:2], 16); g = int(hexwert[2:4], 16); b = int(hexwert[4:6], 16)
    return (r * 257, g * 257, b * 257)

def _ebene(name):
    vs.Layer(name)

def _kreis_mit_text(x, y, d, hexwert, text):
    r = d / 2.0
    vs.Oval((x - r, y + r), (x + r, y - r))
    h = vs.LNewObj()
    vs.SetFPat(h, 1)
    vs.SetFillBack(h, _farbe(hexwert))
    vs.SetPenFore(h, (0, 0, 0))
    vs.TextJust(2)
    vs.TextVerticalAlign(3)
    vs.MoveTo(x, y)
    vs.CreateText(text)

bericht = {"symbole_neu": [], "symbole_vorhanden": [], "pflanzen": 0, "beete": 0, "hinweise": []}

# 1) Symbole: eines pro Pflanze. Bestehende bleiben unverändert (eigene Grafik bleibt erhalten).
vs.NameClass("Pflanzen-App")
for z in DATEN["zeilen"]:
    if not _leer(vs.GetObject(z["symbol"])):
        bericht["symbole_vorhanden"].append(z["symbol"])
        continue
    vs.BeginSym(z["symbol"])
    _kreis_mit_text(0, 0, z["d"] * M, z["farbe"], z["kuerzel"])
    vs.EndSym()
    bericht["symbole_neu"].append(z["symbol"])

# Lage von Legende und Arbeitsblatt: rechts neben dem Plan der App, sonst beim Nullpunkt
xs = [p["x"] for p in DATEN["pflanzen"]] + [q[0] for b in DATEN["beete"] for q in b["punkte"]]
ys = [p["y"] for p in DATEN["pflanzen"]] + [q[1] for b in DATEN["beete"] for q in b["punkte"]]
lx = (max(xs) + 3.0) if xs else 0.0
ly = max(ys) if ys else 0.0

# 2) Beete und Pflanzen aus dem Pflanzplan der App (nur beim ersten Mal, sonst doppelt)
if DATEN["pflanzen"] or DATEN["beete"]:
    schon = int(vs.Count("(L='" + EBENE_PFLANZEN + "')")) + int(vs.Count("(L='" + EBENE_BEETE + "')"))
    if schon:
        bericht["hinweise"].append("Ebenen «" + EBENE_PFLANZEN + "»/«" + EBENE_BEETE + "» enthalten schon Objekte: Plan nicht nochmals gesetzt.")
    else:
        _ebene(EBENE_BEETE)
        vs.NameClass("Pflanzen-App-Beete")
        for b in DATEN["beete"]:
            vs.ClosePoly()
            vs.BeginPoly()
            for q in b["punkte"]:
                vs.AddPoint((q[0] * M, q[1] * M))
            vs.EndPoly()
            h = vs.LNewObj()
            vs.SetFPat(h, 0)
            bericht["beete"] += 1
        _ebene(EBENE_PFLANZEN)
        vs.NameClass("Pflanzen-App")
        for p in DATEN["pflanzen"]:
            vs.Symbol(p["symbol"], (p["x"] * M, p["y"] * M), 0)
            bericht["pflanzen"] += 1

# 3) Gezeichnete Legende (Kreise sind keine Symbole, damit sie nicht mitgezählt werden)
schon_legende = int(vs.Count("(L='" + EBENE_LEGENDE + "')"))
if schon_legende:
    bericht["hinweise"].append("Ebene «" + EBENE_LEGENDE + "» enthält schon eine Legende: nicht nochmals gezeichnet.")
else:
    _ebene(EBENE_LEGENDE)
    vs.NameClass("Pflanzen-App-Legende")
    zeile = 0.8 * M
    vs.TextJust(1)
    vs.TextVerticalAlign(3)
    vs.MoveTo(lx * M, ly * M + zeile)
    vs.CreateText("Legende Pflanzen")
    for i, z in enumerate(DATEN["zeilen"]):
        y = ly * M - i * zeile
        d = min(z["d"], 0.6) * M
        _kreis_mit_text(lx * M + 0.3 * M, y, d, z["farbe"], z["kuerzel"])
        vs.TextJust(1)
        vs.TextVerticalAlign(3)
        vs.MoveTo(lx * M + 0.8 * M, y)
        text = z["botanisch"]
        if z["deutsch"]:
            text += " – " + z["deutsch"]
        if z["qualitaet"]:
            text += " (" + z["qualitaet"] + ")"
        vs.CreateText(text)

# 4) Arbeitsblatt mit Zählformel: zählt live, wie viele Symbole im Plan stehen
kopfzeile = ["Kürzel", "Botanischer Name", "Deutscher Name", "Gruppe", "Qualität", "Anzahl Plan", "Menge App"]
zeilen = len(DATEN["zeilen"]) + 1
spalten = len(kopfzeile)
ws = vs.GetObject(ARBEITSBLATT)
neu = _leer(ws)
if neu:
    ws = vs.CreateWS(ARBEITSBLATT, zeilen, spalten)
else:
    r, c = vs.GetWSRowColumnCount(ws)
    if r > zeilen:
        vs.DeleteWSRows(ws, zeilen + 1, r - zeilen)
    elif r < zeilen:
        vs.InsertWSRows(ws, r + 1, zeilen - r)
    if c < spalten:
        vs.InsertWSColumns(ws, c + 1, spalten - c)
for j, t in enumerate(kopfzeile):
    vs.SetWSCellFormulaN(ws, 1, j + 1, 1, j + 1, t)
for i, z in enumerate(DATEN["zeilen"]):
    r = i + 2
    werte = [z["kuerzel"], z["botanisch"], z["deutsch"], z["gruppe"], z["qualitaet"],
             "=COUNT((S='" + z["symbol"] + "'))", str(z["mengeApp"])]
    for j, w in enumerate(werte):
        vs.SetWSCellFormulaN(ws, r, j + 1, r, j + 1, w)
vs.RecalculateWS(ws)
if neu:
    vs.CreateWSImage(ws, (lx * M, ly * M - (len(DATEN["zeilen"]) + 2) * 0.8 * M))

vs.ReDrawAll()
bericht["arbeitsblatt"] = ARBEITSBLATT + (" (neu)" if neu else " (aktualisiert)")
__result__ = json.dumps(bericht, ensure_ascii=False)
print(__result__)
`
  )
}

/** Script für den Rückweg: Symbole zählen und das Ergebnis für die App speichern. */
export function vwScriptMengen(paket: VwPaket): string {
  return (
    kopf(paket, 'Mengen an die Pflanzenlisten-App') +
    `
import datetime
import os

ergebnis = {
    "format": "pflanzenliste-vectorworks-mengen",
    "projektId": DATEN["projekt"]["id"],
    "dokument": vs.GetFName(),
    "gezaehlt": datetime.datetime.now().isoformat(timespec="seconds"),
    "mengen": [{"kuerzel": z["kuerzel"], "symbol": z["symbol"], "anzahl": _zaehle(z["symbol"])} for z in DATEN["zeilen"]],
}
text = json.dumps(ergebnis, ensure_ascii=False, indent=1)
ziel = DATEN.get("mengenDatei")
if ziel:
    try:
        os.makedirs(os.path.dirname(ziel), exist_ok=True)
        with open(ziel, "w", encoding="utf-8") as f:
            f.write(text)
        ergebnis["gespeichert"] = ziel
    except Exception as e:
        ergebnis["fehler"] = "Datei nicht geschrieben: " + str(e)
__result__ = json.dumps(ergebnis, ensure_ascii=False)
print(__result__)
`
  )
}

/** Liest das Ergebnis von mengen_zaehlen.py (Datei oder eingefügter Text). */
export function leseVwMengen(text: string): VwMengen {
  let roh: unknown
  try {
    roh = JSON.parse(text.trim().replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Das ist kein gültiges Mengen-Ergebnis aus Vectorworks (JSON erwartet).')
  }
  const m = roh as Partial<VwMengen>
  if (m?.format !== 'pflanzenliste-vectorworks-mengen' || !Array.isArray(m.mengen)) throw new Error('Das ist kein Mengen-Ergebnis aus Vectorworks.')
  return {
    format: m.format,
    projektId: String(m.projektId ?? ''),
    dokument: m.dokument ? String(m.dokument) : undefined,
    gezaehlt: String(m.gezaehlt ?? ''),
    mengen: m.mengen
      .filter((x) => x && typeof x.kuerzel === 'string')
      .map((x) => ({ kuerzel: x.kuerzel, symbol: String(x.symbol ?? vwSymbolName(x.kuerzel)), anzahl: Math.max(0, Math.round(Number(x.anzahl) || 0)) })),
  }
}

export interface VwAbgleich {
  posId: string
  kuerzel: string
  alt: number
  neu: number
}

/** Ordnet die gezählten Mengen den Positionen zu (über den Symbolnamen, sonst das Kürzel). */
export function vwAbgleich(projekt: Projekt, mengen: VwMengen): VwAbgleich[] {
  const paket = erzeugeVwPaket(projekt, () => ({ botanisch: '', deutsch: '', d: 0 }))
  const nachSymbol = new Map(mengen.mengen.map((m) => [m.symbol, m.anzahl]))
  const nachKuerzel = new Map(mengen.mengen.map((m) => [m.kuerzel, m.anzahl]))
  const out: VwAbgleich[] = []
  for (const z of paket.zeilen) {
    const neu = nachSymbol.get(z.symbol) ?? nachKuerzel.get(z.kuerzel)
    if (neu === undefined) continue
    out.push({ posId: z.posId, kuerzel: z.kuerzel, alt: z.mengeApp, neu })
  }
  return out
}

/** Übernimmt die gewählten Mengen als Stückzahl (Modus «Stück»). */
export function vwMengenUebernehmen(projekt: Projekt, abgleich: VwAbgleich[], gewaehlt: Set<string>): Projekt {
  const m = new Map(abgleich.filter((a) => gewaehlt.has(a.posId)).map((a) => [a.posId, a.neu]))
  if (!m.size) return projekt
  return {
    ...projekt,
    positionen: projekt.positionen.map((p) => (m.has(p.id) ? { ...p, mengenmodus: 'stueck' as const, stueckDirekt: m.get(p.id) } : p)),
  }
}

/** Ordnername im App-Ordner «vectorworks» für ein Projekt. */
export function vwOrdnerName(projekt: { name: string }): string {
  return projekt.name.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'Projekt'
}

/** Text für Claude mit Vectorworks-MCP. */
export function vwAnweisung(pfad: string, was: 'einfuegen' | 'mengen'): string {
  const code = `exec(open(r'${pfad}', encoding='utf-8').read(), globals())`
  return was === 'einfuegen'
    ? `Füge mit dem Vectorworks-MCP meine Pflanzenliste ins aktive Dokument ein: Führe mit execute_script genau diesen Code aus und zeig mir danach das Ergebnis.\n\n${code}`
    : `Zähle mit dem Vectorworks-MCP die Pflanzen für meine Pflanzenlisten-App: Führe mit execute_script genau diesen Code aus und sag mir, ob die Datei gespeichert wurde.\n\n${code}`
}

