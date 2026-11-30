// Standort-Assistent: schlägt pro Gruppe passende Pflanzen vor.
// Pflicht-Kriterien schliessen aus, weitere Kriterien geben Punkte. Alle Daten stammen aus iGarten.
import { bluehLuecken, passtZumKonzept, unpassendeFarben, farbnamen } from './farbkonzept'
import { FEUCHTE, kategorien, lebensbereichKurz, LICHT, monateIn, MONATE, type Codes, type Pflanze } from './igarten'
import type { Gruppe, Projekt, Standort } from './model'
import { gruppeVorschlag } from './suche'

export interface Vorschlag {
  pflanze: Pflanze
  gruppe: Gruppe
  punkte: number
  gruende: string[]
}

export const ASSISTENT_GRUPPEN: Gruppe[] = ['Leitstauden', 'Begleitstauden', 'Bodendecker', 'Gräser', 'Zwiebelpflanzen', 'Wasser-/Uferpflanzen', 'Sträucher/Hecke', 'Bäume']

const STAUDE = 1
const GEHOELZ = 4
const NICHT_FREILAND = 2 | 8 | 16 | 32 | 64 // Wechselflor, Kübel, Topf, Gemüse, Obst

function hoehe(p: Pflanze): number | undefined {
  return p.hoeheBis ?? p.hoeheVon
}

/** Grund, warum eine Pflanze ausgeschlossen ist, oder undefined, wenn sie passt. */
export function ausschluss(p: Pflanze, s: Standort, projekt?: Projekt): string | undefined {
  if (!(p.pflanzengruppe & (STAUDE | GEHOELZ))) return 'keine Freilandpflanze'
  if (p.pflanzengruppe & NICHT_FREILAND && !(p.pflanzengruppe & (STAUDE | GEHOELZ))) return 'keine Freilandpflanze'
  if (p.invasiv) return 'invasiver Neophyt'
  const gehoelz = kategorien(p).has('gehoelze')
  if (gehoelz && !s.mitGehoelzen) return 'Gehölz'
  if (s.licht && !(p.licht & s.licht)) return 'Licht passt nicht'
  if (s.feuchte && !(p.feuchte & s.feuchte)) return 'Feuchtigkeit passt nicht'
  if (s.oeffentlich && p.giftig) return 'giftig'
  if (s.nurHeimisch && !p.heimischCH) return 'nicht einheimisch'
  if (s.zone && p.winterhaerte && p.winterhaerte.von > s.zone) return 'zu wenig winterhart'
  if (s.ph && p.ph && !(p.ph & s.ph)) return 'Boden-pH passt nicht'
  if (s.naehrstoffe && p.naehrstoffe && !(p.naehrstoffe & s.naehrstoffe)) return 'Nährstoffe passen nicht'
  if (s.salz && !p.salz) return 'nicht salzverträglich'
  const h = hoehe(p)
  if (!gehoelz && s.maxHoehe && h !== undefined && h > s.maxHoehe) return 'zu hoch'
  if (projekt?.farbkonzept && !passtZumKonzept(p, projekt.farbkonzept)) return 'Farbe passt nicht zum Konzept'
  return undefined
}

