// Server der App: holt die iGarten-Daten (kein CORS beim Original), speichert sie
// zwischen (lokal im Ordner .cache, auf Vercel nur vorübergehend in /tmp) und liefert sie an die App aus.
// Die Daten werden NICHT weiterverbreitet und gehören nicht ins Git-Repository.
// Gestartet wird lokal über server/index.ts, auf Vercel über api/index.ts.
import express from 'express'
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rothSuche } from './roth.js'
import { ausDatei, ausWebseite, KatalogFehler, listeKataloge, loescheKatalog, speichereKatalog } from './katalog.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Lokale Einstellungen (z. B. ANTHROPIC_API_KEY) aus .env laden. Die Datei ist in .gitignore.
if (existsSync(path.join(ROOT, '.env'))) {
  try {
    // eigener kleiner Leser, damit es auch mit älteren Node-Versionen geht
    for (const zeile of (await readFile(path.join(ROOT, '.env'), 'utf8')).split(/\r?\n/)) {
      const m = zeile.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  } catch (e) {
    console.warn(`.env konnte nicht gelesen werden: ${(e as Error).message}`)
  }
}
const { BILD_TYPEN, KI_MODELL, KiFehler, kiAktiv, planVorschlag } = await import('./ki.js')
const { MAX_LISTE } = await import('../src/lib/ki.js')
/** true, wenn die App auf Vercel läuft (Dateisystem nur in /tmp beschreibbar und nicht dauerhaft). */
export const AUF_VERCEL = !!process.env.VERCEL
const CACHE_ROOT = AUF_VERCEL ? '/tmp/pflanzenliste-cache' : path.join(ROOT, '.cache')
const CACHE_DIR = path.join(CACHE_ROOT, 'igarten')
const IGARTEN_BASE = 'https://app.igarten.ch/static/fixtures/'
const ERLAUBT = new Set(['daten_de.json', 'codes_de.json'])
const MAX_ALTER_MS = 7 * 24 * 60 * 60 * 1000 // höchstens einmal pro Woche neu laden

interface Meta {
  etag?: string
  lastModified?: string
  geholt: string // ISO-Datum des letzten erfolgreichen Abrufs
}

async function leseMeta(datei: string): Promise<Meta | null> {
  try {
    return JSON.parse(await readFile(path.join(CACHE_DIR, datei + '.meta.json'), 'utf8'))
  } catch {
    return null
  }
}

/** Liefert den Pfad zur lokalen Kopie und lädt bei Bedarf (älter als 7 Tage) neu. */
export async function holeIgarten(datei: string, erzwingen = false): Promise<{ pfad: string; meta: Meta }> {
  await mkdir(CACHE_DIR, { recursive: true })
  const pfad = path.join(CACHE_DIR, datei)
  const meta = await leseMeta(datei)
  const vorhanden = existsSync(pfad) && meta
  if (vorhanden && !erzwingen && Date.now() - Date.parse(meta.geholt) < MAX_ALTER_MS) {
    return { pfad, meta }
  }
  const headers: Record<string, string> = { 'User-Agent': 'Pflanzenliste (lokale Lern-App)' }
  if (vorhanden && meta.etag) headers['If-None-Match'] = meta.etag
  try {
    const res = await fetch(IGARTEN_BASE + datei, { headers })
    if (res.status === 304 && vorhanden) {
      const neu = { ...meta, geholt: new Date().toISOString() }
      await writeFile(pfad + '.meta.json', JSON.stringify(neu))
      return { pfad, meta: neu }
    }
    if (!res.ok) throw new Error(`iGarten antwortet mit ${res.status}`)
    const text = await res.text()
    JSON.parse(text) // nur gültiges JSON speichern
    const neu: Meta = {
      etag: res.headers.get('etag') ?? undefined,
      lastModified: res.headers.get('last-modified') ?? undefined,
      geholt: new Date().toISOString(),
    }
    await writeFile(pfad, text)
    await writeFile(pfad + '.meta.json', JSON.stringify(neu))
    return { pfad, meta: neu }
  } catch (err) {
    if (vorhanden) {
      console.warn(`iGarten nicht erreichbar, verwende lokale Kopie: ${(err as Error).message}`)
      return { pfad, meta }
    }
    throw err
  }
}

export const app = express()

app.get('/api/igarten/:datei', async (req, res) => {
  const datei = req.params.datei
  if (!ERLAUBT.has(datei)) {
    res.status(404).json({ fehler: 'Unbekannte Datei' })
    return
  }
  try {
    const { pfad, meta } = await holeIgarten(datei, req.query.neu === '1')
    res.setHeader('X-Igarten-Stand', meta.geholt)
    if (meta.lastModified) res.setHeader('X-Igarten-Last-Modified', meta.lastModified)
    res.type('application/json').sendFile(pfad, { dotfiles: 'allow' })
  } catch (err) {
    res.status(502).json({ fehler: `iGarten-Daten konnten nicht geladen werden: ${(err as Error).message}` })
  }
})

// Vorschaubilder (Thumbnails, ca. 190 × 130 px) aus iGarten, nur lokal zwischengespeichert.
// Nur Bilder, die in den iGarten-Daten vorkommen; nacheinander abgerufen, nie in Massen.
const BILD_DIR = path.join(CACHE_DIR, 'bilder')
const BILD_NAME = /^[^/\\]+\.(jpe?g|png)$/i
let bildKette: Promise<unknown> = Promise.resolve()

app.get('/api/igarten/bild/:datei', async (req, res) => {
  const datei = req.params.datei
  if (!BILD_NAME.test(datei) || datei.includes('..')) {
    res.status(400).json({ fehler: 'Ungültiger Bildname' })
    return
  }
  const pfad = path.join(BILD_DIR, datei)
  try {
    if (!existsSync(pfad)) {
      const laden = bildKette.then(async () => {
        if (existsSync(pfad)) return
        const r = await fetch('https://app.igarten.ch/static/plants/thumbs/' + encodeURIComponent(datei), {
          headers: { 'User-Agent': 'Pflanzenliste (lokale Lern-App)' },
        })
        if (!r.ok) throw new Error(`iGarten antwortet mit ${r.status}`)
        if (!(r.headers.get('content-type') ?? '').startsWith('image/')) throw new Error('kein Bild')
        await mkdir(BILD_DIR, { recursive: true })
        await writeFile(pfad, Buffer.from(await r.arrayBuffer()))
      })
      bildKette = laden.catch(() => {})
      await laden
    }
    res.setHeader('Cache-Control', 'private, max-age=604800')
    res.sendFile(pfad, { dotfiles: 'allow' })
  } catch (err) {
    res.status(502).json({ fehler: `Bild nicht verfügbar: ${(err as Error).message}` })
  }
})

app.get('/api/status', async (_req, res) => {
  const meta = await leseMeta('daten_de.json')
  let groesse = 0
  try {
    groesse = (await stat(path.join(CACHE_DIR, 'daten_de.json'))).size
  } catch {}
  res.json({ igarten: meta ? { ...meta, groesse } : null, online: AUF_VERCEL })
})

// Preisabfrage Roth Pflanzen AG für eine einzelne Pflanze (mit Cache, siehe server/roth.ts)
app.get('/api/preise/roth', async (req, res) => {
  const name = String(req.query.name ?? '').trim()
  if (!name) {
    res.status(400).json({ fehler: 'Name fehlt' })
    return
  }
  const syn = ([] as unknown[]).concat(req.query.syn ?? []).map(String).filter(Boolean).slice(0, 3)
  try {
    res.json(await rothSuche(CACHE_ROOT, name, syn, req.query.neu === '1'))
  } catch (err) {
    res.status(502).json({ fehler: `Roth Pflanzen nicht erreichbar: ${(err as Error).message}` })
  }
})

// Preislisten von Baumschul-Webseiten (siehe server/katalog.ts). Kataloge bleiben in .cache/kataloge.
const KATALOG_DIR = path.join(CACHE_ROOT, 'kataloge')
const katalogFehler = (res: express.Response, e: unknown) =>
  res.status(e instanceof KatalogFehler ? e.status : 500).json({ fehler: (e as Error).message })

app.post('/api/katalog/webseite', express.json(), async (req, res) => {
  try {
    res.json(await ausWebseite(String(req.body?.url ?? '')))
  } catch (e) {
    katalogFehler(res, e)
  }
})

app.post('/api/katalog/datei', express.raw({ type: '*/*', limit: '40mb' }), async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new KatalogFehler('Keine Datei erhalten.')
    res.json(await ausDatei(req.body, String(req.query.name ?? '')))
  } catch (e) {
    katalogFehler(res, e)
  }
})

