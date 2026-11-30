// Gemeinsame Aufbereitung der Liste für Tabelle, Kalender und Export.
import { bluetenFarbe, type Farbe } from './farben'
import { formatBluetezeit, formatHoehe, monateIn, type Pflanze } from './igarten'
import { GRUPPEN, type Gruppe, type Position, type Projekt } from './model'
import { KLASSE_NAME } from './farben'

export interface ListenZeile {
  pos: Position
  pflanze?: Pflanze
  nr: number
  botanisch: string
  sorte: string
  deutsch: string
  hoehe: string
  farbText: string
  bluetezeit: string
  farbe?: Farbe
  bluetenMonate: Set<number>
  laubMonate: Set<number>
}

export interface ListenGruppe {
  gruppe: Gruppe
  zeilen: ListenZeile[]
}

/** Farbe als kurzes Wort für die Tabelle, z. B. «rosalila» (wie in der Excel-Vorlage). */
export function farbText(pos: Position, p?: Pflanze): string {
  if (!p) return pos.farbe?.toLowerCase() ?? ''
  const f = bluetenFarbe(p.bluetenfarben, pos.farbe)
  if (f) return f.name.toLowerCase()
  return p.bluetenfarben.map((b) => KLASSE_NAME[b]).filter(Boolean).join(', ')
}

export function gruppiere(projekt: Projekt, pflanzen: Map<number, Pflanze>): ListenGruppe[] {
  const out: ListenGruppe[] = []
  let nr = 0
  for (const gruppe of GRUPPEN) {
    const pos = projekt.positionen.filter((p) => p.gruppe === gruppe)
    if (!pos.length) continue
    out.push({
      gruppe,
      zeilen: pos.map((ps) => {
        const p = pflanzen.get(ps.plantId)
        nr++
        return {
          pos: ps,
          pflanze: p,
          nr,
          botanisch: ps.nameAnzeige || p?.botanisch || `iGarten #${ps.plantId}`,
          sorte: p?.sorte ?? '',
          deutsch: p?.deutsch ?? '',
          hoehe: p ? formatHoehe(p.hoeheVon, p.hoeheBis) : '',
          farbText: farbText(ps, p),
          bluetezeit: p ? formatBluetezeit(p.bluete) : '',
          farbe: p ? bluetenFarbe(p.bluetenfarben, ps.farbe) : undefined,
          bluetenMonate: monateIn(p?.bluete),
          laubMonate: monateIn(p?.laub),
        }
      }),
    })
  }
  return out
}
