// Preislisten von Baumschul-Webseiten: Seite laden, Links auf Preislisten (PDF, Excel, CSV) finden,
// die Datei einlesen und als Tabelle (Zeilen mit Zellen) zurückgeben. Die Zuordnung der Spalten und
// das Speichern als Katalog macht die App (src/lib/katalog.ts).
// Abgerufen wird nur die Adresse, die du eingibst (und die Datei, die du auswählst), mit Rücksicht auf robots.txt.
import { parse } from 'node-html-parser'
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

const UA = 'Pflanzenliste (lokale Lern-App, einzelne Abfragen)'
const MAX_BYTES = 40 * 1024 * 1024

export type DateiTyp = 'pdf' | 'xlsx' | 'csv'
export type ShopErkannt = ReturnType<typeof import('./shop').erkenneShop>

export interface GefundeneDatei {
  url: string
  text: string
  typ: DateiTyp
}

export interface Tabelle {
  typ: DateiTyp
  zeilen: string[][]
  /** Reiner Text (für die KI-Hilfe), Zeilen durch Zeilenumbruch, Zellen durch « | » getrennt */
  text: string
  seiten?: number
}

export class KatalogFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

// ---------- robots.txt ----------

/** Prüft nach den Regeln für alle Programme (User-agent: *), ob der Pfad erlaubt ist. Längste Regel gewinnt. */
export function robotsErlaubt(robots: string, pfad: string): boolean {
  const gruppen: { agents: string[]; regeln: { erlaubt: boolean; muster: string }[] }[] = []
  let aktuell: (typeof gruppen)[number] | undefined
  let letzteWarAgent = false
  for (const roh of robots.split(/\r?\n/)) {
    const zeile = roh.replace(/#.*$/, '').trim()
    const m = zeile.match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (!m) continue
    const feld = m[1].toLowerCase()
    const wert = m[2].trim()
    if (feld === 'user-agent') {
      if (!letzteWarAgent || !aktuell) {
        aktuell = { agents: [], regeln: [] }
        gruppen.push(aktuell)
      }
      aktuell.agents.push(wert.toLowerCase())
      letzteWarAgent = true
    } else {
      letzteWarAgent = false
      if (!aktuell) continue
      if (feld === 'disallow' && wert) aktuell.regeln.push({ erlaubt: false, muster: wert })
      if (feld === 'allow' && wert) aktuell.regeln.push({ erlaubt: true, muster: wert })
    }
  }
  const regeln = gruppen.filter((g) => g.agents.includes('*')).flatMap((g) => g.regeln)
  let best: { erlaubt: boolean; laenge: number } | undefined
  for (const r of regeln) {
    if (!passt(r.muster, pfad)) continue
    const laenge = r.muster.length
    if (!best || laenge > best.laenge || (laenge === best.laenge && r.erlaubt)) best = { erlaubt: r.erlaubt, laenge }
  }
  return best ? best.erlaubt : true
}

function passt(muster: string, pfad: string): boolean {
  const ende = muster.endsWith('$')
  const re = new RegExp('^' + muster.replace(/\$$/, '').replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + (ende ? '$' : ''))
  return re.test(pfad)
}

const robotsCache = new Map<string, { text: string; zeit: number }>()

async function pruefeRobots(url: URL): Promise<void> {
  let c = robotsCache.get(url.origin)
  if (!c || Date.now() - c.zeit > 60 * 60 * 1000) {
    let text = ''
    try {
      const r = await fetch(url.origin + '/robots.txt', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) })
      if (r.ok) text = await r.text()
    } catch {
      // keine robots.txt erreichbar: gilt als erlaubt
    }
    c = { text, zeit: Date.now() }
    robotsCache.set(url.origin, c)
  }
  if (!robotsErlaubt(c.text, url.pathname + url.search))
    throw new KatalogFehler(`Die Webseite erlaubt Programmen den Abruf dieser Adresse nicht (robots.txt). Lade die Preisliste von Hand herunter und wähle sie mit «Datei wählen» aus.`, 403)
}

