// Preis-Adapter Roth Pflanzen AG (rothpflanzen.ch).
// Holt nur auf Anfrage einzelne Pflanzen (keine Massenabfragen), höchstens 1 Anfrage pro Sekunde,
// und speichert die Antwort 30 Tage lokal mit Stand-Datum. robots.txt erlaubt /pflanzen/ und die Detailseiten.
import { parse, type HTMLElement } from 'node-html-parser'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const BASIS = 'https://www.rothpflanzen.ch'
const PREISLISTE = BASIS + '/pflanzen/preisliste/'
const MAX_ALTER_MS = 30 * 24 * 60 * 60 * 1000
const PAUSE_MS = 1000
const UA = 'Pflanzenliste (lokale Lern-App, einzelne Abfragen)'

export interface RothAngebot {
  qualitaet: string
  qualitaetText: string
  preisCHF: number
}

export interface RothProdukt {
  name: string
  deutsch: string
  warengruppe: string
  url: string
  stkProM2?: number
  angebote: RothAngebot[]
}

export interface RothErgebnis {
  lieferant: 'Roth Pflanzen AG'
  gesucht: string
  gefunden: boolean
  produkte: RothProdukt[]
  stand: string
}

/** Vergleichbarer Name: ohne Hybrid-x, Anführungszeichen und Gross/klein. */
export function normName(n: string): string {
  return n
    .toLowerCase()
    .replace(/\(x\)/g, ' ')
    .replace(/[×]/g, ' ')
    .replace(/(^|\s)x(?=\s)/g, ' ')
    .replace(/['‘’"«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

const text = (el: HTMLElement | null | undefined) => decode(el?.textContent ?? '').replace(/\s+/g, ' ').trim()

export interface SuchFormular {
  action: string
  felder: [string, string][]
}

export function parseFormular(html: string): SuchFormular {
  const doc = parse(html)
  const form = doc.querySelector('form#tx_indexedsearch') ?? doc.querySelectorAll('form').find((f) => (f.getAttribute('action') ?? '').includes('kochrothplantlist'))
  if (!form) throw new Error('Suchformular von Roth nicht gefunden')
  const action = decode(form.getAttribute('action') ?? '')
  const felder: [string, string][] = form
    .querySelectorAll('input[type=hidden]')
    .map((i) => [decode(i.getAttribute('name') ?? ''), decode(i.getAttribute('value') ?? '')] as [string, string])
  return { action: new URL(action, BASIS).toString(), felder }
}

export interface Treffer {
  name: string
  deutsch: string
  warengruppe: string
  url: string
}

export function parseSuchergebnis(html: string): Treffer[] {
  return parse(html)
    .querySelectorAll('li.c-info-row a.c-info-row__content')
    .map((a) => ({
      name: text(a.querySelector('h2')),
      deutsch: text(a.querySelector('[aria-label="Pflanze"] p')),
      warengruppe: text(a.querySelector('[aria-label="Warengruppe"]')).replace(/^Warengruppe\s*/, ''),
      url: new URL(decode(a.getAttribute('href') ?? ''), BASIS).toString(),
    }))
    .filter((t) => t.name && t.url)
}

export function parsePreis(s: string): number | undefined {
  const m = s.replace(/['’\s]/g, '').match(/(\d+(?:\.\d+)?)CHF/)
  return m ? Number(m[1]) : undefined
}

export function parseDetail(html: string): { stkProM2?: number; angebote: RothAngebot[] } {
  const doc = parse(html)
  let stkProM2: number | undefined
  for (const li of doc.querySelectorAll('li')) {
    const t = text(li)
    const m = t.match(/^Stück pro m2:\s*([\d.,]+)/i)
    if (m) stkProM2 = Number(m[1].replace(',', '.'))
  }
  const angebote: RothAngebot[] = []
  for (const row of doc.querySelectorAll('li.c-info-row')) {
    const abbr = row.querySelector('abbr')
    if (!abbr) continue
    const qualitaet = text(abbr).replace(/\s*i$/, '').trim()
    const preis = parsePreis(text(row.querySelector('[aria-label="Ean"]')) || text(row))
    if (!qualitaet || preis === undefined) continue
    angebote.push({ qualitaet, qualitaetText: decode(abbr.getAttribute('data-title') ?? ''), preisCHF: preis })
  }
  return { stkProM2, angebote }
}

// ---------- Netzwerk mit Pause und Cache ----------

let letzteAnfrage = 0
async function hole(url: string, init?: RequestInit): Promise<string> {
  const warten = letzteAnfrage + PAUSE_MS - Date.now()
  if (warten > 0) await new Promise((r) => setTimeout(r, warten))
  letzteAnfrage = Date.now()
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init?.headers ?? {}) } })
  if (!res.ok) throw new Error(`Roth antwortet mit ${res.status}`)
  return res.text()
}

// Anfragen nacheinander abarbeiten (auch wenn die App mehrere gleichzeitig schickt)
let kette: Promise<unknown> = Promise.resolve()
function nacheinander<T>(fn: () => Promise<T>): Promise<T> {
  const p = kette.then(fn, fn)
  kette = p.catch(() => undefined)
  return p
}

let formularCache: { f: SuchFormular; zeit: number } | undefined
async function formular(): Promise<SuchFormular> {
  if (formularCache && Date.now() - formularCache.zeit < 60 * 60 * 1000) return formularCache.f
  const f = parseFormular(await hole(PREISLISTE))
  formularCache = { f, zeit: Date.now() }
  return f
}

async function suche(begriff: string): Promise<Treffer[]> {
  const f = await formular()
  const body = new URLSearchParams(f.felder)
  body.set('tx_kochrothplantlist_list[search]', begriff)
  body.set('tx_kochrothplantlist_list[attribute]', '')
  body.set('tx_kochrothplantlist_list[category]', '')
  const html = await hole(f.action, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
  return parseSuchergebnis(html)
}

/** Suchbegriff ohne Sorte und Hybrid-x, z. B. «Nepeta x faassenii» → «Nepeta faassenii». */
export function suchbegriff(name: string): string {
  return name
    .replace(/'.*$/, '')
    .replace(/\(x\)|×/g, ' ')
    .replace(/(^|\s)x(?=\s)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Treffer, deren Name genau einem der gesuchten Namen entspricht. */
export function passendeTreffer(treffer: Treffer[], namen: string[]): Treffer[] {
  const ziel = new Set(namen.map(normName))
  return treffer.filter((t) => ziel.has(normName(t.name)))
}

export async function rothSuche(cacheDir: string, name: string, synonyme: string[] = [], erzwingen = false): Promise<RothErgebnis> {
  const dir = path.join(cacheDir, 'preise', 'roth')
  await mkdir(dir, { recursive: true })
  const datei = path.join(dir, normName(name).replace(/[^a-z0-9]+/g, '_').slice(0, 120) + '.json')
  if (!erzwingen) {
    try {
      const c = JSON.parse(await readFile(datei, 'utf8')) as RothErgebnis
      if (Date.now() - Date.parse(c.stand) < MAX_ALTER_MS) return c
    } catch {}
  }
  const ergebnis = await nacheinander(async () => {
    const namen = [name, ...synonyme]
    let treffer: Treffer[] = []
    const begriffe = [...new Set(namen.map(suchbegriff))].slice(0, 3)
    for (const b of begriffe) {
      treffer = passendeTreffer(await suche(b), namen)
      if (treffer.length) break
    }
    const produkte: RothProdukt[] = []
    for (const t of treffer.slice(0, 4)) {
      const d = parseDetail(await hole(t.url))
      produkte.push({ ...t, ...d })
    }
    const e: RothErgebnis = { lieferant: 'Roth Pflanzen AG', gesucht: name, gefunden: produkte.some((p) => p.angebote.length > 0), produkte, stand: new Date().toISOString() }
    return e
  })
  await writeFile(datei, JSON.stringify(ergebnis, null, 1))
  return ergebnis
}