// Auf Vercel gibt es keinen dauerhaften Speicher: Die App speichert die Kataloge dann im Browser.
app.use('/api/kataloge', (_req, res, weiter) => {
  if (AUF_VERCEL) res.json({ browser: true })
  else weiter()
})

app.get('/api/kataloge', async (_req, res) => {
  try {
    res.json(await listeKataloge(KATALOG_DIR))
  } catch (e) {
    katalogFehler(res, e)
  }
})

app.post('/api/kataloge', express.json({ limit: '30mb' }), async (req, res) => {
  try {
    await speichereKatalog(KATALOG_DIR, req.body ?? {})
    res.json({ ok: true })
  } catch (e) {
    katalogFehler(res, e)
  }
})

app.delete('/api/kataloge', async (req, res) => {
  try {
    await loescheKatalog(KATALOG_DIR, String(req.query.lieferant ?? ''))
    res.json({ ok: true })
  } catch (e) {
    katalogFehler(res, e)
  }
})

// KI-Vorschlag aus Plan-Screenshot oder Liste (Bild bzw. Text geht an die Claude API von Anthropic)
app.get('/api/ki/status', (_req, res) => {
  res.json({ aktiv: kiAktiv(), modell: KI_MODELL })
})

app.post('/api/ki/plan', express.json({ limit: '12mb' }), async (req, res) => {
  const { bild, mediaType, liste, hinweis, standort, vorhanden } = req.body ?? {}
  const mitListe = typeof liste === 'string' && !!liste.trim()
  if (!mitListe && (typeof bild !== 'string' || !bild || !BILD_TYPEN.includes(mediaType))) {
    res.status(400).json({ fehler: 'Bild oder Liste fehlt, oder das Bildformat wird nicht unterstützt (PNG, JPEG, WebP, GIF).' })
    return
  }
  if (!mitListe && bild.length > 7_000_000) {
    res.status(413).json({ fehler: 'Bild zu gross (höchstens etwa 5 MB).' })
    return
  }
  try {
    res.json(
      await planVorschlag({
        ...(mitListe ? { liste: liste.slice(0, MAX_LISTE) } : { bild, mediaType }),
        hinweis: typeof hinweis === 'string' ? hinweis.slice(0, 4000) : undefined,
        standort: typeof standort === 'string' ? standort.slice(0, 1000) : undefined,
        vorhanden: Array.isArray(vorhanden) ? vorhanden.map(String).slice(0, 200) : undefined,
      }),
    )
  } catch (e) {
    res.status(e instanceof KiFehler ? e.status : 500).json({ fehler: (e as Error).message })
  }
})