export function pruefeUrl(roh: string): URL {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(roh.trim()) ? roh.trim() : 'https://' + roh.trim())
  } catch {
    throw new KatalogFehler('Das ist keine gültige Webadresse.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new KatalogFehler('Nur http- und https-Adressen sind möglich.')
  if (/^(localhost|127\.|10\.|192\.168\.|0\.|\[?::1)/i.test(url.hostname)) throw new KatalogFehler('Lokale Adressen sind nicht möglich.')
  return url
}

/** Eine Adresse abrufen (nach Prüfung von robots.txt), höchstens 40 MB. */
export async function hole(url: URL): Promise<{ daten: Buffer; contentType: string; url: URL }> {
  await pruefeRobots(url)
  let r: Response
  try {
    r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(60000) })
  } catch (e) {
    throw new KatalogFehler(`Die Webseite ist nicht erreichbar (${(e as Error).message}).`, 502)
  }
  if (r.status === 403 || r.status === 429 || r.status === 503)
    throw new KatalogFehler(`Die Webseite lässt die App nicht zu (Fehler ${r.status}, z. B. Bot-Schutz). Lade die Preisliste von Hand herunter und wähle sie mit «Datei wählen» aus.`, 502)
  if (!r.ok) throw new KatalogFehler(`Die Webseite antwortet mit Fehler ${r.status}.`, 502)
  const laenge = Number(r.headers.get('content-length') ?? 0)
  if (laenge > MAX_BYTES) throw new KatalogFehler('Die Datei ist grösser als 40 MB.', 413)
  const daten = Buffer.from(await r.arrayBuffer())
  if (daten.length > MAX_BYTES) throw new KatalogFehler('Die Datei ist grösser als 40 MB.', 413)
  return { daten, contentType: r.headers.get('content-type') ?? '', url: new URL(r.url || url.toString()) }
}

// ---------- Dateityp und Links ----------

export function erkenneTyp(daten: Buffer, contentType: string, name: string): DateiTyp | 'html' | undefined {
  if (daten.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf'
  if (daten[0] === 0x50 && daten[1] === 0x4b) return 'xlsx' // ZIP (xlsx)
  if (/text\/html|xhtml/i.test(contentType) || /^\s*(<!doctype html|<html)/i.test(daten.subarray(0, 500).toString('utf8'))) return 'html'
  if (/csv/i.test(contentType) || /\.(csv|txt)$/i.test(name)) return 'csv'
  if (/\.xls$/i.test(name) || (daten[0] === 0xd0 && daten[1] === 0xcf))
    throw new KatalogFehler('Alte Excel-Dateien (.xls) kann die App nicht lesen. Bitte in Excel öffnen und als .xlsx speichern.')
  if (/text\/plain/i.test(contentType)) return 'csv'
  return undefined
}

const TYP_AUS_ENDUNG: [RegExp, DateiTyp][] = [
  [/\.pdf$/i, 'pdf'],
  [/\.xlsx$/i, 'xlsx'],
  [/\.csv$/i, 'csv'],
]

/** Links auf Preislisten-Dateien in einer Webseite. Links mit «Preis» im Text oder Namen kommen zuerst. */
export function findeDateien(html: string, basis: URL): GefundeneDatei[] {
  const doc = parse(html)
  const gesehen = new Set<string>()
  const liste: (GefundeneDatei & { rang: number })[] = []
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = (a.getAttribute('href') ?? '').trim()
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript):/i.test(href)) continue
    let url: URL
    try {
      url = new URL(href, basis)
    } catch {
      continue
    }
    const typ = TYP_AUS_ENDUNG.find(([re]) => re.test(url.pathname))?.[1]
    if (!typ) continue
    const key = url.toString()
    if (gesehen.has(key)) continue
    gesehen.add(key)
    const text = (a.textContent || a.getAttribute('title') || decodeURIComponent(url.pathname.split('/').pop() ?? '')).replace(/\s+/g, ' ').trim()
    const alles = (text + ' ' + url.pathname).toLowerCase()
    const rang = (/preis|price|tarif/.test(alles) ? 0 : 2) + (/(19|20)\d\d/.test(alles) ? 0 : 1)
    liste.push({ url: key, text: text || key, typ, rang })
  }
  return liste.sort((a, b) => a.rang - b.rang).map(({ rang: _r, ...d }) => d)
}

