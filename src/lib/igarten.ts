// Decodierung der iGarten-Daten (daten_de.json + codes_de.json).
// Viele Felder sind Bitmasken (mehrere Werte als Summe von Zweierpotenzen)
// oder Sequenzen (ein Wert, z. B. Monat 1–12). codes_de.json liefert die Klartexte.

export type RohPflanze = Record<string, unknown> & { id: number }

export interface CodeFeld {
  type: 'bitmap' | 'sequence' | 'number' | 'text'
  title: string
  selections: Record<string, string>
}
export type Codes = Record<string, CodeFeld>

export interface Pflanze {
  id: number
  gattung: string
  art: string
  sorte: string
  botanisch: string // Gattung + Art
  vollname: string // inkl. Sorte
  deutsch: string
  deutschWeitere: string[]
  synonyme: string[]
  hoeheVon?: number // m
  hoeheBis?: number // m
  bluete?: { von: number; bis: number }
  bluetenfarben: number[] // Bits der iGarten-Farbklassen
  laub: { von: number; bis: number }
  immergruen: boolean
  licht: number // Bitmaske 1 sonnig, 2 halbschattig, 4 schattig
  feuchte: number // Bitmaske
  lebensbereich: number // Bitmaske Stauden
  pflanzengruppe: number
  untergruppe: number
  wuchsgruppe: number
  geselligkeit: number
  heimischCH: boolean
  giftig: boolean
  invasiv: number
  winterhaerte?: { von: number; bis: number }
  pflanzabstandCm?: number
  ph: number // Bitmaske 1 sauer, 2 neutral, 4 kalkhaltig
  naehrstoffe: number // Bitmaske 1 sehr arm … 16 sehr reich
  salz: boolean
  bilder: Bild[]
  pflege: string // Pflegetext aus iGarten (mit [Glossar]-Klammern)
  frucht?: { von: number; bis: number }
  fruchtschmuck: boolean
  herbstfaerbung: boolean
  rindeZierwert: boolean
  bluetenform: number // Bitmaske 1 radförmig … 32 lippenartig
  zuechtung: boolean // Sorte oder Cultivar (keine Wildform)
  roh: RohPflanze
}

export interface Bild {
  datei: string
  typ: string
  legende: string
  prio: number // 1 = bestes Bild
}

export const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

/** Zerlegt eine Bitmaske in die gesetzten Bits (aufsteigend). */
export function bits(wert: unknown): number[] {
  const n = zahl(wert)
  if (!n || n < 0) return []
  const out: number[] = []
  for (let b = 1; b <= n; b *= 2) if (n & b) out.push(b)
  return out
}

/** Klartexte einer Bitmaske gemäss codes_de.json. */
export function decodeBits(codes: Codes, feld: string, wert: unknown): string[] {
  const sel = codes[feld]?.selections ?? {}
  return bits(wert)
    .map((b) => sel[String(b)])
    .filter((t): t is string => !!t)
}

/** Klartext eines Sequenz-Werts (z. B. Monat, Winterhärtezone). */
export function decodeSequenz(codes: Codes, feld: string, wert: unknown): string | undefined {
  const n = zahl(wert)
  if (!n) return undefined
  return codes[feld]?.selections?.[String(n)]
}

export function zahl(wert: unknown): number | undefined {
  if (typeof wert === 'number') return Number.isFinite(wert) ? wert : undefined
  if (typeof wert === 'string' && wert.trim() !== '') {
    const n = Number(wert.replace(',', '.'))
    return Number.isFinite(n) ? n : undefined
  }
  return undefined
}

function text(wert: unknown): string {
  return typeof wert === 'string' ? wert.replace(/\s+/g, ' ').trim() : ''
}

function monat(wert: unknown): number | undefined {
  const n = zahl(wert)
  return n && n >= 1 && n <= 12 ? n : undefined
}

function name(...teile: string[]): string {
  return teile.filter(Boolean).join(' ')
}

