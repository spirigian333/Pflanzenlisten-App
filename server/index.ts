// Lokaler Server: holt die iGarten-Daten (kein CORS beim Original), speichert sie
// nur auf diesem Computer im Ordner .cache und liefert sie an die App aus.
// Die Daten werden NICHT weiterverbreitet und gehören nicht ins Git-Repository.
import express from 'express'
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rothSuche } from './roth'
import { ausDatei, ausWebseite, KatalogFehler, listeKataloge, loescheKatalog, speichereKatalog } from './katalog'
import { auftrag, starteShopAuftrag } from './shop'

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
const { BILD_TYPEN, KI_MODELL, KiFehler, kiAktiv, planVorschlag } = await import('./ki')
const CACHE_DIR = path.join(ROOT, '.cache', 'igarten')
const IGARTEN_BASE = 'https://app.igarten.ch/static/fixtures/'
const ERLAUBT = new Set(['daten_de.json', 'codes_de.json'])
const MAX_ALTER_MS = 7 * 24 * 60 * 60 * 1000 // höchstens einmal pro Woche neu laden
const PORT = Number(process.env.PORT ?? 5174)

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

const app = express()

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
  res.json({ igarten: meta ? { ...meta, groesse } : null })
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
    res.json(await rothSuche(path.join(ROOT, '.cache'), name, syn, req.query.neu === '1'))
  } catch (err) {
    res.status(502).json({ fehler: `Roth Pflanzen nicht erreichbar: ${(err as Error).message}` })
  }
})

// Preislisten von Baumschul-Webseiten (siehe server/katalog.ts). Kataloge bleiben in .cache/kataloge.
const KATALOG_DIR = path.join(ROOT, '.cache', 'kataloge')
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

// Shop-Leser: Kategorien eines Onlineshops im Hintergrund lesen (Fortschritt abfragen)
app.post('/api/shop/start', express.json(), (req, res) => {
  try {
    const urls = ([] as unknown[]).concat(req.body?.urls ?? []).map(String).filter(Boolean).slice(0, 30)
    const a = starteShopAuftrag(path.join(ROOT, '.cache', 'shop'), urls, req.body?.neu === true)
    res.json({ id: a.id })
  } catch (e) {
    katalogFehler(res, e)
  }
})

app.get('/api/shop/status', (req, res) => {
  const a = auftrag(String(req.query.id ?? ''))
  if (!a) {
    res.status(404).json({ fehler: 'Auftrag nicht gefunden (Server neu gestartet?).' })
    return
  }
  const { abbrechen: _x, produkte, ...rest } = a
  res.json({ ...rest, produkte: req.query.mitProdukten === '1' ? produkte : undefined, gefunden: produkte.length })
})

app.post('/api/shop/abbrechen', express.json(), (req, res) => {
  const a = auftrag(String(req.body?.id ?? ''))
  if (a) a.abbrechen = true
  res.json({ ok: true })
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

// KI-Vorschlag aus Plan-Screenshot (Bild geht an die Claude API von Anthropic)
app.get('/api/ki/status', (_req, res) => {
  res.json({ aktiv: kiAktiv(), modell: KI_MODELL })
})

app.post('/api/ki/plan', express.json({ limit: '12mb' }), async (req, res) => {
  const { bild, mediaType, hinweis, standort, vorhanden } = req.body ?? {}
  if (typeof bild !== 'string' || !bild || !BILD_TYPEN.includes(mediaType)) {
    res.status(400).json({ fehler: 'Bild fehlt oder Format nicht unterstützt (PNG, JPEG, WebP, GIF).' })
    return
  }
  if (bild.length > 7_000_000) {
    res.status(413).json({ fehler: 'Bild zu gross (höchstens etwa 5 MB).' })
    return
  }
  try {
    res.json(
      await planVorschlag({
        bild,
        mediaType,
        hinweis: typeof hinweis === 'string' ? hinweis.slice(0, 4000) : undefined,
        standort: typeof standort === 'string' ? standort.slice(0, 1000) : undefined,
        vorhanden: Array.isArray(vorhanden) ? vorhanden.map(String).slice(0, 200) : undefined,
      }),
    )
  } catch (e) {
    res.status(e instanceof KiFehler ? e.status : 500).json({ fehler: (e as Error).message })
  }
})

if (process.argv.includes('--static')) {
  const dist = path.join(ROOT, 'dist')
  app.use(express.static(dist))
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.listen(PORT, () => {
  const url = process.argv.includes('--static') ? `http://localhost:${PORT}` : 'http://localhost:5173'
  console.log(`Pflanzenliste läuft: ${url}`)
})