// ---------- Dateien lesen ----------

/** Text dekodieren: UTF-8, sonst Windows-1252 (ältere Excel-CSV). */
export function dekodiere(daten: Buffer): string {
  const utf8 = new TextDecoder('utf-8').decode(daten).replace(/^﻿/, '')
  if (!utf8.includes('�')) return utf8
  return new TextDecoder('windows-1252').decode(daten)
}

export function leseCsv(text: string): string[][] {
  const probe = text.split(/\r?\n/).slice(0, 20).join('\n')
  const zaehle = (z: string) => probe.split(z).length
  const trenner = [';', '\t', ','].sort((a, b) => zaehle(b) - zaehle(a))[0]
  const zeilen: string[][] = []
  let zeile: string[] = []
  let zelle = ''
  let inAnf = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inAnf) {
      if (c === '"' && text[i + 1] === '"') {
        zelle += '"'
        i++
      } else if (c === '"') inAnf = false
      else zelle += c
    } else if (c === '"' && zelle === '') inAnf = true
    else if (c === trenner) {
      zeile.push(zelle.trim())
      zelle = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      zeile.push(zelle.trim())
      zeilen.push(zeile)
      zeile = []
      zelle = ''
    } else zelle += c
  }
  if (zelle || zeile.length) {
    zeile.push(zelle.trim())
    zeilen.push(zeile)
  }
  return zeilen.filter((z) => z.some((x) => x))
}

export async function leseXlsx(daten: Buffer): Promise<string[][]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(daten as unknown as ArrayBuffer)
  } catch {
    throw new KatalogFehler('Die Excel-Datei konnte nicht gelesen werden.')
  }
  const zeilen: string[][] = []
  wb.eachSheet((blatt) => {
    blatt.eachRow({ includeEmpty: false }, (row) => {
      const z: string[] = []
      for (let i = 1; i <= row.cellCount; i++) {
        const c = row.getCell(i)
        let t = ''
        try {
          t = c.type === 2 /* Zahl */ ? String(c.value) : c.text
        } catch {
          t = String(c.value ?? '')
        }
        z.push((t ?? '').replace(/\s+/g, ' ').trim())
      }
      if (z.some((x) => x)) zeilen.push(z)
    })
  })
  return zeilen
}

interface PdfStueck {
  str: string
  x: number
  y: number
  w: number
  h: number
}

/** Textstücke einer PDF-Seite zu Zeilen und Zellen zusammensetzen (nach Position auf der Seite). */
export function stueckeZuZeilen(stuecke: PdfStueck[]): string[][] {
  const sortiert = stuecke.filter((s) => s.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const zeilen: PdfStueck[][] = []
  for (const s of sortiert) {
    const z = zeilen.at(-1)
    const toleranz = Math.max(2, (s.h || 8) * 0.4)
    if (z && Math.abs(z[0].y - s.y) <= toleranz) z.push(s)
    else zeilen.push([s])
  }
  return zeilen.map((z) => {
    z.sort((a, b) => a.x - b.x)
    const zellen: string[] = []
    let ende = -Infinity
    for (const s of z) {
      const luecke = s.x - ende
      const groesse = s.h || 8
      if (zellen.length && luecke < groesse * 0.9) zellen[zellen.length - 1] += (luecke > groesse * 0.15 ? ' ' : '') + s.str
      else zellen.push(s.str)
      ende = s.x + s.w
    }
    return zellen.map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean)
  })
}

export async function lesePdf(daten: Buffer): Promise<{ zeilen: string[][]; seiten: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const aufgabe = pdfjs.getDocument({ data: new Uint8Array(daten), useSystemFonts: false, verbosity: 0 })
  let doc
  try {
    doc = await aufgabe.promise
  } catch {
    throw new KatalogFehler('Die PDF-Datei konnte nicht gelesen werden.')
  }
  const zeilen: string[][] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const seite = await doc.getPage(n)
    const inhalt = await seite.getTextContent()
    const stuecke: PdfStueck[] = []
    for (const it of inhalt.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!it.str || !it.transform) continue
      stuecke.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: it.height || Math.abs(it.transform[3]) || 8 })
    }
    zeilen.push(...stueckeZuZeilen(stuecke))
    seite.cleanup()
  }
  const seiten = doc.numPages
  await aufgabe.destroy()
  if (!zeilen.length) throw new KatalogFehler('Die PDF-Datei enthält keinen lesbaren Text (vielleicht eingescannt). Nimm in diesem Fall die KI-Hilfe mit einem Bild der Seite.')
  return { zeilen, seiten }
}

