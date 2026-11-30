// KI-Vorschlag aus Plan-Screenshot: Typen, Zuordnung zu iGarten-Pflanzen und Bildaufbereitung.
import type MiniSearch from 'minisearch'
import { FEUCHTE, LICHT, type Pflanze } from './igarten'
import type { Gruppe, Standort } from './model'

export interface KiPflanze {
  botanisch: string
  deutsch: string
  gruppe: Gruppe
  quelle: 'im Plan' | 'Vorschlag'
  kuerzel: string | null
  bereich: string | null
  stueck: number | null
  stkProM2: number | null
  flaecheM2: number | null
  begruendung: string
}

export interface KiAntwort {
  planBeschreibung: string
  massstab: string | null
  pflanzen: KiPflanze[]
  hinweise: string[]
  modell: string
  kostenUSD?: number
  token: { eingabe: number; ausgabe: number }
}

/** Wie sicher die Zuordnung zu iGarten ist. */
export type Treffer = 'genau' | 'synonym' | 'art' | 'deutsch' | 'unsicher' | 'keiner'

export const TREFFER_TEXT: Record<Treffer, string> = {
  genau: 'gefunden',
  synonym: 'über Synonym gefunden',
  art: 'Sorte fehlt in iGarten: Daten der Art, Name aus dem Plan',
  deutsch: 'über deutschen Namen gefunden',
  unsicher: 'unsicher, bitte prüfen',
  keiner: 'nicht in iGarten',
}

export interface Zuordnung {
  pflanze?: Pflanze
  treffer: Treffer
  alternativen: Pflanze[]
}

