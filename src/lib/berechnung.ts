// Mengen- und Preisberechnung. Dieselben Regeln stehen als Formeln in der Excel-Datei.
import type { Position, Projekt } from './model'

/** Stk/m² aus dem Pflanzabstand (cm), auf 1 Nachkommastelle gerundet: 30 cm → 11.1. */
export function stkProM2AusAbstand(abstandCm: number | undefined): number | undefined {
  if (!abstandCm || abstandCm <= 0) return undefined
  // 10000 / cm² statt 1 / m², damit 40 cm exakt 6.25 → 6.3 ergibt (wie in Excel)
  return runde(10000 / (abstandCm * abstandCm), 1)
}

export function runde(x: number, stellen = 2): number {
  const f = 10 ** stellen
  return Math.round((x + Number.EPSILON) * f) / f
}

/** AUFRUNDEN(Fläche × Stk/m²). Kleine Rundungsfehler (94.90000001) werden vorher bereinigt. */
export function aufrunden(x: number): number {
  return Math.ceil(runde(x, 6))
}

export function stueck(p: Position): number {
  if (p.mengenmodus === 'stueck') return Math.max(0, Math.round(p.stueckDirekt ?? 0))
  const f = p.flaecheM2 ?? 0
  const s = p.stkProM2 ?? 0
  return aufrunden(f * s)
}

/** Rabatt in Prozent: zuerst der Lieferanten-Rabatt, sonst der globale. */
export function rabattProzent(p: Position, projekt: Projekt): number {
  const l = p.angebot.lieferant?.trim()
  if (l && projekt.rabattProLieferant[l] !== undefined) return projekt.rabattProLieferant[l]
  return projekt.rabattGlobal
}

export interface Zeile {
  stueck: number
  stueckpreis: number
  rabatt: number // Anteil 0–1
  preisNetto: number
  total: number
  preisFehlt: boolean
}

export function berechneZeile(p: Position, projekt: Projekt): Zeile {
  const st = stueck(p)
  const preis = p.angebot.preisCHF ?? 0
  const rabatt = rabattProzent(p, projekt) / 100
  const netto = preis * (1 - rabatt)
  return {
    stueck: st,
    stueckpreis: preis,
    rabatt,
    preisNetto: netto,
    total: st * netto,
    preisFehlt: p.angebot.preisCHF === undefined,
  }
}

export interface Summen {
  summe: number
  mwst: number
  totalInkl: number
  stueckTotal: number
}

export function berechneSummen(projekt: Projekt): Summen {
  let summe = 0
  let stueckTotal = 0
  for (const p of projekt.positionen) {
    const z = berechneZeile(p, projekt)
    summe += z.total
    stueckTotal += z.stueck
  }
  const mwst = summe * (projekt.mwstProzent / 100)
  return { summe, mwst, totalInkl: summe + mwst, stueckTotal }
}

/** Schweizer Zahlformat: 1'108.00 */
export function chf(x: number): string {
  const [ganz, dez] = runde(x, 2).toFixed(2).split('.')
  return `${ganz.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${dez}`
}