/** Wandelt einen Rohdatensatz aus daten_de.json in eine Pflanze um. */
export function decodePflanze(r: RohPflanze): Pflanze {
  const gattung = text(r.gattung)
  const art = text(r.art)
  const sorte = text(r.sorte)
  const botanisch = name(gattung, art)

  const synonyme: string[] = []
  const syn = (g: unknown, a: unknown, s?: unknown) => {
    const n = name(text(g), text(a), text(s))
    if (n && n !== botanisch && !synonyme.includes(n)) synonyme.push(n)
  }
  syn(r.gattungsynonym, r.artsynonym)
  syn(r.synonym2gattung, r.synonym2art, r.synonym2sorte)
  syn(r.synonym3gattung, r.synonym3art, r.synonym3sorte)
  if (text(r.sortesynonym)) synonyme.push(name(botanisch, text(r.sortesynonym)))
  // Internationaler Name (z. B. Persicaria amplexicaulis statt Bistorta amplexicaulis), zuletzt,
  // damit die Anzeige weiter das erste deutsche Synonym zeigt.
  syn(r.gattungint, r.artint)

  const bVon = monat(r.bluetebeginn)
  const bBis = monat(r.blueteende) ?? bVon
  const immergruen = zahl(r.belaubung) === 2
  const lVon = monat(r.blattfarbebeginn)
  const lBis = monat(r.blattfarbeende)
  const laub = immergruen ? { von: 1, bis: 12 } : lVon && lBis ? { von: lVon, bis: lBis } : { von: 4, bis: 10 }

  // Für Sorten gilt die Farbe der Sorte, sonst die der Wildform.
  const farbSorte = sorte ? zahl(r.bluetenfarbesorten) : undefined
  const farben = bits(farbSorte || r.bluetenfarbe)

  const whzVon = zahl(r.winterhaertezone)
  const whzBis = zahl(r.winterhaertezonebis)
  const giftBits = bits(r.giftigkeit).filter((b) => b !== 1) // 1 = keine Angabe

  return {
    id: r.id,
    gattung,
    art,
    sorte,
    botanisch,
    vollname: name(botanisch, sorte),
    deutsch: text(r.trivial1) || text(r.trivial2),
    deutschWeitere: [text(r.trivial2), text(r.trivial3)].filter(Boolean),
    synonyme,
    hoeheVon: zahl(r.hoeheminimal),
    hoeheBis: zahl(r.hoehemaximal),
    bluete: bVon && bBis ? { von: bVon, bis: bBis } : undefined,
    bluetenfarben: farben,
    laub,
    immergruen,
    licht: zahl(r.lichtbedarf) ?? 0,
    feuchte: zahl(r.feuchtigkeit1) ?? 0,
    lebensbereich: zahl(r.lebensbereich1) ?? 0,
    pflanzengruppe: zahl(r.pflanzengruppe) ?? 0,
    untergruppe: zahl(r.untergruppe) ?? 0,
    wuchsgruppe: zahl(r.wuchsgruppe) ?? 0,
    geselligkeit: zahl(r.geselligkeit) ?? 0,
    heimischCH: ((zahl(r.heimisch) ?? 0) & 3) !== 0, // 1 = CH, 2 = CH (Archäophyt)
    giftig: giftBits.length > 0,
    invasiv: zahl(r.invasiv) ?? 0,
    winterhaerte: whzVon ? { von: whzVon, bis: whzBis ?? whzVon } : undefined,
    pflanzabstandCm: zahl(r.pflanzabstand) || undefined,
    ph: zahl(r.saeuregehalt) ?? 0,
    naehrstoffe: zahl(r.naehrstoffe) ?? 0,
    salz: zahl(r.salzvertraeglichkeit) === 1,
    bilder: decodeBilder(r.images),
    pflege: typeof r.pflege === 'string' ? r.pflege : '',
    frucht: monat(r.fruchtbeginn) ? { von: monat(r.fruchtbeginn)!, bis: monat(r.fruchtende) ?? monat(r.fruchtbeginn)! } : undefined,
    fruchtschmuck: ((zahl(r.fruchtschmuck) ?? 0) & 1) === 1,
    herbstfaerbung: (zahl(r.herbstfaerbung) ?? 0) > 0,
    rindeZierwert: (zahl(r.zierwertrinde) ?? 0) > 0,
    bluetenform: zahl(r.bluetenform) ?? 0,
    zuechtung: !!sorte || ((zahl(r.heimat) ?? 0) & 1) === 1,
    roh: r,
  }
}

function decodeBilder(roh: unknown): Bild[] {
  if (!Array.isArray(roh)) return []
  return roh
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object' && typeof (b as Record<string, unknown>).file === 'string')
    .map((b) => ({ datei: String(b.file), typ: text(b.type) || 'andere', legende: text(b.legend), prio: zahl(b.prio) || 9 }))
    .filter((b) => /^[^/\\]+\.(jpe?g|png)$/i.test(b.datei))
}

/** Bildtypen in iGarten (Feld images[].type) mit deutscher Bezeichnung. */
export const BILDTYPEN: Record<string, string> = {
  habitus: 'Habitus (ganze Pflanze)',
  bluete: 'Blüte',
  blatt: 'Blatt',
  frucht: 'Frucht',
  pflanzung: 'Pflanzung',
  herbstfaerbung: 'Herbstfärbung',
  winterhabitus: 'Winterhabitus',
  herbsthabitus: 'Herbsthabitus',
  knospe: 'Knospe',
  austrieb: 'Austrieb',
  spross: 'Spross',
  rinde: 'Rinde',
  borke: 'Borke',
  naturstandort: 'Naturstandort',
  samen: 'Samen',
  halm: 'Halm',
}

