// KI-Vorschlag aus Plan-Screenshot: Typen, Zuordnung zu iGarten-Pflanzen und Bildaufbereitung.
import type MiniSearch from 'minisearch'
import { FEUCHTE, LICHT, type Pflanze } from './igarten.js'
import { GRUPPEN, type Gruppe, type Standort } from './model.js'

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
  modell?: string // nur bei der API
  kostenUSD?: number
  token?: { eingabe: number; ausgabe: number }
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

export async function kiPlanVorschlag(body: ({ bild: string; mediaType: string } | { liste: string }) & Omit<AnfrageInfos, 'liste'>, signal?: AbortSignal): Promise<KiAntwort> {
  const r = await fetch('/api/ki/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.fehler ?? `Fehler ${r.status}`)
  return j
}

// ---------- Anleitung und Prompt (für die API und für «beliebige KI» per Copy & Paste) ----------

export const ANLEITUNG = `Du hilfst einer Lernenden Zeichnerin/einem Lernenden Zeichner EFZ Landschaftsarchitektur in der Schweiz, aus einem Plan eine Pflanzenliste zu erstellen.
Schreibe auf Deutsch (Schweiz) und verwende «ss» statt «ß».

Vorgehen:
1. Lies den Plan genau: Legende, Pflanzenliste, Kürzel, Beschriftungen, Massstab, Masse, Beetformen.
2. Stehen Pflanzen im Plan (Legende, Kürzel, Beschriftung), übernimm sie mit quelle «im Plan». Löse Kürzel über die Legende auf. Erfinde keine Pflanzen, die nicht dastehen. Übernimm Stückzahlen und Stk/m², wenn sie angegeben sind.
3. Sind keine oder nur unvollständige Pflanzen angegeben (z. B. Situationsplan, Skizze, leere Beete), schlage eine passende Bepflanzung vor (quelle «Vorschlag»): für das Schweizer Mittelland, im Schweizer Baumschul- und Staudenhandel erhältlich, keine invasiven Neophyten. Für eine Staudenpflanzung typischerweise 2–4 Leitstauden, 4–8 Begleitstauden, 1–3 Bodendecker, 1–3 Gräser und bei Bedarf Zwiebelpflanzen.
4. Schätze Flächen in m² aus Massstab oder Massen, wenn möglich, und sag in den Hinweisen, wie du gerechnet hast.
5. Verwende gültige botanische Namen (Gattung Art 'Sorte'). Keine Handelsnamen mit ® oder ™.
6. Schreibe in die Hinweise, was unleserlich oder unsicher war.`

/** Liste (Text oder PDF) für den Prompt: höchstens so viele Zeichen. */
export const MAX_LISTE = 30000

export const ANLEITUNG_LISTE = `Du hilfst einer Lernenden Zeichnerin/einem Lernenden Zeichner EFZ Landschaftsarchitektur in der Schweiz, aus einer Liste mit Pflanzennamen und Mengen eine Pflanzenliste zu erstellen.
Schreibe auf Deutsch (Schweiz) und verwende «ss» statt «ß».

Die Liste kommt aus einem Text oder einer PDF-Datei. Spalten sind mit «|» getrennt, Leerzeilen trennen oft Gruppen (z. B. Stauden, Gehölze, Zwiebeln, Hecke).

Vorgehen:
1. Übernimm jede Pflanze der Liste genau einmal, mit quelle «im Plan» (heisst hier: steht in der Liste). Lass keine weg und erfinde keine dazu.
2. Übernimm die Mengen genau: «22 stk.», «22 Stk», «22x» → stueck 22. Steht eine Fläche (m²) oder eine Dichte (Stk/m²) da, gehört sie in flaecheM2 bzw. stkProM2.
3. Korrigiere die Schreibweise zum gültigen botanischen Namen: Gattung gross, Art klein, Sorte in einfachen Anführungszeichen mit grossen Anfangsbuchstaben (z. B. Hemerocallis 'Chicago Apache'), Hybriden mit «x», Tippfehler verbessern. Keine Handelsnamen mit ® oder ™. Schreib in die Begründung, was du korrigiert hast.
4. Ordne jede Pflanze einer Gruppe zu. Bei Stauden: die hohen, auffälligen Strukturbildner als Leitstauden, die übrigen als Begleitstauden, flächige als Bodendecker. Die Blöcke der Liste helfen dabei. Eine Pflanze mit sehr grosser Stückzahl, die als Hecke gepflanzt wird (z. B. Carpinus betulus, Ligustrum, Taxus), kommt zu «Sträucher/Hecke».
5. Steht eine Überschrift oder ein Bereich (z. B. «Beet Nord», «Vorgarten»), trag ihn als bereich ein.
6. Ergänze den deutschen Namen.
7. Schreibe in die Hinweise, was unklar war (unleserliche Namen, fehlende Mengen, unsichere Gruppen).`

export interface AnfrageInfos {
  hinweis?: string
  standort?: string
  vorhanden?: string[]
  /** Text der Liste (aus einem Text oder einer PDF-Datei); ohne Liste geht es um einen Plan (Bild). */
  liste?: string
}

export function anfrageText(a: AnfrageInfos): string {
  const liste = a.liste?.trim()
  return [
    liste ? 'Erstelle aus dieser Liste die Pflanzenliste.' : 'Erstelle aus diesem Plan einen Vorschlag für die Pflanzenliste.',
    a.hinweis?.trim() ? `Zusatzinfos der Benutzerin/des Benutzers:\n${a.hinweis.trim()}` : '',
    a.standort ? `Standort laut Projekt: ${a.standort}` : '',
    a.vorhanden?.length
      ? liste
        ? `Bereits in der Pflanzenliste des Projekts: ${a.vorhanden.join(', ')}`
        : `Bereits in der Pflanzenliste (nicht nochmals vorschlagen, ausser sie stehen im Plan): ${a.vorhanden.join(', ')}`
      : '',
    liste ? `LISTE (Anfang)\n${liste.slice(0, MAX_LISTE)}\nLISTE (Ende)` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

const BEISPIEL = {
  planBeschreibung: 'Pflanzplan eines Staudenbeets, Massstab 1:100',
  massstab: '1:100',
  pflanzen: [
    { botanisch: "Salvia nemorosa 'Caradonna'", deutsch: 'Steppen-Salbei', gruppe: 'Begleitstauden', quelle: 'im Plan', kuerzel: 'Sn', bereich: 'Beet 1', stueck: null, stkProM2: 7, flaecheM2: 6.5, begruendung: 'Legende Nr. 3' },
    { botanisch: 'Acer campestre', deutsch: 'Feld-Ahorn', gruppe: 'Bäume', quelle: 'Vorschlag', kuerzel: null, bereich: null, stueck: 1, stkProM2: null, flaecheM2: null, begruendung: 'Einheimischer Kleinbaum für Schatten' },
  ],
  hinweise: ['Kürzel unten links schlecht lesbar'],
}

/** Prompt für eine beliebige KI (Claude, ChatGPT, Gemini …): mit Plan als Bild im Anhang oder mit der Liste im Text. */
export function universalPrompt(a: AnfrageInfos): string {
  const liste = !!a.liste?.trim()
  return `${liste ? ANLEITUNG_LISTE : ANLEITUNG}

${liste ? '' : 'Im Anhang ist ein Plan als Bild. '}${anfrageText(a)}

ANTWORTFORMAT (wichtig, wird von einer App eingelesen):
Antworte mit genau einem JSON-Codeblock (\`\`\`json … \`\`\`) nach diesem Muster:
${JSON.stringify(BEISPIEL, null, 2)}

Regeln für das JSON:
- "gruppe" ist genau einer dieser Werte: ${GRUPPEN.map((g) => `"${g}"`).join(', ')}
- "quelle" ist "im Plan" oder "Vorschlag"${liste ? ' (alles aus der Liste ist "im Plan")' : ''}
- Zahlen ohne Einheit und mit Punkt (6.5, nicht "6,5 m²"); unbekannt = null
- "kuerzel", "bereich", "stueck", "stkProM2", "flaecheM2" dürfen null sein
- eine Zeile pro Pflanze, keine Kommentare im JSON`
}

// ---------- Antwort einer beliebigen KI einlesen ----------

function zahl(x: unknown): number | null {
  if (typeof x === 'number') return Number.isFinite(x) ? x : null
  if (typeof x !== 'string') return null
  const m = x.replace(/\u2019/g, '').replace(/(\d)'(\d)/g, '$1$2').match(/-?\d+(?:[.,]\d+)?/)
  return m ? Number(m[0].replace(',', '.')) : null
}
const text = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x))
const textOderNull = (x: unknown) => text(x) || null

/** Gruppe aus freiem Text bestimmen (die KI hält sich nicht immer an die Werte). */
export function gruppeAusText(x: unknown): Gruppe {
  const t = text(x).toLowerCase()
  const genau = GRUPPEN.find((g) => g.toLowerCase() === t)
  if (genau) return genau
  if (/baum|bäume/.test(t)) return 'Bäume'
  if (/strauch|sträucher|hecke|gehölz/.test(t)) return 'Sträucher/Hecke'
  if (/begleit/.test(t)) return 'Begleitstauden'
  if (/leit/.test(t)) return 'Leitstauden'
  if (/boden/.test(t)) return 'Bodendecker'
  if (/gras|gräser/.test(t)) return 'Gräser'
  if (/zwiebel|knolle|geophyt/.test(t)) return 'Zwiebelpflanzen'
  if (/wasser|ufer|sumpf/.test(t)) return 'Wasser-/Uferpflanzen'
  if (/wiese|saat|ansaat/.test(t)) return 'Wiese (Initialpflanzung)'
  return 'Begleitstauden'
}

/** JSON-Text aus einer KI-Antwort herauslösen (Codeblock, Text drumherum, typografische Anführungszeichen, Kommas am Ende). */
function jsonAusText(roh: string): unknown {
  const kandidaten: string[] = []
  for (const m of roh.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) kandidaten.push(m[1])
  const a = roh.indexOf('{')
  const b = roh.lastIndexOf('}')
  if (a >= 0 && b > a) kandidaten.push(roh.slice(a, b + 1))
  const a2 = roh.indexOf('[')
  const b2 = roh.lastIndexOf(']')
  if (a2 >= 0 && b2 > a2) kandidaten.push(roh.slice(a2, b2 + 1))
  for (const k of kandidaten) {
    for (const v of [k, k.replace(/[“”„]/g, '"').replace(/,\s*([}\]])/g, '$1')]) {
      try {
        return JSON.parse(v)
      } catch {
        // nächster Versuch
      }
    }
  }
  throw new Error('In der Antwort wurde kein gültiges JSON gefunden. Bitte die ganze Antwort der KI kopieren (mit dem Codeblock).')
}