// Vectorworks: Paket (Scripts) in den App-Ordner «vectorworks» schreiben, direkt an Vectorworks senden
// (über die Brücke des lokalen Vectorworks-MCP, ohne es zu verändern) und gezählte Mengen lesen.
// Nur lokal: Vectorworks und die Scripts laufen auf demselben Rechner wie die App.
const VW_ROOT = path.join(ROOT, 'vectorworks')
type VwPaket = import('../src/lib/vectorworks.js').VwPaket
const { vwOrdnerName, vwScriptEinfuegen, vwScriptMengen, leseVwMengen } = await import('../src/lib/vectorworks.js')
const { brueckeStatus, fuehreAus, bericht, fehlerAus, BrueckenFehler } = await import('./vectorworks.js')

function nurLokal(res: express.Response): boolean {
  if (!AUF_VERCEL) return false
  res.status(501).json({ fehler: 'Nur in der lokalen App: die Online-Version kann nicht mit Vectorworks auf deinem Laptop sprechen.' })
  return true
}

async function schreibePaket(roh: unknown) {
  const paket = roh as VwPaket
  if (paket?.format !== 'pflanzenliste-vectorworks' || !Array.isArray(paket.zeilen)) throw new BrueckenFehler('Ungültiges Vectorworks-Paket.', 400)
  const ordner = path.join(VW_ROOT, vwOrdnerName(paket.projekt ?? {}))
  const dateien = {
    paket: path.join(ordner, 'paket.json'),
    einfuegen: path.join(ordner, 'einfuegen.py'),
    mengen: path.join(ordner, 'mengen_zaehlen.py'),
    ergebnis: path.join(ordner, 'mengen.json'),
  }
  await mkdir(ordner, { recursive: true })
  const mitZiel = { ...paket, mengenDatei: dateien.ergebnis }
  const scripts = { einfuegen: vwScriptEinfuegen(mitZiel), mengen: vwScriptMengen(mitZiel) }
  await writeFile(dateien.paket, JSON.stringify(mitZiel, null, 1), 'utf8')
  await writeFile(dateien.einfuegen, scripts.einfuegen, 'utf8')
  await writeFile(dateien.mengen, scripts.mengen, 'utf8')
  return { ordner, dateien, scripts }
}

