// Preislisten-Kataloge: aus einer eingelesenen Tabelle (PDF, Excel, CSV) oder einer KI-Antwort
// eine Liste «Name – Qualität – Preis» machen, lokal speichern und Pflanzen darin finden.
import type { Pflanze } from './igarten'
import { normName } from './ki'
import type { LieferantAngebot, PreisErgebnis } from './preise'

export interface KatalogEintrag {
  name: string
  qualitaet: string
  preisCHF: number
}

/** Welche Spalte was enthält. «auto»: in jeder Zeile neu erkennen (gut für PDF-Listen). */
export interface SpaltenZuordnung {
  name: number | 'auto'
  qualitaet: number | 'auto' | 'keine'
  preis: number | 'auto'
  /** Zeilen ohne Namen gehören zur Pflanze darüber (weitere Qualitäten) */
  nameVonOben: boolean
}

export interface Katalog {
  lieferant: string
  webseite?: string
  datei?: string // Adresse oder Name der Preisliste
  stand: string // ISO-Datum des Einlesens
  zuordnung?: SpaltenZuordnung
  quelle: 'tabelle' | 'ki' | 'shop'
  /** Shop-Leser: eingelesene Kategorien (für «Aktualisieren») */
  shopKategorien?: string[]
  /** Shop-Preise waren inkl. MwSt. und wurden mit diesem Satz auf exkl. umgerechnet */
  mwstAbgezogen?: number
  eintraege: KatalogEintrag[]
}

export interface ShopProdukt {
  url: string
  name: string
  nameRoh: string
  angebote: { qualitaet: string; preis: number; waehrung: string }[]
  inklMwst: boolean
}

/** Produkte aus dem Shop-Leser in Katalog-Einträge (Preise exkl. MwSt., nur CHF). */
export function shopZuEintraegen(produkte: ShopProdukt[], mwstProzent: number): { eintraege: KatalogEintrag[]; inklMwst: boolean; andereWaehrung: number } {
  const eintraege: KatalogEintrag[] = []
  let inklMwst = false
  let andereWaehrung = 0
  for (const p of produkte) {
    for (const a of p.angebote) {
      if (a.waehrung && a.waehrung.toUpperCase() !== 'CHF') {
        andereWaehrung++
        continue
      }
      if (p.inklMwst) inklMwst = true
      const preis = p.inklMwst ? Math.round((a.preis / (1 + mwstProzent / 100)) * 100) / 100 : a.preis
      eintraege.push({ name: p.name, qualitaet: a.qualitaet, preisCHF: preis })
    }
  }
  return { eintraege, inklMwst, andereWaehrung }
}

/** Einträge zusammenführen: gleiche Pflanze und Qualität → neuer Preis gilt. */
export function eintraegeZusammen(alt: KatalogEintrag[], neu: KatalogEintrag[]): KatalogEintrag[] {
  const key = (e: KatalogEintrag) => katalogName(e.name) + '|' + e.qualitaet.replace(/\s+/g, '').toUpperCase()
  const m = new Map(alt.map((e) => [key(e), e]))
  for (const e of neu) m.set(key(e), e)
  return [...m.values()]
}

export interface EingeleseneTabelle {
  typ: 'pdf' | 'xlsx' | 'csv'
  zeilen: string[][]
  text: string
  seiten?: number
}

// ---------- Erkennen ----------

