// Ökowert einer Pflanzenliste. iGarten hat kein Feld «insektenfreundlich»; dieser Wert wird aus
// Herkunft, Blüte, Blütenform und Wildform/Sorte geschätzt und ist als Orientierung gedacht.
import { stueck } from './berechnung'
import { kategorien, monateIn, type Pflanze } from './igarten'
import type { Projekt } from './model'

// Blütenformen, die für viele Insekten gut zugänglich sind (radförmig, stieltellerförmig, zungenförmig = Korbblütler, lippenartig, sternförmig)
const OFFENE_FORMEN = 1 | 2 | 16 | 32 | 64

/** Geschätzt: bietet die Pflanze Insekten Nahrung (Nektar/Pollen)? */
export function insektenfreundlich(p: Pflanze): boolean {
  if (!p.bluete) return false
  const k = kategorien(p)
  if (k.has('graeser')) return false // windbestäubt
  const nurUnscheinbar = p.bluetenfarben.length > 0 && p.bluetenfarben.every((b) => b === 1 || b === 512)
  if (nurUnscheinbar && !p.heimischCH) return false
  if (p.heimischCH && !p.zuechtung) return true
  if (p.bluetenform & OFFENE_FORMEN) return true
  return p.heimischCH
}

export interface Oekowert {
  punkte: number // 0–100
  stueck: number
  einheimisch: number // Anteil 0–1 (nach Stückzahl)
  wildform: number
  insekten: number
  vogelnahrung: number
  bluehMonate: number[] // Monate März–Oktober mit Blühangebot für Insekten
  neophyten: string[] // Namen
  teile: { name: string; wert: number; gewicht: number; text: string }[]
}

export function berechneOekowert(projekt: Projekt, pflanzen: Map<number, Pflanze>): Oekowert {
  let total = 0
  let einh = 0
  let wild = 0
  let ins = 0
  let vogel = 0
  const monate = new Set<number>()
  const neophyten: string[] = []
  for (const pos of projekt.positionen) {
    const p = pflanzen.get(pos.plantId)
    if (!p) continue
    const n = Math.max(1, stueck(pos))
    total += n
    if (p.heimischCH) einh += n
    if (!p.zuechtung) wild += n
    if (insektenfreundlich(p)) {
      ins += n
      for (const m of monateIn(p.bluete)) if (m >= 3 && m <= 10) monate.add(m)
    }
    if (p.fruchtschmuck || (kategorien(p).has('gehoelze') && p.frucht)) vogel += n
    if (p.invasiv) neophyten.push(p.vollname)
  }
  const a = (x: number) => (total ? x / total : 0)
  const bluehMonate = [...monate].sort((x, y) => x - y)
  const teile = [
    { name: 'Einheimisch (CH)', wert: a(einh), gewicht: 30, text: 'Anteil der Pflanzen, die in der Schweiz heimisch sind' },
    { name: 'Nahrung für Insekten (geschätzt)', wert: a(ins), gewicht: 30, text: 'Blühende Pflanzen mit gut zugänglichen Blüten, ohne Gräser' },
    { name: 'Blühangebot März–Oktober', wert: bluehMonate.length / 8, gewicht: 20, text: 'Monate mit insektenfreundlicher Blüte' },
    { name: 'Früchte für Vögel', wert: a(vogel), gewicht: 10, text: 'Pflanzen mit Fruchtschmuck oder Früchten (Gehölze)' },
    { name: 'Wildformen', wert: a(wild), gewicht: 10, text: 'Wildarten statt Sorten' },
  ]
  let punkte = teile.reduce((s, t) => s + t.wert * t.gewicht, 0)
  punkte = Math.max(0, punkte - 20 * neophyten.length)
  return {
    punkte: Math.round(punkte),
    stueck: total,
    einheimisch: a(einh),
    wildform: a(wild),
    insekten: a(ins),
    vogelnahrung: a(vogel),
    bluehMonate,
    neophyten,
    teile,
  }
}
