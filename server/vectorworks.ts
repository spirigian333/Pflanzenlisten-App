// Direkte Verbindung zu Vectorworks über die Brücke eines lokal installierten Vectorworks-MCP
// (vwx-mcp, Datei-Übergabe unter Windows). Die App verändert am MCP nichts: Sie legt nur einen
// Auftrag in den Ordner ipc/jobs der Brücke, genau so wie es der MCP-Server selbst tut, und
// wartet auf die Antwort in ipc/results. Ist die Brücke nicht da, bleibt der Weg über Claude
// oder den Script-Editor von Vectorworks.
import { existsSync } from 'node:fs'
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const LEBT_MAX_S = 8 // so alt darf das Lebenszeichen der Palette höchstens sein
const WARTEN_MS = Number(process.env.VWX_APP_TIMEOUT_MS ?? 180_000)

export interface BrueckeStatus {
  gefunden: boolean
  ordner?: string
  version?: string
  lebt: boolean
  pausiert: boolean
  alterS?: number
  meldung: string
}

/** Plug-in-Ordner der Brücke suchen: %APPDATA%\Nemetschek\Vectorworks\<Jahr>\Plug-ins\VW-MCP (oder VWX-MCP). */
export async function brueckeOrdner(): Promise<{ ordner: string; version: string } | undefined> {
  const fest = process.env.VWX_PLUGIN_DIR
  if (fest && existsSync(fest)) return { ordner: fest, version: '?' }
  const appdata = process.env.APPDATA
  if (!appdata) return undefined
  const wurzel = path.join(appdata, 'Nemetschek', 'Vectorworks')
  let versionen: string[] = []
  try {
    versionen = (await readdir(wurzel)).filter((d) => /^\d{4}$/.test(d)).sort().reverse()
  } catch {
    return undefined
  }
  if (process.env.VWX_VW_VERSION) versionen = [process.env.VWX_VW_VERSION]
  for (const v of versionen) {
    for (const name of ['VW-MCP', 'VWX-MCP']) {
      const o = path.join(wurzel, v, 'Plug-ins', name)
      if (existsSync(path.join(o, 'ipc'))) return { ordner: o, version: v }
    }
  }
  return undefined
}

export async function brueckeStatus(): Promise<BrueckeStatus> {
  const b = await brueckeOrdner()
  if (!b) return { gefunden: false, lebt: false, pausiert: false, meldung: 'Keine Vectorworks-MCP-Brücke auf diesem Rechner gefunden.' }
  try {
    const teile = (await readFile(path.join(b.ordner, 'ipc', 'native.alive'), 'utf8')).trim().split(/\s+/)
    const alterS = Math.max(0, Date.now() / 1000 - Number(teile[0]))
    const pausiert = teile[1] === '1'
    const lebt = alterS <= LEBT_MAX_S
    return {
      gefunden: true,
      ordner: b.ordner,
      version: b.version,
      lebt,
      pausiert,
      alterS: Math.round(alterS),
      meldung: !lebt ? 'Vectorworks ist nicht offen oder die Palette «VWX Bridge» ist geschlossen.' : pausiert ? 'Die Palette «VWX Bridge» ist pausiert.' : `Verbunden mit Vectorworks ${b.version}.`,
    }
  } catch {
    return { gefunden: true, ordner: b.ordner, version: b.version, lebt: false, pausiert: false, meldung: 'Vectorworks ist nicht offen oder die Palette «VWX Bridge» ist geschlossen.' }
  }
}

export class BrueckenFehler extends Error {
  constructor(
    message: string,
    public status = 503,
  ) {
    super(message)
  }
}

/** Führt Python-Code im aktiven Vectorworks-Dokument aus (wie das MCP-Werkzeug execute_script). */
export async function fuehreAus(code: string): Promise<unknown> {
  const st = await brueckeStatus()
  if (!st.gefunden || !st.ordner) throw new BrueckenFehler(st.meldung)
  if (!st.lebt || st.pausiert) throw new BrueckenFehler(st.meldung)
  const cid = randomUUID().replace(/-/g, '').slice(0, 12)
  const jobs = path.join(st.ordner, 'ipc', 'jobs')
  const ergebnisse = path.join(st.ordner, 'ipc', 'results')
  const job = path.join(jobs, `${String(Date.now()).padStart(13, '0')}-${cid}.json`)
  const auftrag = { type: 'execute_script', params: { code, allow_handle_walk: false }, _cid: cid, ts: Date.now() / 1000, _prio: 5, _agent: 'Pflanzenlisten-App' }
  await writeFile(job + '.tmp', JSON.stringify(auftrag), 'utf8')
  await rename(job + '.tmp', job)
  const ende = Date.now() + WARTEN_MS
  const antwort = path.join(ergebnisse, cid + '.json')
  while (Date.now() < ende) {
    if (existsSync(antwort)) {
      try {
        const r = JSON.parse(await readFile(antwort, 'utf8'))
        await rm(antwort, { force: true })
        return r
      } catch {
        // wird evtl. gerade geschrieben
      }
    }
    // Auftrag noch nicht abgeholt und Palette weg: abbrechen statt lange warten
    if (existsSync(job)) {
      const s = await brueckeStatus()
      if (!s.lebt) {
        await rm(job, { force: true })
        throw new BrueckenFehler(s.meldung)
      }
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  if (existsSync(job)) {
    await rm(job, { force: true })
    throw new BrueckenFehler('Vectorworks hat den Auftrag nicht abgeholt. Ist die Palette «VWX Bridge» offen?', 504)
  }
  throw new BrueckenFehler('Vectorworks arbeitet noch (oder zeigt einen Dialog). Schau in Vectorworks nach und versuch es danach nochmals.', 504)
}

/** Liest einen JSON-Bericht (__result__) aus der Antwort der Brücke, falls vorhanden. */
export function bericht(antwort: unknown): unknown {
  const suche = (x: unknown): unknown => {
    if (typeof x === 'string') {
      try {
        const j = JSON.parse(x)
        if (j && typeof j === 'object') return j
      } catch {}
      return undefined
    }
    if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>
      for (const k of ['result', '__result__', 'output']) {
        const r = suche(o[k])
        if (r !== undefined) return r
      }
    }
    return undefined
  }
  return suche(antwort)
}

export function fehlerAus(antwort: unknown): string | undefined {
  if (antwort && typeof antwort === 'object') {
    const o = antwort as Record<string, unknown>
    if (typeof o.error === 'string') return o.error
    if (typeof o.fehler === 'string') return o.fehler
    if (o.result && typeof o.result === 'object' && typeof (o.result as Record<string, unknown>).error === 'string') return (o.result as Record<string, string>).error
  }
  return undefined
}