export function bildTypName(t: string): string {
  return BILDTYPEN[t] ?? t.replace(/_/g, ' ')
}

/** Bild einer Pflanze: eigene Wahl, sonst das beste Bild des gewünschten Typs, sonst das beste überhaupt. */
export function waehleBild(p: Pflanze | undefined, typ: string, eigene?: string): Bild | undefined {
  if (!p?.bilder.length) return undefined
  if (eigene) {
    const e = p.bilder.find((b) => b.datei === eigene)
    if (e) return e
  }
  const sortiert = [...p.bilder].sort((a, b) => a.prio - b.prio)
  return sortiert.find((b) => b.typ === typ) ?? sortiert.find((b) => b.typ === 'habitus') ?? sortiert[0]
}

/** URL des Vorschaubilds über den lokalen Server (der es zwischenspeichert). */
export function bildUrl(b: Bild): string {
  return `/api/igarten/bild/${encodeURIComponent(b.datei)}`
}

/** Monate, in denen eine Spanne aktiv ist (auch über den Jahreswechsel, z. B. Nov–Feb). */
export function monateIn(spanne: { von: number; bis: number } | undefined): Set<number> {
  const s = new Set<number>()
  if (!spanne) return s
  let m = spanne.von
  for (let i = 0; i < 12; i++) {
    s.add(m)
    if (m === spanne.bis) break
    m = (m % 12) + 1
  }
  return s
}

/** «Mai–Jul» bzw. «Jun». */
export function formatBluetezeit(b: Pflanze['bluete']): string {
  if (!b) return ''
  return b.von === b.bis ? MONATE[b.von - 1] : `${MONATE[b.von - 1]}–${MONATE[b.bis - 1]}`
}

function fmtZahl(n: number): string {
  return String(Math.round(n * 100) / 100)
}

/** «20–30 cm» für niedrige Pflanzen, «10–15 m» ab 2 m. */
export function formatHoehe(von?: number, bis?: number): string {
  const max = bis ?? von
  if (!max) return ''
  const inM = max >= 2
  const f = (x: number) => (inM ? fmtZahl(x) : fmtZahl(x * 100))
  const einheit = inM ? 'm' : 'cm'
  if (von && bis && von !== bis) return `${f(von)}–${f(bis)} ${einheit}`
  return `${f(max)} ${einheit}`
}

// Bits der iGarten-Felder, die die App direkt auswertet.
export const LICHT = { sonnig: 1, halbschattig: 2, schattig: 4 } as const
export const FEUCHTE = { trocken: 1, frisch: 2, feucht: 4, nass: 8, flachwasser: 16, schwimmblatt: 32 } as const
export const PFLANZENGRUPPE = { staude: 1, gehoelz: 4 } as const
export const UNTERGRUPPE = {
  ziergras: 2,
  farn: 4,
  zwiebel: 8,
  wasser: 32,
  laubgehoelz: 512,
  nadelgehoelz: 2048,
  kletter: 4096,
  knolle: 8192,
  suessgras: 32768,
  sauergras: 65536,
  gras: 131072,
} as const
export const GRAS_BITS = UNTERGRUPPE.ziergras | UNTERGRUPPE.suessgras | UNTERGRUPPE.sauergras | UNTERGRUPPE.gras
export const ZWIEBEL_BITS = UNTERGRUPPE.zwiebel | UNTERGRUPPE.knolle

export type Kategorie = 'stauden' | 'gehoelze' | 'graeser' | 'zwiebeln' | 'wasser'

export function kategorien(p: Pflanze): Set<Kategorie> {
  const k = new Set<Kategorie>()
  if (p.pflanzengruppe & PFLANZENGRUPPE.staude) k.add('stauden')
  if (p.pflanzengruppe & PFLANZENGRUPPE.gehoelz) k.add('gehoelze')
  if (p.untergruppe & GRAS_BITS) k.add('graeser')
  if (p.untergruppe & ZWIEBEL_BITS) k.add('zwiebeln')
  if (p.untergruppe & UNTERGRUPPE.wasser || p.feuchte & (FEUCHTE.flachwasser | FEUCHTE.schwimmblatt)) k.add('wasser')
  return k
}

/** Abkürzung eines Lebensbereichs, z. B. «Gehölzrand (GR)» → «GR». */
export function lebensbereichKurz(label: string): string {
  return label.match(/\(([^)]+)\)\s*$/)?.[1] ?? label
}
