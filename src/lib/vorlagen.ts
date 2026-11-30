// Vorlagen: bewährte Pflanzenkombinationen speichern und in andere Projekte übernehmen.
import { createStore, del, set, values } from 'idb-keyval'
import { erzeugeKuerzel } from './kuerzel'
import type { Pflanze } from './igarten'
import { neueId, type Farbkonzept, type Gruppe, type Position, type Projekt, type Standort } from './model'

export interface VorlagenPosition {
  plantId: number
  gruppe: Gruppe
  mengenmodus: Position['mengenmodus']
  stkProM2?: number
  stkQuelle?: Position['stkQuelle']
  stueckDirekt?: number
  anteil?: number // Anteil an der Gesamtfläche (0–1), nur bei Flächenpflanzung
  qualitaet: string
  lieferant: string
  farbe?: string
}

export interface Vorlage {
  id: string
  name: string
  beschreibung: string
  erstellt: string
  positionen: VorlagenPosition[]
  standort?: Standort
  farbkonzept?: Farbkonzept
}

const store = createStore('pflanzenliste-vorlagen', 'vorlagen')

export async function ladeVorlagen(): Promise<Vorlage[]> {
  const alle = (await values(store)) as Vorlage[]
  return alle.sort((a, b) => a.name.localeCompare(b.name, 'de-CH'))
}
export const speichereVorlage = (v: Vorlage) => set(v.id, v, store)
export const loescheVorlage = (id: string) => del(id, store)

export function vorlageAusProjekt(p: Projekt, name: string, beschreibung = ''): Vorlage {
  const flaeche = p.positionen.reduce((s, x) => s + (x.mengenmodus === 'flaeche' ? (x.flaecheM2 ?? 0) : 0), 0)
  return {
    id: neueId(),
    name,
    beschreibung,
    erstellt: new Date().toISOString(),
    standort: p.standort,
    farbkonzept: p.farbkonzept,
    positionen: p.positionen.map((x) => ({
      plantId: x.plantId,
      gruppe: x.gruppe,
      mengenmodus: x.mengenmodus,
      stkProM2: x.stkProM2,
      stkQuelle: x.stkQuelle,
      stueckDirekt: x.mengenmodus === 'stueck' ? x.stueckDirekt : undefined,
      anteil: x.mengenmodus === 'flaeche' && flaeche > 0 && x.flaecheM2 ? x.flaecheM2 / flaeche : undefined,
      qualitaet: x.angebot.qualitaet ?? '',
      lieferant: x.angebot.lieferant ?? '',
      farbe: x.farbe,
    })),
  }
}

/** Positionen der Vorlage ins Projekt einfügen. Mit Gesamtfläche werden die Flächen nach Anteil verteilt. */
export function vorlageEinfuegen(p: Projekt, v: Vorlage, pflanzen: Map<number, Pflanze>, flaecheGesamt?: number, bereich = ''): Projekt {
  const vergeben = p.positionen.map((x) => x.kuerzel)
  const neu: Position[] = []
  for (const vp of v.positionen) {
    const pf = pflanzen.get(vp.plantId)
    if (!pf) continue
    const kuerzel = erzeugeKuerzel(pf.gattung, pf.art, vergeben, p.kuerzelStil)
    vergeben.push(kuerzel)
    neu.push({
      id: neueId(),
      plantId: vp.plantId,
      kuerzel,
      gruppe: vp.gruppe,
      bereich,
      mengenmodus: vp.mengenmodus,
      stkProM2: vp.stkProM2,
      stkQuelle: vp.stkQuelle,
      stueckDirekt: vp.stueckDirekt,
      flaecheM2: flaecheGesamt && vp.anteil ? Math.round(flaecheGesamt * vp.anteil * 100) / 100 : undefined,
      angebot: { lieferant: vp.lieferant, qualitaet: vp.qualitaet, quelle: 'manuell' },
      farbe: vp.farbe,
    })
  }
  return {
    ...p,
    positionen: [...p.positionen, ...neu],
    standort: p.standort ?? v.standort,
    farbkonzept: p.farbkonzept ?? v.farbkonzept,
  }
}