async function leseMengen(projektName: string) {
  const datei = path.join(VW_ROOT, vwOrdnerName({ name: projektName }), 'mengen.json')
  const text = await readFile(datei, 'utf8')
  const s = await stat(datei)
  return { datei, geaendert: s.mtime.toISOString(), mengen: leseVwMengen(text) }
}

function vwFehler(res: express.Response, e: unknown) {
  res.status(e instanceof BrueckenFehler ? e.status : 500).json({ fehler: (e as Error).message })
}

app.get('/api/vectorworks/status', async (_req, res) => {
  if (nurLokal(res)) return
  res.json(await brueckeStatus())
})

app.post('/api/vectorworks/paket', express.json({ limit: '20mb' }), async (req, res) => {
  if (nurLokal(res)) return
  try {
    const { ordner, dateien } = await schreibePaket(req.body?.paket)
    res.json({ ordner, dateien })
  } catch (e) {
    vwFehler(res, e)
  }
})

/** Paket schreiben und sofort in Vectorworks ausführen: was = 'einfuegen' oder 'mengen'. */
app.post('/api/vectorworks/senden', express.json({ limit: '20mb' }), async (req, res) => {
  if (nurLokal(res)) return
  const was = req.body?.was === 'mengen' ? 'mengen' : 'einfuegen'
  try {
    const { dateien, scripts } = await schreibePaket(req.body?.paket)
    const antwort = await fuehreAus(scripts[was])
    const fehler = fehlerAus(antwort)
    if (fehler) throw new BrueckenFehler(`Vectorworks meldet: ${fehler}`, 502)
    const b = bericht(antwort)
    if (was === 'mengen') {
      // Das Script schreibt mengen.json; falls das nicht ging, das Ergebnis aus der Antwort nehmen
      let m
      try {
        m = await leseMengen(req.body.paket.projekt?.name ?? '')
      } catch {
        if (!b) throw new BrueckenFehler('Vectorworks hat keine Mengen geliefert.', 502)
        m = { datei: dateien.ergebnis, geaendert: new Date().toISOString(), mengen: leseVwMengen(JSON.stringify(b)) }
      }
      res.json({ dateien, ...m })
    } else {
      res.json({ dateien, bericht: b ?? antwort })
    }
  } catch (e) {
    vwFehler(res, e)
  }
})

app.get('/api/vectorworks/mengen', async (req, res) => {
  if (nurLokal(res)) return
  try {
    res.json(await leseMengen(String(req.query.projekt ?? '')))
  } catch (e) {
    const fehlt = (e as NodeJS.ErrnoException).code === 'ENOENT'
    res.status(fehlt ? 404 : 400).json({ fehler: fehlt ? 'Noch keine Mengen aus Vectorworks. Führe zuerst in Vectorworks «Mengen an App» aus.' : (e as Error).message })
  }
})

export default app