/** Name vereinheitlichen: Kleinschreibung, ohne Anführungszeichen, × als x, Leerzeichen. */
export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[®™]/g, '')
    .replace(/[‘’'"«»„“”`´]/g, '')
    .replace(/×/g, ' x ')
    .replace(/\b(cv|subsp|ssp|var|agg|s\.\s*l)\.?(?=\s|$)/g, (m) => (m.startsWith('cv') ? '' : m.replace(/\.$/, '')))
    .replace(/\s+/g, ' ')
    .trim()
}

export interface NamenIndex {
  voll: Map<string, Pflanze[]>
  art: Map<string, Pflanze[]>
  synonym: Map<string, Pflanze[]>
  deutsch: Map<string, Pflanze[]>
}

function rein<K>(m: Map<K, Pflanze[]>, k: K, p: Pflanze) {
  const l = m.get(k)
  if (l) l.push(p)
  else m.set(k, [p])
}

export function baueNamenIndex(liste: Pflanze[]): NamenIndex {
  const ix: NamenIndex = { voll: new Map(), art: new Map(), synonym: new Map(), deutsch: new Map() }
  for (const p of liste) {
    rein(ix.voll, normName(p.vollname), p)
    rein(ix.art, normName(p.botanisch), p)
    for (const s of p.synonyme) rein(ix.synonym, normName(s), p)
    for (const d of [p.deutsch, ...p.deutschWeitere]) if (d) rein(ix.deutsch, normName(d), p)
  }
  return ix
}

/** Bei mehreren Treffern: Wildform (ohne Sorte) vor Sorten. */
const beste = (l: Pflanze[]) => l.find((p) => !p.sorte) ?? l[0]

export function zuordnen(v: Pick<KiPflanze, 'botanisch' | 'deutsch'>, ix: NamenIndex, suche?: MiniSearch<Pflanze>, alle?: Map<number, Pflanze>): Zuordnung {
  const n = normName(v.botanisch)
  const alternativen = (l: Pflanze[] | undefined, ohne?: Pflanze) => (l ?? []).filter((p) => p !== ohne).slice(0, 6)

  const voll = ix.voll.get(n)
  if (voll?.length) return { pflanze: beste(voll), treffer: 'genau', alternativen: alternativen(voll, beste(voll)) }
  const syn = ix.synonym.get(n)
  if (syn?.length) return { pflanze: beste(syn), treffer: 'synonym', alternativen: alternativen(syn, beste(syn)) }

  // Art ohne Sorte (Gattung Art, ev. mit «x» bei Hybriden)
  const woerter = n.split(' ')
  for (const k of [3, 2]) {
    const art = woerter.slice(0, k).join(' ')
    if (woerter.length <= k) continue
    const l = ix.art.get(art) ?? ix.synonym.get(art)
    if (l?.length) {
      const p = beste(l)
      return { pflanze: p, treffer: 'art', alternativen: alternativen(l, p) }
    }
  }
  const art = ix.art.get(n)
  if (art?.length) return { pflanze: beste(art), treffer: beste(art).sorte ? 'unsicher' : 'genau', alternativen: alternativen(art, beste(art)) }

  const de = v.deutsch ? ix.deutsch.get(normName(v.deutsch)) : undefined
  if (de?.length) return { pflanze: beste(de), treffer: 'deutsch', alternativen: alternativen(de, beste(de)) }

  // Volltextsuche (unscharf) als letzte Möglichkeit
  if (suche && alle) {
    const ids = [
      ...suche.search(v.botanisch.replace(/[‘’'"«»]/g, ''), { combineWith: 'AND' }),
      ...suche.search(woerter.slice(0, 2).join(' '), { combineWith: 'AND' }),
      ...(v.deutsch ? suche.search(v.deutsch, { combineWith: 'AND' }) : []),
    ].map((r) => r.id as number)
    const l = [...new Set(ids)].map((id) => alle.get(id)).filter((p): p is Pflanze => !!p)
    if (l.length) return { pflanze: l[0], treffer: 'unsicher', alternativen: l.slice(1, 7) }
  }
  return { treffer: 'keiner', alternativen: [] }
}

/** Standort aus dem Projekt als kurzer Text für die KI. */
export function standortText(s?: Standort): string | undefined {
  if (!s) return undefined
  const teile: string[] = []
  const bits = (wert: number, namen: Record<string, number>) => Object.entries(namen).filter(([, b]) => wert & b).map(([n]) => n)
  if (s.licht) teile.push(`Licht: ${bits(s.licht, LICHT).join('/')}`)
  if (s.feuchte) teile.push(`Boden: ${bits(s.feuchte, FEUCHTE).join('/')}`)
  if (s.maxHoehe) teile.push(`Stauden höchstens ${s.maxHoehe} m`)
  if (s.zone) teile.push(`Winterhärtezone ${s.zone}`)
  if (s.salz) teile.push('Streusalz')
  if (s.oeffentlich) teile.push('öffentlich, keine giftigen Pflanzen')
  if (s.nurHeimisch) teile.push('nur einheimische Pflanzen')
  if (s.immergruen) teile.push('immergrün bevorzugt')
  return teile.length ? teile.join(', ') : undefined
}

export const MAX_SEITE = 2400

/** Bild für den Versand vorbereiten: längste Seite höchstens MAX_SEITE px, unter 4.5 MB. */
export async function bildVorbereiten(datei: Blob): Promise<{ bild: string; mediaType: 'image/png' | 'image/jpeg'; vorschau: string; breite: number; hoehe: number }> {
  const bmp = await createImageBitmap(datei)
  const f = Math.min(1, MAX_SEITE / Math.max(bmp.width, bmp.height))
  const breite = Math.round(bmp.width * f)
  const hoehe = Math.round(bmp.height * f)
  const canvas = document.createElement('canvas')
  canvas.width = breite
  canvas.height = hoehe
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // transparente Flächen weiss (Pläne)
  ctx.fillRect(0, 0, breite, hoehe)
  ctx.drawImage(bmp, 0, 0, breite, hoehe)
  bmp.close()
  let url = canvas.toDataURL('image/png')
  let mediaType: 'image/png' | 'image/jpeg' = 'image/png'
  for (const q of [0.92, 0.85, 0.75, 0.6]) {
    if (url.length < 4_500_000) break
    url = canvas.toDataURL('image/jpeg', q)
    mediaType = 'image/jpeg'
  }
  return { bild: url.slice(url.indexOf(',') + 1), mediaType, vorschau: url, breite, hoehe }
}

export async function kiStatus(): Promise<{ aktiv: boolean; modell: string }> {
  const r = await fetch('/api/ki/status')
  if (!r.ok) throw new Error('Server nicht erreichbar')
  return r.json()
}

export async function kiPlanVorschlag(body: { bild: string; mediaType: string; hinweis?: string; standort?: string; vorhanden?: string[] }, signal?: AbortSignal): Promise<KiAntwort> {
  const r = await fetch('/api/ki/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.fehler ?? `Fehler ${r.status}`)
  return j
}
