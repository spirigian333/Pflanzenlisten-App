// Preise automatisch übernehmen: Roth Pflanzen AG (Abfrage pro Pflanze) und eingelesene Preislisten (Kataloge).
import { kategorien, type Pflanze } from './igarten'
import { katalogFuer } from './katalog'
import type { Position } from './model'

export const ROTH = 'Roth Pflanzen AG'

export interface LieferantAngebot {
  qualitaet: string
  qualitaetText: string
  preisCHF: number
  warengruppe: string
  url: string
}

export interface PreisErgebnis {
  lieferant: string
  gefunden: boolean
  angebote: LieferantAngebot[]
  stkProM2?: number
  stand: string
}

/** Roth Pflanzen AG: Preise werden pro Pflanze auf der Webseite abgefragt. */
export function istRoth(lieferant: string | undefined): boolean {
  return !!lieferant && /roth/i.test(lieferant) && !katalogFuer(lieferant)
}

/** Lieferanten mit automatischen Preisen: Roth oder eine eingelesene Preisliste. */
export function hatAbfrage(lieferant: string | undefined): boolean {
  return istRoth(lieferant) || !!katalogFuer(lieferant)
}

export function normQualitaet(q: string): string {
  return q.replace(/\s+/g, '').toUpperCase()
}

/** Ergebnis des Servers in eine flache Angebotsliste umwandeln (gleiche Qualität nur einmal). */
export function ausRoth(e: {
  gefunden: boolean
  stand: string
  produkte: { warengruppe: string; url: string; stkProM2?: number; angebote: { qualitaet: string; qualitaetText: string; preisCHF: number }[] }[]
}): PreisErgebnis {
  const angebote: LieferantAngebot[] = []
  const gesehen = new Set<string>()
  let stkProM2: number | undefined
  for (const p of e.produkte) {
    if (stkProM2 === undefined && p.stkProM2) stkProM2 = p.stkProM2
    for (const a of p.angebote) {
      const k = normQualitaet(a.qualitaet)
      if (gesehen.has(k)) continue
      gesehen.add(k)
      angebote.push({ ...a, warengruppe: p.warengruppe, url: p.url })
    }
  }
  return { lieferant: ROTH, gefunden: e.gefunden && angebote.length > 0, angebote, stkProM2, stand: e.stand }
}

export async function ladeRoth(p: Pflanze): Promise<PreisErgebnis> {
  const q = new URLSearchParams({ name: p.vollname })
  for (const s of p.synonyme.slice(0, 2)) q.append('syn', p.sorte && !s.includes("'") ? `${s} ${p.sorte}` : s)
  const r = await fetch(`/api/preise/roth?${q}`)
  const d = await r.json()
  if (!r.ok) throw new Error(d.fehler ?? `Fehler ${r.status}`)
  return ausRoth(d)
}

/**
 * Passendes Angebot zur gewünschten Qualität. Ohne Qualität: bei Stauden «T» (Topf),
 * sonst das erste Angebot. Gibt undefined zurück, wenn die Qualität nicht angeboten wird.
 */
export function waehleAngebot(angebote: LieferantAngebot[], qualitaet: string | undefined, pflanze?: Pflanze): LieferantAngebot | undefined {
  if (!angebote.length) return undefined
  const q = qualitaet?.trim()
  if (q) {
    const genau = angebote.find((a) => normQualitaet(a.qualitaet) === normQualitaet(q))
    // «T» ist die Vorgabe der App für Stauden; gibt es nur eine Grösse (häufig im Onlineshop), gilt diese
    if (!genau && normQualitaet(q) === 'T' && angebote.length === 1) return angebote[0]
    return genau
  }
  const gehoelz = pflanze ? kategorien(pflanze).has('gehoelze') : false
  if (!gehoelz) return angebote.find((a) => normQualitaet(a.qualitaet) === 'T') ?? angebote[0]
  return angebote[0]
}

export type PreisStatus = 'ok' | 'nicht_im_sortiment' | 'qualitaet_fehlt' | 'laden' | 'fehler' | 'keine_abfrage'

/**
 * Preis aus dem Ergebnis in die Position übernehmen.
 * Ein von Hand eingetragener Preis bleibt, ausser die Qualität oder der Lieferant wurde geändert (erzwingen).
 */
export function preisUebernehmen(pos: Position, e: PreisErgebnis, pflanze: Pflanze | undefined, erzwingen: boolean): Partial<Position> | undefined {
  const aenderung: Partial<Position> = {}
  // Roth-Angabe ersetzt eine Schätzung, nie einen iGarten- oder Hand-Wert
  if (e.stkProM2 && (pos.stkProM2 === undefined || pos.stkQuelle === 'schaetzung') && pos.stkProM2 !== e.stkProM2) {
    aenderung.stkProM2 = e.stkProM2
    aenderung.stkQuelle = 'roth'
  }
  if (!erzwingen && pos.angebot.quelle === 'manuell' && pos.angebot.preisCHF !== undefined) {
    return Object.keys(aenderung).length ? aenderung : undefined
  }
  const a = waehleAngebot(e.angebote, pos.angebot.qualitaet, pflanze)
  if (a) {
    if (pos.angebot.preisCHF !== a.preisCHF || pos.angebot.qualitaet !== a.qualitaet || pos.angebot.quelle !== 'adapter') {
      aenderung.angebot = {
        ...pos.angebot,
        qualitaet: a.qualitaet,
        qualitaetText: a.qualitaetText,
        preisCHF: a.preisCHF,
        url: a.url,
        stand: e.stand.slice(0, 10),
        quelle: 'adapter',
      }
    }
  } else if (pos.angebot.quelle === 'adapter') {
    // Qualität gibt es bei diesem Lieferanten nicht: alten automatischen Preis entfernen
    aenderung.angebot = { ...pos.angebot, preisCHF: undefined, url: undefined, quelle: 'manuell' }
  }
  return Object.keys(aenderung).length ? aenderung : undefined
}

export function preisStatus(pos: Position, e: PreisErgebnis | undefined, laden: boolean, fehler: boolean): PreisStatus {
  if (!hatAbfrage(pos.angebot.lieferant)) return 'keine_abfrage'
  if (laden) return 'laden'
  if (fehler) return 'fehler'
  if (!e) return 'laden'
  if (!e.gefunden) return 'nicht_im_sortiment'
  if (pos.angebot.qualitaet && !waehleAngebot(e.angebote, pos.angebot.qualitaet)) return 'qualitaet_fehlt'
  return 'ok'
}
