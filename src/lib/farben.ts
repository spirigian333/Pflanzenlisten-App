// Farbpalette für Blütenkalender und Excel (aus der Excel-Vorlage übernommen und ergänzt).
// iGarten kennt nur 10 Farbklassen; feinere Töne (Lavendel, Purpurrosa …) wählst du pro Pflanze.

export interface Farbe {
  name: string
  hex: string // ohne #
}

export const PALETTE: Farbe[] = [
  { name: 'Weiss', hex: 'FFFFFF' },
  { name: 'Weiss-rosa', hex: 'F6D9E5' },
  { name: 'Beige', hex: 'DDD9B4' },
  { name: 'Hellgelb', hex: 'F6E88A' },
  { name: 'Gelb', hex: 'F4D23C' },
  { name: 'Gelbgrün', hex: 'CFD97A' },
  { name: 'Orange', hex: 'F39C3C' },
  { name: 'Rot', hex: 'D9443C' },
  { name: 'Rosa', hex: 'F27BB0' },
  { name: 'Purpurrosa', hex: 'D76FB4' },
  { name: 'Rosalila', hex: 'E3A3D8' },
  { name: 'Lavendel', hex: 'A99BE0' },
  { name: 'Blauviolett', hex: '8A78D8' },
  { name: 'Violett', hex: '7D4FC0' },
  { name: 'Purpurviolett', hex: '9B59B6' },
  { name: 'Blau', hex: '4A86D4' },
  { name: 'Blaugrau', hex: 'A9B9C9' },
  { name: 'Grünlich', hex: 'B9C98F' },
  { name: 'Braun', hex: 'A07A52' },
  { name: 'Schwarz', hex: '444444' },
]

export const LAUB_HEX = 'D5EBC0'
export const LAUB_NAME = 'Laub- / Vegetationszeit'

/** Standardfarbe je iGarten-Farbklasse (Bit aus bluetenfarbe). */
export const KLASSE_ZU_FARBE: Record<number, string> = {
  1: 'Grünlich', // unscheinbar
  2: 'Weiss',
  4: 'Gelb',
  8: 'Orange',
  16: 'Rot',
  32: 'Blau',
  64: 'Rosalila', // rosa/lila/violett
  128: 'Beige', // braun/beige/grau
  256: 'Schwarz',
  512: 'Grünlich',
}

export const KLASSE_NAME: Record<number, string> = {
  1: 'unscheinbar',
  2: 'weiss',
  4: 'gelb',
  8: 'orange',
  16: 'rot',
  32: 'blau',
  64: 'rosa/lila/violett',
  128: 'braun/beige/grau',
  256: 'schwarz',
  512: 'grün',
}

export function farbeNachName(name: string | undefined): Farbe | undefined {
  if (!name) return undefined
  return PALETTE.find((f) => f.name.toLowerCase() === name.toLowerCase())
}

/** Farbe für den Kalender: eigene Wahl, sonst die erste auffällige iGarten-Klasse. */
export function bluetenFarbe(farbklassen: number[], eigene?: string): Farbe | undefined {
  const e = farbeNachName(eigene)
  if (e) return e
  const auffaellig = farbklassen.filter((b) => b !== 1)
  const bit = auffaellig[0] ?? farbklassen[0]
  return bit ? farbeNachName(KLASSE_ZU_FARBE[bit]) : undefined
}
