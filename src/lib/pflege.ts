// Pflegeplan: Massnahmen pro Monat, abgeleitet aus dem iGarten-Pflegetext und den Pflanzendaten.
// Die Monate sind Faustregeln für das Schweizer Mittelland.
import { kategorien, MONATE, type Pflanze } from './igarten'
import type { Projekt } from './model'

export type Massnahme = 'Rückschnitt' | 'Nachblütenschnitt' | 'Remontierschnitt' | 'Teilen' | 'Auslichten' | 'Heckenschnitt' | 'Düngen' | 'Winterschutz' | 'Laub einziehen lassen' | 'Selbstaussaat kontrollieren'

export interface PflegeEintrag {
  massnahme: Massnahme
  monate: number[]
  hinweis?: string
}

const MONAT_NAMEN: [RegExp, number][] = [
  [/\bjan(uar)?\b/i, 1],
  [/\bfeb(ruar)?\b/i, 2],
  [/\bmär(z)?\b/i, 3],
  [/\bapr(il)?\b/i, 4],
  [/\bmai\b/i, 5],
  [/\bjun(i)?\b/i, 6],
  [/\bjul(i)?\b/i, 7],
  [/\baug(ust)?\b/i, 8],
  [/\bsep(tember)?\b/i, 9],
  [/\bokt(ober)?\b/i, 10],
  [/\bnov(ember)?\b/i, 11],
  [/\bdez(ember)?\b/i, 12],
]

function folgeMonat(m: number, n = 1): number {
  return ((m - 1 + n + 120) % 12) + 1
}

function spanne(von: number, bis: number): number[] {
  const out: number[] = []
  let m = von
  for (let i = 0; i < 12; i++) {
    out.push(m)
    if (m === bis) break
    m = folgeMonat(m)
  }
  return out
}

/** Monate, die in einem Satz genannt sind, z. B. «(Nov – Feb)» → 11, 12, 1, 2. */
function monateImText(satz: string): number[] {
  const gefunden = MONAT_NAMEN.filter(([re]) => re.test(satz)).map(([, m]) => m)
  const bereich = satz.match(/\b([A-ZÄ][a-zä]{2,8})\.?\s*[–-]\s*([A-ZÄ][a-zä]{2,8})\b/)
  if (bereich) {
    const v = MONAT_NAMEN.find(([re]) => re.test(bereich[1]))?.[1]
    const b = MONAT_NAMEN.find(([re]) => re.test(bereich[2]))?.[1]
    if (v && b) return spanne(v, b)
  }
  return gefunden
}