/** Antwort einer beliebigen KI in das Format der App bringen. */
export function antwortLesen(roh: string): KiAntwort {
  const j = jsonAusText(roh) as any
  const liste: any[] = Array.isArray(j) ? j : Array.isArray(j?.pflanzen) ? j.pflanzen : Array.isArray(j?.plants) ? j.plants : []
  const pflanzen: KiPflanze[] = liste
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      botanisch: text(p.botanisch ?? p.botanischerName ?? p.name ?? p.botanical),
      deutsch: text(p.deutsch ?? p.deutscherName ?? p.german),
      gruppe: gruppeAusText(p.gruppe ?? p.group),
      quelle: (/vorschlag|suggest/i.test(text(p.quelle)) || !text(p.quelle) ? 'Vorschlag' : 'im Plan') as KiPflanze['quelle'],
      kuerzel: textOderNull(p.kuerzel ?? p.kürzel),
      bereich: textOderNull(p.bereich ?? p.beet),
      stueck: zahl(p.stueck ?? p.stück ?? p.anzahl),
      stkProM2: zahl(p.stkProM2 ?? p.stk_m2 ?? p['stk/m2']),
      flaecheM2: zahl(p.flaecheM2 ?? p.flächeM2 ?? p.flaeche ?? p.fläche),
      begruendung: text(p.begruendung ?? p.begründung ?? p.grund),
    }))
    .filter((p) => p.botanisch || p.deutsch)
  if (!pflanzen.length) throw new Error('Die Antwort enthält keine Pflanzen. Ist es die Antwort auf den Prompt aus der App?')
  return {
    planBeschreibung: text(j?.planBeschreibung),
    massstab: textOderNull(j?.massstab),
    pflanzen,
    hinweise: Array.isArray(j?.hinweise) ? j.hinweise.map(text).filter(Boolean) : [],
  }
}