export async function leseTabelle(daten: Buffer, typ: DateiTyp): Promise<Tabelle> {
  let zeilen: string[][]
  let seiten: number | undefined
  if (typ === 'pdf') ({ zeilen, seiten } = await lesePdf(daten))
  else if (typ === 'xlsx') zeilen = await leseXlsx(daten)
  else zeilen = leseCsv(dekodiere(daten))
  if (!zeilen.length) throw new KatalogFehler('In der Datei wurde keine Tabelle gefunden.')
  return { typ, zeilen, seiten, text: zeilen.map((z) => z.join(' | ')).join('\n') }
}

/** Adresse aus der App: Webseite → Liste gefundener Dateien; Datei → gleich eingelesen. */
export async function ausWebseite(roh: string): Promise<{ url: string; dateien?: GefundeneDatei[]; tabelle?: Tabelle; shop?: ShopErkannt }> {
  const url = pruefeUrl(roh)
  const r = await hole(url)
  const typ = erkenneTyp(r.daten, r.contentType, r.url.pathname)
  if (typ === 'html') {
    const html = dekodiere(r.daten)
    const dateien = findeDateien(html, r.url)
    const shop = (await import('./shop')).erkenneShop(html, r.url)
    if (!dateien.length && !shop)
      throw new KatalogFehler(
        'Auf dieser Seite wurde weder ein Link auf eine Preisliste (PDF, Excel, CSV) noch ein Onlineshop mit lesbaren Preisen gefunden. Gib die Adresse einer Shop-Kategorie (z. B. «Ziergräser») oder der Seite mit der Preisliste an.',
        404,
      )
    return { url: r.url.toString(), dateien: dateien.length ? dateien : undefined, shop }
  }
  if (!typ) throw new KatalogFehler('Diese Adresse liefert weder eine Webseite noch eine PDF-, Excel- oder CSV-Datei.')
  return { url: r.url.toString(), tabelle: await leseTabelle(r.daten, typ) }
}

/** Hochgeladene Datei (Name zur Erkennung des Typs). */
export async function ausDatei(daten: Buffer, name: string): Promise<Tabelle> {
  const typ = erkenneTyp(daten, '', name)
  if (!typ || typ === 'html') throw new KatalogFehler('Bitte eine PDF-, Excel- (.xlsx) oder CSV-Datei wählen.')
  return leseTabelle(daten, typ)
}

// ---------- gespeicherte Kataloge (nur lokal im Ordner .cache/kataloge) ----------

export function katalogDateiname(lieferant: string): string {
  const s = lieferant
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80)
  if (!s) throw new KatalogFehler('Name der Baumschule fehlt.')
  return s + '.json'
}

export async function listeKataloge(dir: string): Promise<unknown[]> {
  await mkdir(dir, { recursive: true })
  const alle: unknown[] = []
  for (const f of await readdir(dir)) {
    if (!f.endsWith('.json')) continue
    try {
      alle.push(JSON.parse(await readFile(path.join(dir, f), 'utf8')))
    } catch {}
  }
  return alle
}

export async function speichereKatalog(dir: string, k: { lieferant?: unknown; eintraege?: unknown }): Promise<void> {
  if (typeof k.lieferant !== 'string' || !Array.isArray(k.eintraege)) throw new KatalogFehler('Ungültiger Katalog.')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, katalogDateiname(k.lieferant)), JSON.stringify(k))
}

export async function loescheKatalog(dir: string, lieferant: string): Promise<void> {
  try {
    await unlink(path.join(dir, katalogDateiname(lieferant)))
  } catch {}
}