/** Pflegetext in Sätze zerlegen und die Glossar-Klammern entfernen. */
function saetze(text: string): string[] {
  return text
    .replace(/\[([^\]]+)\]/g, '$1')
    .split(/\||(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function pflegeFuer(p: Pflanze): PflegeEintrag[] {
  const out: PflegeEintrag[] = []
  const text = p.pflege
  const s = saetze(text)
  const finde = (re: RegExp) => s.find((x) => re.test(x))
  const gehoelz = kategorien(p).has('gehoelze')
  const add = (massnahme: Massnahme, monate: number[], hinweis?: string) => {
    if (!monate.length || out.some((e) => e.massnahme === massnahme)) return
    out.push({ massnahme, monate: [...new Set(monate)], hinweis })
  }

  // Rückschnitt vor dem Austrieb
  const rueck = finde(/pflegerückschnitt|rückschnitt|zurückschneiden/i)
  if (rueck && !gehoelz) add('Rückschnitt', monateImText(rueck).length ? monateImText(rueck) : [2, 3], /austrieb/i.test(rueck) ? 'vor dem Austrieb' : undefined)
  else if (!gehoelz && kategorien(p).has('stauden') && !p.immergruen && !kategorien(p).has('zwiebeln')) add('Rückschnitt', [2, 3], 'vor dem Austrieb (Standard)')

  const nach = finde(/nachblütenschnitt|nach der blüte/i)
  if (nach && p.bluete) add('Nachblütenschnitt', [folgeMonat(p.bluete.bis)])

  const remont = finde(/remontierschnitt/i)
  if (remont && p.bluete) add('Remontierschnitt', [folgeMonat(p.bluete.von, 1)], 'nach dem ersten Flor, fördert die Nachblüte')

  const teilen = s.find((x) => /teilen/i.test(x) && !/^vermehrung/i.test(x))
  if (teilen) {
    const jahre = teilen.match(/alle\s+(\d+(?:\s*bis\s*\d+)?)\s*Jahre/i)?.[1]
    const fruehBlueher = p.bluete && p.bluete.bis <= 5
    add('Teilen', monateImText(teilen).length ? monateImText(teilen) : fruehBlueher ? [9] : [3, 4], jahre ? `alle ${jahre} Jahre` : 'bei Bedarf')
  }

  const licht = finde(/auslichten/i)
  if (licht) add('Auslichten', monateImText(licht).length ? monateImText(licht) : [11, 12, 1, 2])
  else if (gehoelz && rueck) add('Auslichten', monateImText(rueck).length ? monateImText(rueck) : [2, 3], 'Rückschnitt')

  const hecke = finde(/geschnittene hecke|formschnitt|heckenschnitt/i)
  if (hecke) add('Heckenschnitt', [6, 9], 'nach dem Johannistrieb und im Spätsommer')

  const dueng = finde(/düng|kompost/i)
  if (dueng && !/nicht düngen|keine düng/i.test(dueng)) add('Düngen', monateImText(dueng).length ? monateImText(dueng) : [3, 4], 'Kompost oder organischer Dünger')
  else if (p.naehrstoffe & (8 | 16)) add('Düngen', [3, 4], 'nährstoffbedürftig, Kompost im Frühling')

  const schutz = finde(/winterschutz/i)
  if (schutz) add('Winterschutz', [11], /jungpflanzen/i.test(schutz) ? 'bei Jungpflanzen' : undefined)

  if (/einziehen/i.test(text) || kategorien(p).has('zwiebeln')) {
    const ende = p.bluete ? folgeMonat(p.bluete.bis) : 6
    add('Laub einziehen lassen', [ende], 'Laub nicht vor dem Vergilben entfernen')
  }
  if (/selbstaussaat/i.test(text)) add('Selbstaussaat kontrollieren', p.bluete ? [folgeMonat(p.bluete.bis)] : [8], 'Samenstände bei Bedarf entfernen')
  return out
}

export interface PflegeZeile {
  kuerzel: string
  name: string
  eintraege: PflegeEintrag[]
}

export function pflegeplan(projekt: Projekt, pflanzen: Map<number, Pflanze>): PflegeZeile[] {
  const gesehen = new Set<number>()
  const out: PflegeZeile[] = []
  for (const pos of projekt.positionen) {
    const p = pflanzen.get(pos.plantId)
    if (!p || gesehen.has(p.id)) continue
    gesehen.add(p.id)
    out.push({ kuerzel: pos.kuerzel, name: p.vollname, eintraege: pflegeFuer(p) })
  }
  return out
}

/** Pro Monat: welche Massnahmen bei welchen Pflanzen (Kürzel). */
export function pflegeProMonat(zeilen: PflegeZeile[]): { monat: string; massnahmen: { massnahme: Massnahme; kuerzel: string[] }[] }[] {
  return MONATE.map((monat, i) => {
    const map = new Map<Massnahme, string[]>()
    for (const z of zeilen)
      for (const e of z.eintraege)
        if (e.monate.includes(i + 1)) {
          const l = map.get(e.massnahme) ?? []
          l.push(z.kuerzel)
          map.set(e.massnahme, l)
        }
    return { monat, massnahmen: [...map.entries()].map(([massnahme, kuerzel]) => ({ massnahme, kuerzel })) }
  })
}

export const MASSNAHME_FARBE: Record<Massnahme, string> = {
  Rückschnitt: 'C9B79C',
  Nachblütenschnitt: 'E8B4D8',
  Remontierschnitt: 'F2C6E6',
  Teilen: 'A7C7E7',
  Auslichten: 'B5A58A',
  Heckenschnitt: '9CC08B',
  Düngen: 'E9D78E',
  Winterschutz: 'C8D3DC',
  'Laub einziehen lassen': 'D9E4B8',
  'Selbstaussaat kontrollieren': 'EFD2B0',
}