const PREIS = /^(?:(?:CHF|Fr\.?|SFr\.?|€|EUR)\s*)?(\d{1,3}(?:['’ ]\d{3})*|\d+)(?:[.,](\d{1,2}|–|-))(?:\s*(?:CHF|Fr\.?|€|EUR))?$/i
/** Preis aus einer Zelle lesen, z. B. «12.50», «1'108.00», «CHF 4,80», «7.–». Ganze Zahlen ohne Rappen gelten nicht als Preis. */
export function lesePreis(s: string | undefined): number | undefined {
  if (!s) return undefined
  const m = s.trim().match(PREIS)
  if (!m) return undefined
  const franken = Number(m[1].replace(/['’ ]/g, ''))
  const rappen = /^\d+$/.test(m[2]) ? Number(m[2].padEnd(2, '0')) : 0
  const n = franken + rappen / 100
  return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n * 100) / 100 : undefined
}

/** Sieht aus wie ein botanischer Name: «Gattung art …» oder «Gattung 'Sorte'» oder «Gattung x art». */
export function istBotanisch(s: string | undefined): boolean {
  if (!s) return false
  return /^[A-Z][a-zë]+(?:\s+(?:x\s+|×\s*)?[a-z][a-zë-]+|\s+['‘’"]|\s+\(x\)|\s+[A-Z][a-z]+-Gruppe)/.test(s.trim())
}

const QUALI_WORT = /^(T|P\s?\d+|C\s?\d+|K\s?\d+|mB|oB|mTb?|Co|Sol|Hei|Str|HS|Hst|HOB|Busch|Ball|Wb|Topf|\d+\s?l|\d*\s?x\s?v|\d+\s?xv|\d+\s?-\s?\d+|\d+\/\d+|\d+-tr)\b/i
/** Kurze Angabe wie «T», «P9», «C2», «mB 60-80», «Sol 2xv 125-150», «HOB 18/20». */
export function istQualitaet(s: string | undefined): boolean {
  if (!s) return false
  const t = s.trim()
  return t.length <= 40 && QUALI_WORT.test(t) && !istBotanisch(t) && lesePreis(t) === undefined
}

/** Spalten raten: Name = meiste botanische Namen, Preis = meiste Preise, Qualität = meiste Qualitätsangaben. */
export function ratenZuordnung(t: EingeleseneTabelle): SpaltenZuordnung {
  if (t.typ === 'pdf') return { name: 'auto', qualitaet: 'auto', preis: 'auto', nameVonOben: true }
  const breite = Math.max(0, ...t.zeilen.map((z) => z.length))
  const probe = t.zeilen.slice(0, 400)
  const zaehle = (f: (s: string) => boolean) => Array.from({ length: breite }, (_, i) => probe.filter((z) => f(z[i] ?? '')).length)
  const besteSpalte = (werte: number[], ohne: number[] = []) => {
    let best = -1
    werte.forEach((w, i) => {
      if (w > 0 && !ohne.includes(i) && (best < 0 || w > werte[best])) best = i
    })
    return best
  }
  const name = besteSpalte(zaehle(istBotanisch))
  const preise = zaehle((s) => lesePreis(s) !== undefined)
  // bei mehreren Preisspalten (z. B. «ab 1 Stk», «ab 10 Stk») die erste nehmen
  const maxP = Math.max(0, ...preise)
  const preis = preise.findIndex((w) => w > 0 && w >= maxP * 0.6)
  const qualitaet = besteSpalte(zaehle(istQualitaet), [name, preis])
  return {
    name: name < 0 ? 'auto' : name,
    preis: preis < 0 ? 'auto' : preis,
    qualitaet: qualitaet < 0 ? 'keine' : qualitaet,
    nameVonOben: true,
  }
}

/** Eine Zeile nach der Zuordnung lesen. */
export function leseZeile(z: string[], zu: SpaltenZuordnung): { name?: string; qualitaet: string; preis?: number } {
  let preisIndex = -1
  if (zu.preis === 'auto') {
    for (let i = z.length - 1; i >= 0; i--)
      if (lesePreis(z[i]) !== undefined) {
        preisIndex = i
        // «ab 1» / «ab 10»-Spalten: den ersten von mehreren Preisen am Zeilenende nehmen
        while (preisIndex > 0 && lesePreis(z[preisIndex - 1]) !== undefined) preisIndex--
        break
      }
  } else preisIndex = zu.preis
  const preis = preisIndex >= 0 ? lesePreis(z[preisIndex]) : undefined

  let nameIndex = -1
  if (zu.name === 'auto') nameIndex = z.findIndex((c) => istBotanisch(c))
  else nameIndex = istLeer(z[zu.name]) ? -1 : zu.name
  let name = nameIndex >= 0 ? z[nameIndex]?.trim() : undefined

  let qualitaet = ''
  if (zu.qualitaet === 'auto') {
    // Zellen zwischen Name und Preis, die nach Qualität aussehen; sonst die Zelle direkt vor dem Preis
    const von = nameIndex + 1
    const bis = preisIndex >= 0 ? preisIndex : z.length
    const teile = z.slice(Math.max(0, von), bis).filter((c) => istQualitaet(c))
    if (teile.length) qualitaet = teile.join(' ')
    else if (preisIndex > nameIndex + 1 && (z[preisIndex - 1] ?? '').length <= 30) qualitaet = z[preisIndex - 1]
    // Qualität am Ende des Namens, z. B. «Salvia nemorosa 'Caradonna' P9»
    if (!qualitaet && name) {
      const m = name.match(/\s((?:T|P\s?\d+|C\s?\d+|K\s?\d+))$/)
      if (m) {
        qualitaet = m[1]
        name = name.slice(0, -m[0].length).trim()
      }
    }
  } else if (zu.qualitaet !== 'keine') qualitaet = z[zu.qualitaet] ?? ''
  return { name, qualitaet: qualitaet.replace(/\s+/g, ' ').trim(), preis }
}

const istLeer = (s: string | undefined) => !s || !s.trim() || /^[-–—"〃]$/.test(s.trim())

/** Alle Zeilen in Katalog-Einträge umwandeln. Zeilen ohne Preis (Titel, Kopfzeilen) werden übersprungen. */
export function zeilenZuEintraegen(zeilen: string[][], zu: SpaltenZuordnung): KatalogEintrag[] {
  const out: KatalogEintrag[] = []
  let letzterName: string | undefined
  for (const z of zeilen) {
    const r = leseZeile(z, zu)
    if (r.name && (zu.name !== 'auto' || istBotanisch(r.name))) letzterName = r.name
    const name = r.name ?? (zu.nameVonOben ? letzterName : undefined)
    if (!name || r.preis === undefined) continue
    out.push({ name, qualitaet: r.qualitaet, preisCHF: r.preis })
  }
  return out
}

// ---------- KI-Hilfe ----------

/** Text in Stücke teilen, die eine KI auf einmal verarbeiten kann (ganze Zeilen). */
export function textStuecke(text: string, maxZeichen = 12000): string[] {
  const stuecke: string[] = []
  let akt = ''
  for (const zeile of text.split('\n')) {
    if (akt && akt.length + zeile.length + 1 > maxZeichen) {
      stuecke.push(akt)
      akt = ''
    }
    akt += (akt ? '\n' : '') + zeile
  }
  if (akt.trim()) stuecke.push(akt)
  return stuecke
}

export function kiPrompt(lieferant: string, stueck: string, nr: number, von: number): string {
  return `Du bekommst einen Ausschnitt (Teil ${nr} von ${von}) aus der Preisliste der Baumschule «${lieferant || 'unbekannt'}» als Text. Zellen einer Tabellenzeile sind mit « | » getrennt, die Spalten können verrutscht sein.

Aufgabe: Lies jede Pflanze mit jeder angebotenen Qualität und dem Stückpreis in CHF heraus.
- name: botanischer Name mit Sorte wie in der Liste, z. B. «Salvia nemorosa 'Caradonna'» (ohne deutschen Namen).
- qualitaet: Grösse/Topf/Qualität genau wie in der Liste, z. B. «T», «P9», «C2», «2xv mB 60-80», «HOB 18/20».
- preis: Stückpreis als Zahl (bei Staffelpreisen den Preis für 1 Stück).
- Steht der Name nur in der ersten Zeile und darunter weitere Qualitäten, gilt der Name für alle.
- Erfinde nichts. Überspringe Zeilen ohne Preis.

Antworte NUR mit JSON in einem Codeblock, genau so:
\`\`\`json
[{"name": "...", "qualitaet": "...", "preis": 0.00}]
\`\`\`

Text:
${stueck}`
}

/** Antwort der KI lesen: JSON-Liste von {name, qualitaet, preis}. */
export function kiAntwortLesen(roh: string): KatalogEintrag[] {
  const kandidaten = [...roh.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1])
  const a = roh.indexOf('[')
  const b = roh.lastIndexOf(']')
  if (a >= 0 && b > a) kandidaten.push(roh.slice(a, b + 1))
  for (const k of kandidaten) {
    try {
      const j = JSON.parse(k)
      const liste: unknown[] = Array.isArray(j) ? j : Array.isArray(j?.eintraege) ? j.eintraege : []
      const out: KatalogEintrag[] = []
      for (const x of liste as Record<string, unknown>[]) {
        if (!x || typeof x !== 'object') continue
        const name = String(x.name ?? x.botanisch ?? '').trim()
        const qualitaet = String(x.qualitaet ?? x.qualität ?? x.quality ?? '').trim()
        const p = x.preis ?? x.price ?? x.preisCHF
        const preisCHF = typeof p === 'number' ? p : lesePreis(String(p ?? '').replace(/^(\d+)$/, '$1.00'))
        if (name && preisCHF !== undefined && preisCHF > 0) out.push({ name, qualitaet, preisCHF: Math.round(preisCHF * 100) / 100 })
      }
      if (out.length) return out
    } catch {
      // nächster Kandidat
    }
  }
  throw new Error('In der Antwort wurde keine gültige JSON-Liste gefunden. Bitte die ganze Antwort der KI kopieren (mit dem Codeblock).')
}

// ---------- Pflanzen im Katalog finden ----------

/** Name ohne Hybrid-x und Klammern, für den Vergleich. */
export function katalogName(s: string): string {
  return normName(s)
    .replace(/\(x\)/g, ' ')
    .replace(/(^|\s)x(?=\s)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const indexCache = new WeakMap<Katalog, Map<string, KatalogEintrag[]>>()
function index(k: Katalog): Map<string, KatalogEintrag[]> {
  let m = indexCache.get(k)
  if (!m) {
    m = new Map()
    for (const e of k.eintraege) {
      const key = katalogName(e.name)
      const l = m.get(key)
      if (l) l.push(e)
      else m.set(key, [e])
    }
    indexCache.set(k, m)
  }
  return m
}

/** Namen, unter denen eine Pflanze im Katalog stehen kann (aktueller Name, Synonyme mit Sorte). */
export function suchNamen(p: Pflanze): string[] {
  const namen = [p.vollname]
  // Kataloge nennen Sorten oft ohne Art, z. B. «Abelia Edward Goucher» für Abelia x grandiflora 'Edward Goucher'
  if (p.sorte) namen.push(`${p.gattung} ${p.sorte}`)
  for (const s of p.synonyme.slice(0, 4)) namen.push(p.sorte && !/['‘’]/.test(s) ? `${s} ${p.sorte}` : s)
  return [...new Set(namen.map(katalogName))]
}

/** Einträge zur Pflanze: genauer Name, sonst Name gefolgt von Zusatz (z. B. deutscher Name), aber nie eine andere Sorte. */
export function findeEintraege(k: Katalog, p: Pflanze): KatalogEintrag[] {
  const ix = index(k)
  const namen = suchNamen(p)
  for (const n of namen) {
    const l = ix.get(n)
    if (l?.length) return l
  }
  // Name mit Zusatz in Klammern oder Kleinbuchstaben (z. B. «agg.», «(Gräser)»); ein Zusatz mit
  // Grossbuchstaben kann eine Sorte sein (oft ohne Anführungszeichen) und gilt nicht als dieselbe Pflanze.
  const out: KatalogEintrag[] = []
  for (const [key, l] of ix) {
    const n = namen.find((x) => key.startsWith(x + ' '))
    if (!n) continue
    const rest = l[0].name.trim().split(/\s+/).slice(n.split(' ').length).join(' ')
    if (/['‘’"]/.test(rest) || /^[A-ZÄÖÜ]/.test(rest)) continue
    out.push(...l)
  }
  return out
}

export function katalogErgebnis(k: Katalog, p: Pflanze): PreisErgebnis {
  const gesehen = new Set<string>()
  const angebote: LieferantAngebot[] = []
  for (const e of findeEintraege(k, p)) {
    const key = e.qualitaet.replace(/\s+/g, '').toUpperCase()
    if (gesehen.has(key)) continue
    gesehen.add(key)
    angebote.push({ qualitaet: e.qualitaet, qualitaetText: '', preisCHF: e.preisCHF, warengruppe: '', url: k.datei && /^https?:/.test(k.datei) ? k.datei : (k.webseite ?? '') })
  }
  return { lieferant: k.lieferant, gefunden: angebote.length > 0, angebote, stand: k.stand }
}

// ---------- Kataloge laden und speichern (lokaler Server, Ordner .cache/kataloge) ----------

let kataloge: Katalog[] = []
const hoerer = new Set<() => void>()
let geladen: Promise<void> | undefined

const lieferantKey = (l: string) => l.trim().toLowerCase()

export function katalogFuer(lieferant: string | undefined): Katalog | undefined {
  if (!lieferant?.trim()) return undefined
  const k = lieferantKey(lieferant)
  return kataloge.find((x) => lieferantKey(x.lieferant) === k)
}

export function alleKataloge(): Katalog[] {
  return kataloge
}

export function abonniereKataloge(f: () => void): () => void {
  hoerer.add(f)
  return () => hoerer.delete(f)
}

function melden() {
  kataloge = [...kataloge]
  for (const f of hoerer) f()
}

export function ladeKataloge(neu = false): Promise<void> {
  if (!geladen || neu)
    geladen = fetch('/api/kataloge')
      .then((r) => (r.ok ? r.json() : []))
      .then((l: Katalog[]) => {
        kataloge = Array.isArray(l) ? l.filter((k) => k && Array.isArray(k.eintraege)) : []
        melden()
      })
      .catch(() => {})
  return geladen
}

export async function speichereKatalog(k: Katalog): Promise<void> {
  const r = await fetch('/api/kataloge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(k) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).fehler ?? `Fehler ${r.status}`)
  kataloge = [...kataloge.filter((x) => lieferantKey(x.lieferant) !== lieferantKey(k.lieferant)), k]
  melden()
}

export async function loescheKatalog(lieferant: string): Promise<void> {
  await fetch('/api/kataloge?' + new URLSearchParams({ lieferant }), { method: 'DELETE' })
  kataloge = kataloge.filter((x) => lieferantKey(x.lieferant) !== lieferantKey(lieferant))
  melden()
}

export type ShopErkannt = { art: 'produkt'; produkt: ShopProdukt } | { art: 'kategorie'; produkte: number; seiten: number }

export interface ShopStatus {
  id: string
  phase: 'kategorien' | 'produkte' | 'fertig' | 'abgebrochen' | 'fehler'
  seitenGelesen: number
  seitenGesamt: number
  produkteGesamt: number
  produkteGelesen: number
  ohneDaten: number
  gefunden: number
  fehler?: string
  produkte?: ShopProdukt[]
}

async function json<T>(r: Response): Promise<T> {
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.fehler ?? `Fehler ${r.status}`)
  return d
}

export async function shopStarten(urls: string[], neu = false): Promise<string> {
  const d = await json<{ id: string }>(await fetch('/api/shop/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ urls, neu }) }))
  return d.id
}

export async function shopStatus(id: string, mitProdukten = false): Promise<ShopStatus> {
  return json(await fetch('/api/shop/status?' + new URLSearchParams({ id, mitProdukten: mitProdukten ? '1' : '0' })))
}

export async function shopAbbrechen(id: string): Promise<void> {
  await fetch('/api/shop/abbrechen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
}

export async function webseiteLesen(url: string): Promise<{ url: string; dateien?: { url: string; text: string; typ: string }[]; tabelle?: EingeleseneTabelle; shop?: ShopErkannt }> {
  const r = await fetch('/api/katalog/webseite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.fehler ?? `Fehler ${r.status}`)
  return d
}

export async function dateiLesen(f: File): Promise<EingeleseneTabelle> {
  const r = await fetch('/api/katalog/datei?' + new URLSearchParams({ name: f.name }), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.fehler ?? `Fehler ${r.status}`)
  return d
}