function bewerte(p: Pflanze, s: Standort, luecken: Set<number>, codes: Codes | undefined, projekt: Projekt): { punkte: number; gruende: string[] } {
  let punkte = 0
  const gruende: string[] = []
  if (s.licht) {
    const t = Object.entries(LICHT).filter(([, b]) => p.licht & b & s.licht).map(([n]) => n)
    gruende.push(t.join('/'))
    if ((p.licht & ~s.licht) === 0) punkte += 1 // genau dieser Standort
  }
  if (s.feuchte) {
    const t = Object.entries(FEUCHTE).filter(([, b]) => p.feuchte & b & s.feuchte).map(([n]) => n)
    gruende.push(t.join('/'))
  }
  if (s.lebensbereich) {
    if (p.lebensbereich & s.lebensbereich) {
      punkte += 3
      const sel = codes?.lebensbereich1?.selections ?? {}
      const lb = Object.entries(sel)
        .filter(([b]) => p.lebensbereich & Number(b) & s.lebensbereich)
        .map(([, t]) => lebensbereichKurz(t))
      gruende.push(`Lebensbereich ${lb.join(', ')}`)
    } else punkte -= 2
  }
  const bm = monateIn(p.bluete)
  const fuellt = [...bm].filter((m) => luecken.has(m))
  if (fuellt.length) {
    punkte += Math.min(4, 2 * fuellt.length)
    gruende.push(`füllt Blühlücke ${fuellt.map((m) => MONATE[m - 1]).join(', ')}`)
  }
  if (projekt.farbkonzept && projekt.farbkonzept.klassen.some((k) => p.bluetenfarben.includes(k))) {
    punkte += 2
    gruende.push(`Farbe ${farbnamen(p.bluetenfarben.filter((k) => projekt.farbkonzept!.klassen.includes(k)))}`)
  }
  if (p.heimischCH) {
    punkte += 1
    gruende.push('einheimisch')
  }
  if (s.immergruen && p.immergruen) {
    punkte += 2
    gruende.push('immergrün')
  }
  if (p.pflanzabstandCm) punkte += 1 // Menge lässt sich berechnen
  if (p.bluete) punkte += 0.5
  if (s.maxHoehe && gruppeVorschlag(p) === 'Leitstauden') {
    const h = hoehe(p) ?? 0
    if (h >= s.maxHoehe * 0.6) punkte += 1
  }
  return { punkte, gruende }
}

/** Vorschläge pro Gruppe, ohne Pflanzen, die schon in der Liste sind. Höchstens eine Sorte pro Gattung. */
export function vorschlaege(
  alle: Pflanze[],
  s: Standort,
  projekt: Projekt,
  pflanzen: Map<number, Pflanze>,
  codes?: Codes,
  proGruppe = 6,
): Map<Gruppe, Vorschlag[]> {
  const drin = new Set(projekt.positionen.map((p) => p.plantId))
  const gattungenDrin = new Set(projekt.positionen.map((p) => pflanzen.get(p.plantId)?.gattung))
  const luecken = new Set(bluehLuecken(projekt, pflanzen))
  const kandidaten = new Map<Gruppe, Vorschlag[]>()
  for (const p of alle) {
    if (drin.has(p.id) || ausschluss(p, s, projekt)) continue
    const gruppe = gruppeVorschlag(p)
    if (gruppe === 'Wasser-/Uferpflanzen' && !(s.feuchte & (FEUCHTE.nass | FEUCHTE.flachwasser | FEUCHTE.schwimmblatt))) continue
    const { punkte, gruende } = bewerte(p, s, luecken, codes, projekt)
    const v: Vorschlag = { pflanze: p, gruppe, punkte: gattungenDrin.has(p.gattung) ? punkte - 3 : punkte, gruende }
    const l = kandidaten.get(gruppe) ?? []
    l.push(v)
    kandidaten.set(gruppe, l)
  }
  const out = new Map<Gruppe, Vorschlag[]>()
  for (const g of ASSISTENT_GRUPPEN) {
    const l = (kandidaten.get(g) ?? []).sort((a, b) => b.punkte - a.punkte || a.pflanze.vollname.localeCompare(b.pflanze.vollname))
    const gewaehlt: Vorschlag[] = []
    const gattungen = new Set<string>()
    for (const v of l) {
      if (gattungen.has(v.pflanze.gattung)) continue
      gattungen.add(v.pflanze.gattung)
      gewaehlt.push(v)
      if (gewaehlt.length >= proGruppe) break
    }
    if (gewaehlt.length) out.set(g, gewaehlt)
  }
  return out
}

export { unpassendeFarben }
