// Kostenvergleich: dieselbe Liste mit mehreren Lieferanten rechnen.
import { stueck } from './berechnung'
import type { Pflanze } from './igarten'
import type { Position, Projekt } from './model'
import { hatAbfrage, waehleAngebot, type PreisErgebnis } from './preise'

export function vergleichsPreis(pos: Position, lieferant: string, roth: PreisErgebnis | undefined, pflanze?: Pflanze): number | undefined {
  const hand = pos.vergleichPreise?.[lieferant]
  if (hand !== undefined) return hand
  if (hatAbfrage(lieferant) && roth?.gefunden) {
    const a = waehleAngebot(roth.angebote, pos.angebot.qualitaet, pflanze)
    if (a) return a.preisCHF
  }
  if (pos.angebot.lieferant?.trim() === lieferant) return pos.angebot.preisCHF
  return undefined
}

export interface VergleichSpalte {
  lieferant: string
  total: number // netto nach Rabatt, exkl. MwSt.
  fehlend: number // Positionen ohne Preis
  guenstigste: number // Anzahl Positionen, bei denen dieser Lieferant am günstigsten ist
}

export function rabattFuer(projekt: Projekt, lieferant: string): number {
  return (projekt.rabattProLieferant[lieferant] ?? projekt.rabattGlobal) / 100
}

export function berechneVergleich(
  projekt: Projekt,
  pflanzen: Map<number, Pflanze>,
  ergebnis: (plantId: number, lieferant: string) => PreisErgebnis | undefined,
): { spalten: VergleichSpalte[]; preise: Map<string, (number | undefined)[]>; bester: Map<string, number | undefined>; totalBeste: number } {
  const lief = projekt.vergleich?.lieferanten ?? []
  const preise = new Map<string, (number | undefined)[]>()
  const bester = new Map<string, number | undefined>()
  const spalten: VergleichSpalte[] = lief.map((l) => ({ lieferant: l, total: 0, fehlend: 0, guenstigste: 0 }))
  let totalBeste = 0
  for (const pos of projekt.positionen) {
    const pf = pflanzen.get(pos.plantId)
    const pr = lief.map((l) => vergleichsPreis(pos, l, ergebnis(pos.plantId, l), pf))
    preise.set(pos.id, pr)
    const n = stueck(pos)
    let bestNetto: number | undefined
    let bestI: number | undefined
    pr.forEach((p, i) => {
      if (p === undefined) {
        spalten[i].fehlend++
        return
      }
      const netto = p * (1 - rabattFuer(projekt, lief[i]))
      spalten[i].total += n * netto
      if (bestNetto === undefined || netto < bestNetto) {
        bestNetto = netto
        bestI = i
      }
    })
    bester.set(pos.id, bestI)
    if (bestI !== undefined) {
      spalten[bestI].guenstigste++
      totalBeste += n * bestNetto!
    }
  }
  return { spalten, preise, bester, totalBeste }
}
