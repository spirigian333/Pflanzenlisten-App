// Shop-Leser: liest Preise aus Onlineshops von Baumschulen, ohne eigenen Adapter pro Shop.
// Grundlage sind die strukturierten Produktdaten (schema.org Product/Offer als Microdata oder JSON-LD),
// die viele Shops für Suchmaschinen einbauen. Eine Kategorie wird Seite für Seite durchgeblättert,
// danach wird jede Produktseite gelesen: höchstens 1 Anfrage pro Sekunde, nur was robots.txt erlaubt,
// Produktseiten 30 Tage lokal zwischengespeichert (.cache/shop).
import { parse, type HTMLElement } from 'node-html-parser'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { istBotanisch } from '../src/lib/katalog'
import { dekodiere, hole, KatalogFehler, pruefeUrl } from './katalog'

const PAUSE_MS = 1000
const MAX_ALTER_MS = 30 * 24 * 60 * 60 * 1000
const MAX_SEITEN = 150
const MAX_PRODUKTE = 3000

export interface ShopAngebot {
  qualitaet: string
  preis: number
  waehrung: string
}

export interface ShopProdukt {
  url: string
  name: string // botanischer Name, so gut erkennbar
  nameRoh: string
  angebote: ShopAngebot[]
  inklMwst: boolean
}

