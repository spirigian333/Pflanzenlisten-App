// Farbkonzept: welche Blütenfarben im Beet erlaubt sind, und Monat für Monat, welche Farben gleichzeitig blühen.
import { stueck } from './berechnung'
import { bluetenFarbe, KLASSE_NAME, type Farbe } from './farben'
import { monateIn, type Pflanze } from './igarten'
import type { Farbkonzept, Projekt } from './model'

// iGarten-Farbklassen: 1 unscheinbar, 2 weiss, 4 gelb, 8 orange, 16 rot, 32 blau,
// 64 rosa/lila/violett, 128 braun/beige/grau, 256 schwarz, 512 grün
export const NEUTRAL = [1, 2, 128, 512]

export const VORLAGEN: { name: string; klassen: number[]; text: string }[] = [
  { name: 'Ton in Ton Blau-Violett', klassen: [32, 64], text: 'Blau, Violett, Rosa und Weiss' },
  { name: 'Komplementär Gelb-Violett', klassen: [4, 64], text: 'Gelb mit Violett, starker Kontrast' },
  { name: 'Komplementär Orange-Blau', klassen: [8, 32], text: 'Orange mit Blau, starker Kontrast' },
  { name: 'Weisser Garten', klassen: [], text: 'Nur Weiss und Grün' },
  { name: 'Warm', klassen: [4, 8, 16], text: 'Gelb, Orange, Rot' },
  { name: 'Kühl', klassen: [32, 64], text: 'Blau, Rosa, Violett, Weiss' },
  { name: 'Rot-Rosa', klassen: [16, 64], text: 'Rot, Rosa, Purpur' },
]

export const KONZEPT_KLASSEN = [4, 8, 16, 32, 64, 256]

/** Farbklassen einer Pflanze, die nicht ins Konzept passen (leer = passt). */
export function unpassendeFarben(p: Pflanze, k: Farbkonzept | undefined): number[] {
  if (!k) return []
  const erlaubt = new Set([...NEUTRAL, ...k.klassen])
  return p.bluetenfarben.filter((b) => !erlaubt.has(b))
}

export function passtZumKonzept(p: Pflanze, k: Farbkonzept | undefined): boolean {
  return unpassendeFarben(p, k).length === 0
}

export function farbnamen(klassen: number[]): string {
  return klassen.map((b) => KLASSE_NAME[b]).join(', ')
}

export interface MonatsFarbe {
  farbe: Farbe
  anteil: number // Anteil an den blühenden Pflanzen (nach Stückzahl)
  stueck: number
}

/** Pro Monat (1–12): welche Farben blühen und wie viele Pflanzen. */
export function farbenProMonat(projekt: Projekt, pflanzen: Map<number, Pflanze>): MonatsFarbe[][] {
  const out: MonatsFarbe[][] = []
  for (let m = 1; m <= 12; m++) {
    const summe = new Map<string, MonatsFarbe>()
    let total = 0
    for (const pos of projekt.positionen) {
      const p = pflanzen.get(pos.plantId)
      if (!p || !monateIn(p.bluete).has(m)) continue
      const f = bluetenFarbe(p.bluetenfarben, pos.farbe)
      if (!f) continue
      const n = Math.max(1, stueck(pos))
      total += n
      const alt = summe.get(f.name)
      summe.set(f.name, { farbe: f, stueck: (alt?.stueck ?? 0) + n, anteil: 0 })
    }
    out.push([...summe.values()].map((x) => ({ ...x, anteil: total ? x.stueck / total : 0 })).sort((a, b) => b.stueck - a.stueck))
  }
  return out
}

/** Monate ohne Blüte (nur zwischen März und Oktober relevant). */
export function bluehLuecken(projekt: Projekt, pflanzen: Map<number, Pflanze>): number[] {
  const bluehend = new Set<number>()
  for (const pos of projekt.positionen) for (const m of monateIn(pflanzen.get(pos.plantId)?.bluete)) bluehend.add(m)
  const out: number[] = []
  for (let m = 3; m <= 10; m++) if (!bluehend.has(m)) out.push(m)
  return out
}