const text = (s: string | undefined) =>
  (s ?? '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

function zahl(x: unknown): number | undefined {
  if (typeof x === 'number') return Number.isFinite(x) && x > 0 ? x : undefined
  if (typeof x !== 'string') return undefined
  const n = Number(x.replace(/['’\s]/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** Bestandteil «Grösse/Qualität» aus dem Text einer Angebotszeile, z. B. «Anzahl - + Form / Grösse C 100- 125 CHF 115.00*» → «C 100-125». */
export function groesseAusText(t: string): string {
  return text(t)
    .replace(/(CHF|Fr\.|EUR|€)\s*[\d'’.,–-]+\*?/gi, ' ')
    .replace(/\b(Anzahl|Menge|Preis|Stückpreis|In den Warenkorb|Form\s*\/\s*Grösse|Form\s*\/\s*Größe|Grösse|Größe|Qualität|Sorte|ab \d+ Stück)\b:?/gi, ' ')
    .replace(/(^|\s)[-+*](?=\s|$)/g, ' ')
    .replace(/(\d)\s*-\s+(\d)/g, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Botanischen Namen wählen: aus Untertitel, Seitentitel («Deutsch, Botanisch | Shop») oder Überschriften. */
export function botanischerName(kandidaten: string[]): string | undefined {
  const teile: string[] = []
  for (const k of kandidaten) {
    const vorShop = text(k).split(/\s[|–—]\s/)[0]
    teile.push(...vorShop.split(/,\s*/).map((x) => x.trim()).filter(Boolean))
  }
  const bot = teile.find((t) => istBotanisch(t))
  if (bot) return bot
  // «Deutsch, Botanisch»: der zweite Teil, wenn er mit einem lateinischen Gattungsnamen beginnt
  for (const k of kandidaten) {
    const t = text(k).split(/\s[|–—]\s/)[0].split(/,\s*/)
    if (t.length > 1 && /^[A-Z][a-z]+(\s|$)/.test(t.at(-1)!)) return t.at(-1)
  }
  return undefined
}

function ldObjekte(doc: HTMLElement): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const rein = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(rein)
    else if (o && typeof o === 'object') {
      out.push(o as Record<string, unknown>)
      const g = (o as Record<string, unknown>)['@graph']
      if (g) rein(g)
    }
  }
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      rein(JSON.parse(s.textContent))
    } catch {}
  }
  return out
}

const istTyp = (o: Record<string, unknown>, t: string) => ([] as unknown[]).concat(o['@type'] ?? []).some((x) => String(x).toLowerCase() === t.toLowerCase())

/** Produktseite lesen. Gibt undefined zurück, wenn die Seite keine strukturierten Produktdaten mit Preis hat. */
export function leseProduktseite(html: string, url: string): ShopProdukt | undefined {
  const doc = parse(html)
  const inklMwst = /inkl\.?\s*(der\s*)?(MwSt|Mehrwertsteuer)/i.test(doc.textContent) && !/exkl\.?\s*(MwSt|Mehrwertsteuer)/i.test(doc.textContent)
  const angebote: ShopAngebot[] = []
  let nameRoh = ''

  // 1) Microdata: einzelne Offer-Zeilen (AggregateOffer nur, wenn es keine einzelnen gibt)
  const produkt = doc.querySelector('[itemtype*="schema.org/Product"]')
  if (produkt) {
    nameRoh = text(produkt.querySelector('[itemprop=name]')?.getAttribute('content') ?? produkt.querySelector('[itemprop=name]')?.textContent)
    for (const o of produkt.querySelectorAll('[itemtype*="schema.org/Offer"]')) {
      if (/AggregateOffer/.test(o.getAttribute('itemtype') ?? '')) continue
      const pe = o.querySelector('[itemprop=price]')
      const preis = zahl(pe?.getAttribute('content') ?? pe?.textContent)
      if (preis === undefined) continue
      const waehrung = o.querySelector('[itemprop=priceCurrency]')?.getAttribute('content') ?? 'CHF'
      const q = o.querySelector('[itemprop=name]')?.getAttribute('content') ?? o.querySelector('[itemprop=sku]')?.getAttribute('content')
      angebote.push({ qualitaet: groesseAusText(q && !/^\d{6,}$/.test(q) ? q : o.innerHTML.replace(/<[^>]*>/g, ' ')), preis, waehrung })
    }
  }

  // 2) JSON-LD
  if (!angebote.length) {
    for (const o of ldObjekte(doc).filter((x) => istTyp(x, 'Product'))) {
      if (!nameRoh) nameRoh = text(String(o.name ?? ''))
      const offers = ([] as unknown[]).concat(o.offers ?? []) as Record<string, unknown>[]
      for (const of of offers) {
        if (!of || typeof of !== 'object') continue
        const preis = zahl(of.price ?? (istTyp(of, 'AggregateOffer') ? undefined : (of.priceSpecification as Record<string, unknown> | undefined)?.price))
        if (preis === undefined) continue
        angebote.push({ qualitaet: groesseAusText(String(of.name ?? '')), preis, waehrung: String(of.priceCurrency ?? 'CHF') })
      }
    }
  }
  if (!angebote.length) return undefined

  const kandidaten = [
    ...doc.querySelectorAll('[class*=subtitle], [class*=botan], [class*=latin]').map((e) => e.textContent),
    doc.querySelector('title')?.textContent ?? '',
    ...doc.querySelectorAll('h1, h2').slice(0, 4).map((e) => e.textContent),
    nameRoh,
  ]
  const name = botanischerName(kandidaten) ?? nameRoh
  // gleiche Grösse nur einmal (z. B. Staffelpreise): der erste Preis gilt für 1 Stück
  const gesehen = new Set<string>()
  const eindeutig = angebote.filter((a) => (gesehen.has(a.qualitaet) ? false : (gesehen.add(a.qualitaet), true)))
  return { url, name, nameRoh: text(doc.querySelector('title')?.textContent) || nameRoh, angebote: eindeutig, inklMwst }
}

/** Kategorieseite: Links auf Produktseiten und Anzahl Seiten (Blättern mit ?p=2 oder ?page=2). */
export function leseKategorieseite(html: string, basis: URL): { produkte: string[]; seiten: string[] } {
  const doc = parse(html)
  const produkte: string[] = []
  const boxen = doc.querySelectorAll('[class*=product-box], [class*=product-item], [class*=product-card], [class*=product-tile], li.product, [itemtype*="schema.org/Product"]')
  for (const b of boxen) {
    const a = b.querySelectorAll('a[href]').find((x) => (x.getAttribute('href') ?? '').trim() && !/^(#|javascript:)/.test(x.getAttribute('href') ?? ''))
    if (!a) continue
    try {
      const u = new URL(text(a.getAttribute('href')), basis)
      u.hash = ''
      if (u.host === basis.host && u.pathname !== basis.pathname && !produkte.includes(u.toString())) produkte.push(u.toString())
    } catch {}
  }
  // Seitenzahlen aus den Blätter-Links
  let max = 1
  let param = 'p'
  for (const a of doc.querySelectorAll('a[href], [data-page]')) {
    const dp = Number(a.getAttribute('data-page'))
    const href = a.getAttribute('href') ?? ''
    const m = text(href).match(/[?&](p|page|seite)=(\d+)/)
    if (m) {
      param = m[1]
      max = Math.max(max, Number(m[2]))
    } else if (dp && a.closest('[class*=pagination]')) max = Math.max(max, dp)
  }
  max = Math.min(max, MAX_SEITEN)
  const seiten: string[] = []
  for (let i = 2; i <= max; i++) {
    const u = new URL(basis)
    u.searchParams.set(param, String(i))
    seiten.push(u.toString())
  }
  return { produkte, seiten }
}

// ---------- Netzwerk ----------

let letzte = 0
async function holeLangsam(url: URL): Promise<string> {
  const warten = letzte + PAUSE_MS - Date.now()
  if (warten > 0) await new Promise((r) => setTimeout(r, warten))
  letzte = Date.now()
  const r = await hole(url)
  return dekodiere(r.daten)
}

function cachePfad(dir: string, url: string): string {
  const u = new URL(url)
  return path.join(dir, u.host.replace(/[^a-z0-9.-]/gi, '_'), createHash('sha1').update(u.pathname + u.search).digest('hex').slice(0, 20) + '.json')
}

async function produktLesen(dir: string, url: string, neu: boolean): Promise<ShopProdukt | null> {
  const datei = cachePfad(dir, url)
  if (!neu) {
    try {
      const c = JSON.parse(await readFile(datei, 'utf8')) as { zeit: string; produkt: ShopProdukt | null }
      if (Date.now() - Date.parse(c.zeit) < MAX_ALTER_MS) return c.produkt
    } catch {}
  }
  const produkt = leseProduktseite(await holeLangsam(new URL(url)), url) ?? null
  await mkdir(path.dirname(datei), { recursive: true })
  await writeFile(datei, JSON.stringify({ zeit: new Date().toISOString(), produkt }))
  return produkt
}

/** Schnelle Prüfung einer Adresse: Produktseite oder Kategorie? */
export function erkenneShop(html: string, url: URL): { art: 'produkt'; produkt: ShopProdukt } | { art: 'kategorie'; produkte: number; seiten: number } | undefined {
  const p = leseProduktseite(html, url.toString())
  if (p) return { art: 'produkt', produkt: p }
  const k = leseKategorieseite(html, url)
  if (k.produkte.length >= 3) return { art: 'kategorie', produkte: k.produkte.length, seiten: k.seiten.length + 1 }
  return undefined
}

// ---------- Auftrag im Hintergrund (mit Fortschritt) ----------

export interface ShopAuftrag {
  id: string
  urls: string[]
  phase: 'kategorien' | 'produkte' | 'fertig' | 'abgebrochen' | 'fehler'
  seitenGelesen: number
  seitenGesamt: number
  produkteGesamt: number
  produkteGelesen: number
  ohneDaten: number
  fehler?: string
  produkte: ShopProdukt[]
  abbrechen?: boolean
}

const auftraege = new Map<string, ShopAuftrag>()

export function auftrag(id: string): ShopAuftrag | undefined {
  return auftraege.get(id)
}

export function starteShopAuftrag(dir: string, urls: string[], neu = false): ShopAuftrag {
  const geprueft = urls.map((u) => pruefeUrl(u).toString())
  if (!geprueft.length) throw new KatalogFehler('Keine Adresse angegeben.')
  const a: ShopAuftrag = {
    id: Math.random().toString(36).slice(2, 10),
    urls: geprueft,
    phase: 'kategorien',
    seitenGelesen: 0,
    seitenGesamt: geprueft.length,
    produkteGesamt: 0,
    produkteGelesen: 0,
    ohneDaten: 0,
    produkte: [],
  }
  auftraege.set(a.id, a)
  void ausfuehren(dir, a, neu)
  return a
}

async function ausfuehren(dir: string, a: ShopAuftrag, neu: boolean) {
  try {
    const links: string[] = []
    for (const start of a.urls) {
      const startUrl = new URL(start)
      const html = await holeLangsam(startUrl)
      const erste = leseKategorieseite(html, startUrl)
      if (leseProduktseite(html, start)) {
        links.push(start) // einzelne Produktseite
        a.seitenGelesen++
        continue
      }
      a.seitenGesamt += erste.seiten.length
      a.seitenGelesen++
      links.push(...erste.produkte)
      for (const s of erste.seiten) {
        if (a.abbrechen) break
        const k = leseKategorieseite(await holeLangsam(new URL(s)), new URL(s))
        a.seitenGelesen++
        if (!k.produkte.some((p) => !links.includes(p))) break // keine neuen Produkte mehr
        links.push(...k.produkte)
      }
      if (a.abbrechen) break
    }
    const eindeutig = [...new Set(links)].slice(0, MAX_PRODUKTE)
    a.produkteGesamt = eindeutig.length
    a.phase = 'produkte'
    for (const url of eindeutig) {
      if (a.abbrechen) break
      try {
        const p = await produktLesen(dir, url, neu)
        if (p) a.produkte.push(p)
        else a.ohneDaten++
      } catch {
        a.ohneDaten++
      }
      a.produkteGelesen++
    }
    a.phase = a.abbrechen ? 'abgebrochen' : 'fertig'
  } catch (e) {
    a.phase = 'fehler'
    a.fehler = (e as Error).message
  }
  // fertige Aufträge nach einer Stunde vergessen
  setTimeout(() => auftraege.delete(a.id), 60 * 60 * 1000).unref?.()
}
